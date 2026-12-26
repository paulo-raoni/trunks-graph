import { execFileSync } from 'node:child_process';
import { mkdirSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { expect } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';

import { initScriptFirst } from './budgets';
import { ownFixture } from './fixtures';

/**
 * What the cases of an open named on the command line share
 * (`../opening-from-path.spec.ts`, `../opening-late-notice.spec.ts`): the slow
 * repository, the count of the git it runs, and the frame reader. The slow
 * repository is `../opening-notice.spec.ts`'s too.
 *
 * **What each frame showed is read in the page, frame by frame.** An init script
 * observes the document and, after every change, reads in an animation-frame
 * callback whether the bar is there, whether the notice is shown, which path the
 * bar names, whether the empty state's message or the failure page is shown, and
 * how many rows are drawn. What it cannot tell is a change made after its read in
 * the same frame: a callback the page registered after the reader's runs after it,
 * so what that callback draws is painted in the frame the reader read and is read
 * by it as being in the next. That is why the frame the card is painted in is
 * held by Chromium's own entries instead: the script sets `elementtiming` on the
 * card's folder name as the element is put in the document, so the product carries
 * no measuring attribute, and keeps the Element Timing entry for it, which only a
 * `PerformanceObserver` receives.
 *
 * **It can hold the page's paint entries** (`hold`): every list of paint entries
 * a `PerformanceObserver` of the page would receive is kept back until the reader
 * has read a frame with the page's rows, and is delivered in the task after that
 * frame. The notice of an open named on the command line is due when its observer
 * learns of the first contentful paint (`afterFirstFrame`, `src/ui/opening.ts`), so
 * with the entries held it is due only once that open has ended. This couples the
 * cases that hold to how `afterFirstFrame` learns of the first paint, so the script
 * records whether that entry was held and when it was delivered, and those cases
 * fail when it was not.
 *
 * The script is added to the application's context; {@link initScriptFirst}
 * reloads a window whose first document missed it, so the frames read are of a
 * document it was in from its start.
 */

/** How long the slow repository's filter sleeps. */
export const HOOK_SECONDS = 30;

/** How long a case waits for what the slow repository's filter holds to end. */
export const HOOK_ENDS = (HOOK_SECONDS + 30) * 1_000;

/** The script the slow repository's clean filter runs, beside the repository. */
function sleepingFilter(repository: string): string {
  return join(dirname(repository), 'sleeping-filter.sh');
}

/**
 * A repository whose open reads for {@link HOOK_SECONDS} seconds in `git status`:
 * the clean filter of its one tracked file sleeps there. The file has another
 * modification time than git recorded and the same bytes, so git runs the filter
 * to know whether it changed; with other bytes git would see another size and run
 * nothing. The filter is named by {@link slowEnvironment}, which the application
 * is launched with: the repository's own settings name no program, so it is not
 * asked about.
 */
export function slowRepository(name = 'slow-open'): string {
  const repository = ownFixture(name, 'linear', 5);
  writeFileSync(sleepingFilter(repository), `#!/bin/sh\nsleep ${String(HOOK_SECONDS)}\ncat\n`, {
    mode: 0o755,
  });
  const info = join(repository, '.git', 'info');
  mkdirSync(info, { recursive: true });
  writeFileSync(join(info, 'attributes'), 'file.txt filter=slow\n');
  const then = new Date(2001, 0, 1);
  utimesSync(join(repository, 'file.txt'), then, then);
  return repository;
}

/** The environment in which git runs the sleeping filter of `repository`. */
export function slowEnvironment(repository: string): Record<string, string> {
  return {
    ...(process.env as Record<string, string>),
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: 'filter.slow.clean',
    GIT_CONFIG_VALUE_0: `"${sleepingFilter(repository).replaceAll('\\', '/')}"`,
  };
}

/** How many processes of `name` have a command line holding `text`. */
export function processesNaming(name: string, text: string): number {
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

/** What a frame showed, read in an animation-frame callback after a change. */
export interface Frame {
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
export const EMPTY_WINDOW: Frame = {
  bar: true,
  notice: false,
  path: 'No repository open',
  empty: true,
  failure: false,
  rows: 0,
};

/** When Chromium says a frame was painted and presented, as an entry carries them. */
export interface Paint {
  readonly paintTime: number | null;
  readonly presentationTime: number | null;
}

/** What the init script keeps in the page. */
export interface Frames {
  /** Whether the script ran before the renderer published its view. */
  readonly beforeRenderer: boolean;
  readonly frames: Frame[];
  /** The Element Timing entry of the card's folder name, once Chromium reports it. */
  card: Paint | null;
  /** Whether a list holding the first contentful paint was held back. */
  heldContentful: boolean;
  /** How many frames had been read when the held entries were delivered, or `null` before. */
  delivered: number | null;
  /** Whether three frames have passed since the held entries were delivered. */
  settled: boolean;
}

/** {@link Frames}, and the first contentful paint's entry, as a case reads them. */
export interface Reading extends Frames {
  readonly contentful: Paint | null;
}

/* --- What runs inside the page. `tsconfig.node.json` has no DOM library, so what
   these touch is described here rather than borrowed. --- */

interface Found {
  readonly hidden: boolean;
  readonly textContent: string | null;
  readonly checkVisibility: () => boolean;
  readonly setAttribute: (name: string, value: string) => void;
}

interface Entry {
  readonly name: string;
  readonly identifier?: string;
  readonly paintTime?: number;
  readonly presentationTime?: number;
}

interface EntryList {
  readonly getEntries: () => Entry[];
  readonly getEntriesByType: (type: string) => Entry[];
  readonly getEntriesByName: (name: string) => Entry[];
}

type ObserverCallback = (list: EntryList, observer: unknown) => void;

type Observer = new (callback: ObserverCallback) => { observe: (options: object) => void };

interface FrameScope {
  frameReadings?: Frames;
  PerformanceObserver: Observer;
  readonly performance: { readonly getEntriesByType: (type: string) => Entry[] };
  readonly requestAnimationFrame: (callback: () => void) => number;
  readonly setTimeout: (callback: () => void, milliseconds: number) => number;
  readonly MutationObserver: new (listener: () => void) => {
    observe: (at: object, options: object) => void;
  };
  readonly document: {
    readonly querySelector: (selector: string) => Found | null;
    readonly querySelectorAll: (selector: string) => { readonly length: number };
  };
}

/** Runs in the page: what the frame about to be painted shows. */
function readFrame(scope: FrameScope): Frame {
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
}

/** Runs in the page: keep the Element Timing entry of the card's folder name. */
function watchCard(scope: FrameScope, state: Frames): void {
  new scope.PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (entry.identifier === 'opening-card') {
        state.card = {
          paintTime: entry.paintTime ?? null,
          presentationTime: entry.presentationTime ?? null,
        };
      }
    }
  }).observe({ type: 'element', buffered: true });
}

