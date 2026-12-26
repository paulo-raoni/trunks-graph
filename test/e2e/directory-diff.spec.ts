import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';

import { ownFixture, removeOwnFixtures, withOwnProfile } from './support/fixtures';

/**
 * A commit's changes opened in the diff tool configured for git (E04-M02-S11), in the
 * built application: the entry that ends a commit's file menu, what choosing it starts,
 * and what stays off a command line.
 *
 * Each case builds its own repository (`ownFixture`, a copy of `details`) and gives the
 * launch an environment of its own: the user's configuration hidden
 * (`GIT_CONFIG_NOSYSTEM`, and `GIT_CONFIG_GLOBAL` an empty file), a `TMPDIR` that is
 * where git makes its `git-difftool.*` folder, and `GIT_TRACE`, which writes the command
 * line of every git process to a file the case reads. The tool is the repository's own
 * shell command, which writes what its two folders hold to a file and exits.
 */

const SLOW_TEST_MS = 240_000;
const TWO_PEOPLE = 'rename, delete, add and modify, by two people';
/** A commit of `details` whose one changed file, `added.txt`, any platform can check out. */
const CHECKABLE = 'move main on';
const ENTRY = 'Open External Directory Diff';
const NO_TOOL =
  "No diff tool is configured for git: set `diff.guitool` or `diff.tool` to open a commit's changes in one.";
const NOT_A_COMMIT = 'The external diff tool opens the changes of a commit only.';
const HASH = '0123456789abcdef0123456789abcdef01234567';

/** What one case made, all of it under one folder the case removes. */
interface Scratch {
  readonly home: string;
  readonly marks: string;
  readonly temporary: string;
  readonly trace: string;
  readonly env: Record<string, string>;
}

/** Make the folders of a case, and the environment it launches the application with. */
function scratchOf(): Scratch {
  const home = mkdtempSync(join(tmpdir(), 'git-graphical-standalone-directory-diff-'));
  const [marks, temporary] = ['marks', 'tmp'].map((name) => join(home, name));
  mkdirSync(marks ?? '');
  mkdirSync(temporary ?? '');
  const empty = join(home, 'empty.gitconfig');
  const trace = join(home, 'trace.log');
  writeFileSync(empty, '');
  writeFileSync(trace, '');
  const inherited = Object.entries(process.env).filter(
    (entry): entry is [string, string] => entry[1] !== undefined,
  );
  const env = {
    ...Object.fromEntries(inherited),
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: empty,
    GIT_TRACE: trace,
    TMPDIR: temporary ?? '',
    MARK: marks ?? '',
  };
  return { home, marks: marks ?? '', temporary: temporary ?? '', trace, env };
}

/**
 * Configure the tool `rec` in the case's own global file: it writes the files of its two
 * folders to `out`. A repository whose own settings name a tool is asked about first.
 */
function configureTool(made: Scratch): void {
  const list = (folder: string): string => `(cd "${folder}" && find . -type f | sort)`;
  const command =
    `{ echo rec; ${list('$LOCAL')}; echo ---; ${list('$REMOTE')}; } ` +
    '> "$MARK/out.tmp" && mv "$MARK/out.tmp" "$MARK/out"';
  const global = made.env['GIT_CONFIG_GLOBAL'] ?? '';
  execFileSync('git', ['config', '--file', global, 'difftool.rec.cmd', command]);
  execFileSync('git', ['config', '--file', global, 'diff.tool', 'rec']);
}

/** Open the commit whose subject is `subject`, in the list view of its files. */
async function openFiles(page: Page, subject: string): Promise<void> {
  await page.locator('.row', { hasText: subject }).locator('.row__subject').click();
  await expect(page.locator('.details__info')).not.toHaveText('Loading…');
  await page.locator('.details:not([hidden]) button[title="File List View"]').click();
  await expect(page.locator('.files__row:not([hidden])').first()).toBeVisible();
}

/** Right-click the file `name` and answer the entries of the menu that opens. */
async function entriesOf(page: Page, name: string): Promise<string[]> {
  await page.evaluate(
    'new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go)))',
  );
  await page
    .locator('.files__row:not([hidden]) .files__name', { hasText: name })
    .first()
    .click({ button: 'right' });
  await expect(page.locator('.files__menu:not([hidden])')).toBeVisible();
  return page.locator('.files__menu:not([hidden]) > *').allTextContents();
}

