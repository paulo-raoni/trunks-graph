import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { fixture, withOwnProfile } from './support/fixtures';

/**
 * A file's diff asked for from the page, through the bridge, the main process's
 * check and the utility process (E04-M02-S04), on the `details` fixture. The diff
 * view draws these replies (E04-M02-S05, `diff-view.spec.ts`); here each reply is held
 * whole as the page receives it. The git processes the application starts are counted by git, as
 * `budgets-git.spec.ts` counts them: `GIT_TRACE2_EVENT` in the application's
 * environment makes every git process it starts append a `start` event to a file.
 */

const TWO_PEOPLE = 'rename, delete, add and modify, by two people';

/** The bridge call a page can make, with whatever it is given. */
function ask(page: Page, request: unknown): Promise<unknown> {
  return page.evaluate(
    (given) =>
      (
        globalThis as unknown as { gitGraphical: { fileDiff: (r: unknown) => Promise<unknown> } }
      ).gitGraphical.fileDiff(given),
    request,
  );
}

/** How many git processes have written their start to `trace`. */
function started(trace: string): number {
  return readFileSync(trace, 'utf8')
    .split('\n')
    .filter((line) => line.includes('"event":"start"')).length;
}

const KINDS: Record<string, string> = { ' ': 'context', '-': 'removed', '+': 'added' };

/** A hunk from its four numbers and its lines as git writes them, each kind's character first. */
function hunk(numbers: readonly number[], ...lines: string[]): unknown {
  const [oldStart, oldLines, newStart, newLines] = numbers;
  const read = lines.map((one) => ({ kind: KINDS[one.charAt(0)], text: one.slice(1) }));
  return { oldStart, oldLines, newStart, newLines, lines: read };
}

/** A whole successful reply. */
function success(
  path: string,
  fields: Record<string, unknown>,
  oldPath: string | null = null,
): unknown {
  const none = { binary: false, hunks: [], oldLacksFinalNewline: false };
  return {
    ok: true,
    value: { path, oldPath, ...none, newLacksFinalNewline: false, truncated: false, ...fields },
  };
}

/** A request for a file of the commit `hash`. */
function of(
  hash: string,
  path: string,
  oldPath: unknown = null,
  untracked: unknown = false,
  compare: unknown = 'changes',
  encoding: unknown = 'utf-8',
): unknown {
  return { target: { kind: 'commit', hash }, path, oldPath, untracked, compare, encoding };
}

/** Read a modified, a binary, a renamed and an untracked file, each reply whole. */
async function readsEach(page: Page, hash: string): Promise<void> {
  const leaf = [hunk([1, 1, 1, 2], ' leaf', '+and a second line')];
  expect(await ask(page, of(hash, 'deep/er/still/leaf.txt'))).toEqual(
    success('deep/er/still/leaf.txt', { hunks: leaf }),
  );
  const whole = [hunk([0, 0, 1, 2], '+leaf', '+and a second line')];
  expect(await ask(page, of(hash, 'deep/er/still/leaf.txt', null, false, 'at-revision'))).toEqual(
    success('deep/er/still/leaf.txt', { hunks: whole }),
  );
  expect(await ask(page, of(hash, 'binary.dat'))).toEqual(success('binary.dat', { binary: true }));
  const renamed = [hunk([1, 5, 1, 5], ' one', ' two', '-three', '+THREE', ' four', ' five')];
  expect(await ask(page, of(hash, 'renamed.txt', 'rename-me.txt'))).toEqual(
    success('renamed.txt', { hunks: renamed }, 'rename-me.txt'),
  );
  const path = 'untracked ünï.txt';
  const untracked = {
    target: { kind: 'uncommitted' },
    path,
    oldPath: null,
    untracked: true,
    compare: 'changes',
    encoding: 'utf-8',
  };
  const added = [hunk([0, 0, 1, 1], '+untracked')];
  expect(await ask(page, untracked)).toEqual(success(path, { hunks: added }));
}

/** Ask for requests that are not one, and hold that each is refused and no git process starts. */
async function refusesEach(page: Page, hash: string, trace: string): Promise<void> {
  const before = started(trace);
  const message =
    'The request names no file of a commit or of the uncommitted changes whose diff can be read.';
  for (const request of [
    of(hash, '../x'),
    of(hash, 'a\\b'),
    {
      target: { kind: 'commit', hash: 'HEAD~1' },
      path: 'renamed.txt',
      oldPath: null,
      untracked: false,
      compare: 'changes',
      encoding: 'utf-8',
    },
    of(hash, 'renamed.txt', 7),
    of(hash, 'u.txt', 'renamed.txt', true),
    of(hash, 'u.txt', null, 'yes'),
    ...['at-revision', 'with-working-file'].flatMap((compare) => [
      { ...(of(hash, 'a.txt', null, false, compare) as object), target: { kind: 'uncommitted' } },
      { ...(of(hash, 'a.txt', null, true, compare) as object), target: { kind: 'uncommitted' } },
      of(hash, 'renamed.txt', 'rename-me.txt', false, compare),
    ]),
    of(hash, 'a.txt', null, false, 'changed'),
    of(hash, 'a.txt', null, false, null),
    { target: { kind: 'commit', hash }, path: 'a.txt', oldPath: null, untracked: false },
    // E04-M02-S07: no encoding is a refusal, and so is a label that is not one of the eight.
    ...[null, 'latin1', 'iso-8859-1', 'UTF-8', 'utf-16le', 8].map((encoding) =>
      of(hash, 'a.txt', null, false, 'changes', encoding),
    ),
    Object.fromEntries(
      Object.entries(of(hash, 'a.txt') as object).filter(([key]) => key !== 'encoding'),
    ),
    null,
  ]) {
    expect(await ask(page, request), JSON.stringify(request)).toEqual({
      ok: false,
      kind: 'bad-request',
      message,
    });
  }
  expect(started(trace)).toBe(before);
}

test('a file’s diff is read from the page, and a request that is not one starts no git', async () => {
  test.setTimeout(240_000);
  const repository = fixture('details', 'script', 6);
  const hash = execFileSync('git', ['-C', repository, 'rev-parse', 'main~3'], {
    encoding: 'utf8',
  }).trim();
  const scratch = mkdtempSync(join(tmpdir(), 'git-graphical-file-diff-e2e-'));
  const trace = join(scratch, 'trace.json');
  writeFileSync(trace, '');
  const env = { ...(process.env as Record<string, string>), GIT_TRACE2_EVENT: trace };
  try {
    await withOwnProfile({ open: repository, env }, async (application) => {
      const page = await application.firstWindow();
      await expect(page.locator('.row', { hasText: TWO_PEOPLE })).toBeVisible({ timeout: 60_000 });
      await readsEach(page, hash);
      await refusesEach(page, hash, trace);
    });
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});