/** Runs in the page: hold every list of paint entries; returns what delivers them. */
function holdPaintEntries(scope: FrameScope, state: Frames): () => void {
  const Original = scope.PerformanceObserver;
  const held: (() => void)[] = [];
  scope.PerformanceObserver = class extends Original {
    constructor(callback: ObserverCallback) {
      super((list, observer) => {
        if (state.delivered !== null || list.getEntriesByType('paint').length === 0) {
          callback(list, observer);
          return;
        }
        if (list.getEntriesByName('first-contentful-paint').length > 0) state.heldContentful = true;
        held.push(() => {
          callback(list, observer);
        });
      });
    }
  };
  const settle = (frames: number): void => {
    scope.requestAnimationFrame(() => {
      if (frames === 0) state.settled = true;
      else settle(frames - 1);
    });
  };
  return (): void => {
    if (state.delivered !== null) return;
    state.delivered = state.frames.length;
    for (const deliver of held.splice(0)) deliver();
    settle(2);
  };
}

/** The init script: read every frame that follows a change to the document. */
function watchFrames(
  hold: boolean,
  read: typeof readFrame,
  card: typeof watchCard,
  holding: typeof holdPaintEntries,
): void {
  const scope = globalThis as unknown as FrameScope;
  const state: Frames = {
    beforeRenderer: !('gitGraphicalView' in scope),
    frames: [],
    card: null,
    heldContentful: false,
    delivered: null,
    settled: false,
  };
  scope.frameReadings = state;
  card(scope, state);
  const release = hold ? holding(scope, state) : null;
  new scope.MutationObserver(() => {
    const name = scope.document.querySelector('.opening__name:not([elementtiming])');
    name?.setAttribute('elementtiming', 'opening-card');
    scope.requestAnimationFrame(() => {
      const frame = read(scope);
      state.frames.push(frame);
      if (release !== null && frame.rows > 0) scope.setTimeout(release, 0);
    });
  }).observe(scope.document, { subtree: true, childList: true, attributes: true });
}

/** Runs in the page: what the init script kept, or `null` before the renderer's view exists. */
export function framesRead(): Reading | null {
  const scope = globalThis as unknown as FrameScope;
  if (!('gitGraphicalView' in scope)) return null;
  const state = scope.frameReadings ?? {
    beforeRenderer: false,
    frames: [],
    card: null,
    heldContentful: false,
    delivered: null,
    settled: false,
  };
  const entry = scope.performance
    .getEntriesByType('paint')
    .find((each) => each.name === 'first-contentful-paint');
  const contentful =
    entry === undefined
      ? null
      : { paintTime: entry.paintTime ?? null, presentationTime: entry.presentationTime ?? null };
  return { ...state, contentful };
}

/** What a frame reader reads of the window, once the renderer's view is in it. */
export async function reading(page: Page): Promise<Reading> {
  const read = await page.evaluate(framesRead);
  if (read === null) throw new Error('the renderer has not published its view');
  return read;
}

/**
 * The first window, in a document the frame reader was in from its start, holding
 * the page's paint entries when `hold` says so.
 */
export async function watchedWindow(application: ElectronApplication, hold = false): Promise<Page> {
  const script =
    `(${watchFrames.toString()})(${String(hold)}, ${readFrame.toString()}, ` +
    `${watchCard.toString()}, ${holdPaintEntries.toString()});`;
  await application.context().addInitScript(script);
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
  await initScriptFirst(page, script, 'the frame reader', read);
  await expect.poll(() => page.evaluate(framesRead).catch(() => null)).not.toBeNull();
  return page;
}