/** Choose `ENTRY` of the menu that is open. */
async function chooseEntry(page: Page): Promise<void> {
  await page.locator('.files__menu:not([hidden]) > *', { hasText: ENTRY }).click();
  await expect(page.locator('.files__menu')).toBeHidden();
}

/** Git's own folders in the case's temporary folder. */
const foldersOf = (made: Scratch): string[] =>
  readdirSync(made.temporary).filter((name) => name.startsWith('git-difftool.'));

/**
 * Wait, for at most thirty seconds, until git has removed its folders: it is the last to leave
 * the repository, with the repository as its working folder, so a repository removed before it
 * has gone is refused.
 */
async function gitGone(made: Scratch): Promise<void> {
  for (let tries = 0; tries < 150 && foldersOf(made).length > 0; tries += 1) {
    await new Promise((settle) => setTimeout(settle, 200));
  }
}

/** Run one case on its own repository and scratch folders, and remove them all. */
async function inCase(
  tooled: boolean,
  body: (page: Page, made: Scratch, repository: string) => Promise<void>,
): Promise<void> {
  const made = scratchOf();
  const repository = ownFixture('details', 'script', 6);
  try {
    if (tooled) {
      configureTool(made);
    }
    await withOwnProfile({ open: repository, env: made.env }, async (application) => {
      const page = await application.firstWindow();
      await expect(page.locator('.row:not([hidden])').first()).toBeVisible({ timeout: 60_000 });
      await body(page, made, repository);
    });
  } finally {
    await gitGone(made);
    removeOwnFixtures();
    rmSync(made.home, { recursive: true, force: true });
  }
}

test.afterEach(() => {
  removeOwnFixtures();
});

test('a commit’s file menu ends with the entry, the uncommitted changes’ has none, and choosing it starts the tool', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await inCase(true, async (page, made) => {
    await openFiles(page, TWO_PEOPLE);
    const entries = await entriesOf(page, 'added.txt');
    expect(entries.at(-1)).toBe(ENTRY);
    expect(entries).toHaveLength(7);
    await page.keyboard.press('Escape');
    // The commit above adds a file Windows cannot check out, which git cannot lay out for a tool.
    await openFiles(page, CHECKABLE);
    await entriesOf(page, 'added.txt');
    await chooseEntry(page);
    await expect.poll(() => existsSync(join(made.marks, 'out'))).toBe(true);
    expect(readFileSync(join(made.marks, 'out'), 'utf8').replaceAll('\r\n', '\n')).toBe(
      'rec\n./added.txt\n---\n./added.txt\n',
    );
    await expect(page.locator('.files__error')).toBeHidden();
    await expect.poll(() => foldersOf(made)).toEqual([]);
    await page.keyboard.press('Escape');
    await openFiles(page, 'Uncommitted Changes');
    expect(await entriesOf(page, 'untracked ünï.txt')).not.toContain(ENTRY);
  });
});

test('with no tool configured the notice says so, and git is not asked to open anything', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await inCase(false, async (page, made) => {
    await openFiles(page, TWO_PEOPLE);
    await entriesOf(page, 'added.txt');
    await chooseEntry(page);
    await expect(page.locator('.files__error')).toHaveText(NO_TOOL);
    expect(foldersOf(made)).toEqual([]);
    expect(existsSync(join(made.marks, 'out'))).toBe(false);
    expect(readFileSync(made.trace, 'utf8')).not.toContain('difftool');
  });
});

/** What the bridge answers for `request`, sent as the page could send it. */
function sent(page: Page, request: unknown): Promise<unknown> {
  return page.evaluate(
    (value) =>
      (
        globalThis as unknown as {
          gitGraphical: { directoryDiff: (request: unknown) => Promise<unknown> };
        }
      ).gitGraphical.directoryDiff(value),
    request,
  );
}

