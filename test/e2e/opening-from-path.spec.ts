import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';

import { FURTHER_PAGE_COMMITS } from '../../src/core/page/index';
import type { GitGraphicalBridge } from '../../src/contracts/index';
import { initScriptFirst } from './support/budgets';
import { fixtureRoot, ownFixture, removeOwnFixtures, withOwnProfile } from './support/fixtures';

/**
 * An open of a folder named on the command line, which is how the Explorer entry
 * and a shell start the application, shows the same notice as one chosen with Open
 * Repository, and can be cancelled the same way (E04-M02-S01, carried finding
 * C-19). The window's first frame shows the window with nothing open, and the
 * notice follows once that frame is on the screen (E04-M02-FIX-02).
 *
 * **What each frame showed is read in the page, frame by frame.** An init script
 * observes the document and, after every change, reads at the next animation
 * frame, before that frame is painted, whether the bar is there, whether the
 * notice is shown, which path the bar names, whether the empty state's message or
 * the failure page is shown, and how many rows are drawn. A case that only waited
 * for the first page would pass with a notice that never appeared, so the case
 * holds every frame from the first one that shows the bar to the first page. The script
 * is added to the application's context; {@link initScriptFirst} reloads a window
 * whose first document missed it, so the frames read are of a document it was in
 * from its start.
 *
 * **A slow open is made, not waited for**, as in `./opening-notice.spec.ts`: the
 * repository's `core.fsmonitor` hook sleeps {@link HOOK_SECONDS} seconds inside
 * `git status`, the open's last git command, and each case waits for the hook to
 * be gone before it ends.
 */

test.describe.configure({ timeout: 240_000 });

/** How long after a cancel the git of the open it cancelled may still be seen. */
const ENDED_WITHIN = 5_000;

/** How long the slow repository's hook sleeps. */
const HOOK_SECONDS = 30;

/** How long a case waits for what the slow repository's hook holds to end. */
const HOOK_ENDS = (HOOK_SECONDS + 30) * 1_000;

const NOTICE = '.opening';
const PATH = '.bar__path';

/** A repository whose open reads for {@link HOOK_SECONDS} seconds in `git status`. */
function slowRepository(name = 'slow-open'): string {
  const repository = ownFixture(name, 'linear', 5);
  const hook = join(dirname(repository), 'sleeping-fsmonitor.sh');
  writeFileSync(hook, `#!/bin/sh\nsleep ${String(HOOK_SECONDS)}\n`);
  execFileSync('git', ['-C', repository, 'config', 'core.fsmonitor', hook.replaceAll('\\', '/')]);
  return repository;
}

/** How many processes of `name` have a command line holding `text`. */
function processesNaming(name: string, text: string): number {
  const query =
    `@(Get-CimInstance Win32_Process -Filter "Name='${name}'" | ` +
    `Where-Object { $_.CommandLine -and $_.CommandLine.Contains($env:NAMING) }).Count`;
  const output = execFileSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', query],
    { encoding: 'utf8', env: { ...process.env, NAMING: text }, windowsHide: true },
  );
  return Number(output.trim());
}

/** What a frame showed: read at the animation frame after a change, before it was painted. */
interface Frame {
  /** Whether the control bar was in the document. */
  readonly bar: boolean;
  /** Whether the notice of an open was shown. */
  readonly notice: boolean;
  /** What the bar said the open repository is. */
  readonly path: string;
  /** Whether the empty state's message was shown: the window with nothing open. */
  readonly empty: boolean;
  /** Whether the failure page was shown. */
  readonly failure: boolean;
  /** How many rows of a page were drawn. */
  readonly rows: number;
}

/** The window started with no folder, as a frame before the notice must show it. */
const EMPTY_WINDOW: Frame = {
  bar: true,
  notice: false,
  path: 'No repository open',
  empty: true,
  failure: false,
  rows: 0,
};

/** What the init script keeps in the page. */
interface Frames {
  /** Whether the script ran before the renderer published its view. */
  readonly beforeRenderer: boolean;
  readonly frames: Frame[];
}

/* --- What runs inside the page. `tsconfig.node.json` has no DOM library, so what
   these touch is described here rather than borrowed. --- */