test('nothing of the page reaches a command line: a metacharacter in a hash, and fields that were never asked for', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await inCase(true, async (page, made, repository) => {
    await openFiles(page, TWO_PEOPLE);
    const refused = { ok: false, kind: 'bad-request', message: NOT_A_COMMIT };
    for (const hash of [
      `${HASH}; HOSTILE-A`,
      `${HASH.slice(2)} & HOSTILE-B`,
      '--output=HOSTILE-C',
    ]) {
      expect(await sent(page, { target: { kind: 'commit', hash } }), hash).toEqual(refused);
    }
    expect(await sent(page, { target: { kind: 'uncommitted' } })).toEqual(refused);
    expect(await sent(page, undefined)).toEqual(refused);
    expect(foldersOf(made)).toEqual([]);
    expect(existsSync(join(made.marks, 'out'))).toBe(false);
    // A commit of the repository, sent with fields of a hostile page: only its target counts.
    const hash = execFileSync(
      'git',
      ['-C', repository, 'log', '-1', '--format=%H', '--fixed-strings', `--grep=${CHECKABLE}`],
      { encoding: 'utf8' },
    ).trim();
    expect(hash).toHaveLength(40);
    const hostile = {
      target: { kind: 'commit', hash, extra: 'HOSTILE-D' },
      path: 'HOSTILE-E',
      tool: 'HOSTILE-F',
      args: ['--output=HOSTILE-G'],
    };
    expect(await sent(page, hostile)).toEqual({ ok: true, value: { tool: 'rec' } });
    await expect.poll(() => existsSync(join(made.marks, 'out'))).toBe(true);
    const traced = readFileSync(made.trace, 'utf8');
    expect(traced).toContain('--tool=rec');
    expect(traced).not.toMatch(/HOSTILE/);
    // Git is the last to leave the repository: it removes its folder and ends once the tool has.
    await expect.poll(() => foldersOf(made)).toEqual([]);
  });
});

/** Replace the main process's `utilityProcess.fork` by one that records every message posted to the process it makes. */
async function recordPosts(application: ElectronApplication): Promise<void> {
  await application.evaluate(({ utilityProcess }) => {
    const scope = globalThis as unknown as { posted: unknown[] };
    scope.posted = [];
    const real = utilityProcess.fork.bind(utilityProcess);
    utilityProcess.fork = (...made: Parameters<typeof real>): ReturnType<typeof real> => {
      const child = real(...made);
      const post = child.postMessage.bind(child);
      child.postMessage = (message: unknown, ...rest: [never?]): void => {
        scope.posted.push(message);
        post(message, ...rest);
      };
      return child;
    };
  });
}

test('the request handed to the process that reads repositories holds the target alone', async () => {
  test.setTimeout(SLOW_TEST_MS);
  const made = scratchOf();
  const repository = ownFixture('details', 'script', 6);
  try {
    configureTool(made);
    // Launched on no folder, so that the process that reads repositories is started by the open
    // below, after the main process's `utilityProcess.fork` was replaced by one that records
    // every message posted to the process it makes.
    await withOwnProfile({ env: made.env }, async (application) => {
      const page = await application.firstWindow();
      await recordPosts(application);
      const opened = await page.evaluate(
        (path) =>
          (
            globalThis as unknown as {
              gitGraphical: { openRepository: (r: unknown) => Promise<{ ok: boolean }> };
            }
          ).gitGraphical.openRepository({ path, showRemoteBranches: true }),
        repository,
      );
      expect(opened.ok).toBe(true);
      const hash = execFileSync(
        'git',
        ['-C', repository, 'log', '-1', '--format=%H', '--fixed-strings', `--grep=${CHECKABLE}`],
        { encoding: 'utf8' },
      ).trim();
      const hostile = { target: { kind: 'commit', hash, extra: 'x' }, path: 'x', tool: 'x' };
      expect(await sent(page, hostile)).toEqual({ ok: true, value: { tool: 'rec' } });
      const posted = await application.evaluate(
        () => (globalThis as unknown as { posted: Record<string, unknown>[] }).posted,
      );
      const asked = posted.filter((message) => message['kind'] === 'directory-diff');
      expect(asked).toHaveLength(1);
      expect(Object.keys(asked[0] ?? {}).toSorted()).toEqual(['id', 'kind', 'target']);
      expect(asked[0]?.['target']).toEqual({ kind: 'commit', hash });
      await expect.poll(() => existsSync(join(made.marks, 'out'))).toBe(true);
      await expect.poll(() => foldersOf(made)).toEqual([]);
    });
  } finally {
    await gitGone(made);
    removeOwnFixtures();
    rmSync(made.home, { recursive: true, force: true });
  }
});