interface Found {
  readonly hidden: boolean;
  readonly textContent: string | null;
  readonly checkVisibility: () => boolean;
}

interface FrameScope {
  frameReadings?: Frames;
  readonly requestAnimationFrame: (callback: () => void) => number;
  readonly MutationObserver: new (listener: () => void) => {
    observe: (at: object, options: object) => void;
  };
  readonly document: {
    readonly querySelector: (selector: string) => Found | null;
    readonly querySelectorAll: (selector: string) => { readonly length: number };
  };
}

/** The init script: read every frame that follows a change to the document. */
function readFrames(): void {
  const scope = globalThis as unknown as FrameScope;
  const frames: Frame[] = [];
  scope.frameReadings = { beforeRenderer: !('gitGraphicalView' in scope), frames };
  const read = (): Frame => {
    const path = scope.document.querySelector('.bar__path');
    return {
      bar: path !== null,
      notice: scope.document.querySelector('.opening')?.hidden === false,
      path: path?.textContent ?? '',
      empty: scope.document.querySelector('.empty-state__message')?.checkVisibility() === true,
      failure: scope.document.querySelector('.failure')?.hidden === false,
      // The pool's slots that hold no row are hidden, and are in the document from the start.
      rows: scope.document.querySelectorAll('.row:not([hidden])').length,
    };
  };
  new scope.MutationObserver(() => {
    scope.requestAnimationFrame(() => {
      frames.push(read());
    });
  }).observe(scope.document, { subtree: true, childList: true, attributes: true });
}

/** Runs in the page: what the init script kept, or `null` before the renderer's view exists. */
function framesRead(): Frames | null {
  const scope = globalThis as unknown as FrameScope;
  if (!('gitGraphicalView' in scope)) return null;
  return scope.frameReadings ?? { beforeRenderer: false, frames: [] };
}

/** Runs in the page: one Load More over the bridge, and whether it was answered with a page. */
async function loadMoreOnce(count: number): Promise<boolean> {
  const bridge = (globalThis as unknown as { gitGraphical: GitGraphicalBridge }).gitGraphical;
  return (await bridge.loadMoreCommits({ count })).ok;
}

/** The first window, in a document {@link readFrames} was in from its start. */
async function watchedWindow(application: ElectronApplication): Promise<Page> {
  await application.context().addInitScript(readFrames);
  const page = await application.firstWindow();
  const read = async (): Promise<{
    run: 'ran first' | 'did not run' | 'ran late or in part';
    seen: string;
  }> => {
    await expect.poll(() => page.evaluate(framesRead).catch(() => null)).not.toBeNull();
    const frames = await page.evaluate(framesRead);
    const run =
      frames?.beforeRenderer === true
        ? 'ran first'
        : frames?.frames.length === 0
          ? 'did not run'
          : 'ran late or in part';
    return { run, seen: JSON.stringify(frames?.beforeRenderer) };
  };
  await initScriptFirst(page, readFrames, 'the frame reader', read);
  await expect.poll(() => page.evaluate(framesRead).catch(() => null)).not.toBeNull();
  return page;
}

/** The notice of `path`, as a person and a screen reader meet it. */
async function expectNotice(page: Page, path: string, name: string): Promise<void> {
  await expect(page.locator(NOTICE)).toBeVisible();
  await expect(page.locator('.opening__name')).toHaveText(name);
  await expect(page.locator('.opening__path')).toHaveText(path);
  await expect(page.locator('.opening__said')).toHaveText(`Opening ${name}, ${path}`);
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
  await expect(page.locator('.stage')).toHaveJSProperty('inert', true);
  await expect(page.locator('.bar__open')).toBeDisabled();
}

/** The window as it is started with no folder: nothing open, Open Repository at rest. */
async function expectEmpty(page: Page): Promise<void> {
  await expect(page.locator(NOTICE)).toBeHidden();
  await expect(page.locator('.opening__said')).toHaveText('');
  await expect(page.locator('.empty-state__message')).toBeVisible();
  await expect(page.locator(PATH)).toHaveText('No repository open');
  await expect(page.locator('.stage')).toHaveJSProperty('inert', false);
  await expect(page.locator('.bar__refresh')).toBeDisabled();
  await expect(page.locator('.bar__open')).toBeEnabled();
  await expect(page.locator('.bar__open')).toHaveText('Open Repository');
}

test.afterEach(removeOwnFixtures);

test('an open named on the command line shows the empty window, then its notice until its first page', async () => {
  const slow = slowRepository();
  await withOwnProfile({ open: slow }, async (application) => {
    const page = await watchedWindow(application);
    await expectNotice(page, slow, 'slow-open');
    await expect.poll(() => processesNaming('git.exe', slow)).toBeGreaterThan(0);
    await expect(page.locator(PATH)).toHaveText(slow, { timeout: HOOK_ENDS });
    await expect(page.locator(NOTICE)).toBeHidden();
    await expect(page.locator('.bar__open')).toBeEnabled();
    const frames = (await page.evaluate(framesRead))?.frames ?? [];
    const drawn = frames.filter((frame) => frame.bar);
    const said = JSON.stringify(drawn);
    const notice = drawn.findIndex((frame) => frame.notice);
    const first = drawn.findIndex((frame) => frame.path === slow);
    // The first frame that draws the bar shows the empty window, not the card
    // (E04-M02-FIX-02): every frame before the notice shows exactly that.
    expect(notice, said).toBeGreaterThan(0);
    expect(drawn.slice(0, notice), said).toEqual(drawn.slice(0, notice).map(() => EMPTY_WINDOW));
    // Then at least one frame shows the notice before the first page, and every
    // frame until that page shows it over the window with nothing open.
    expect(first, said).toBeGreaterThan(notice);
    for (const frame of drawn.slice(notice, first)) {
      expect(frame, said).toEqual({ ...EMPTY_WINDOW, notice: true });
    }
    expect(drawn[first]?.notice, said).toBe(false);
  });
});

test('a cancel of an open named on the command line leaves the window as if started with none', async () => {
  const slow = slowRepository();
  await withOwnProfile({ open: slow }, async (application) => {
    const page = await application.firstWindow();
    await expectNotice(page, slow, 'slow-open');
    await expect.poll(() => processesNaming('git.exe', slow)).toBeGreaterThan(0);
    await page.keyboard.press('Escape');
    // At once: the hook holds git for HOOK_SECONDS, so a wait that ran on would still show it.
    await expect(page.locator(NOTICE)).toBeHidden({ timeout: 3_000 });
    await expectEmpty(page);
    expect(await page.evaluate(loadMoreOnce, FURTHER_PAGE_COMMITS)).toBe(false);
    await expect.poll(() => processesNaming('git.exe', slow), { timeout: ENDED_WITHIN }).toBe(0);
    await expect
      .poll(() => processesNaming('sh.exe', 'sleeping-fsmonitor'), { timeout: HOOK_ENDS })
      .toBe(0);
    await expectEmpty(page);
  });
});

test('a failed open named on the command line shows the failure page an Open shows', async () => {
  const notARepository = join(fixtureRoot, 'not-a-repository');
  mkdirSync(notARepository, { recursive: true });
  await withOwnProfile({ open: notARepository }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator('.failure__headline')).toHaveText(
      'That folder is not a git repository.',
    );
    await expect(page.locator(NOTICE)).toBeHidden();
    await expect(page.locator('.failure')).toHaveJSProperty('inert', false);
    await expect(page.locator('.bar__open')).toBeEnabled();
  });
});

test('a folder whose name holds what an address escapes is named and opened whole', async () => {
  const name = 'odd & name #1 %20+';
  const odd = slowRepository(name);
  await withOwnProfile({ open: odd }, async (application) => {
    const page = await application.firstWindow();
    await expectNotice(page, odd, name);
    await expect(page.locator(PATH)).toHaveText(odd, { timeout: HOOK_ENDS });
    await expect(page.locator('.row').first()).toContainText('commit 5');
    await expect
      .poll(() => processesNaming('sh.exe', 'sleeping-fsmonitor'), { timeout: HOOK_ENDS })
      .toBe(0);
  });
});
