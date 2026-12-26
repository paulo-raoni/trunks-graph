import { mkdtempSync, readFileSync, rmSync, writeFileSync, renameSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { FailureKind } from '../contracts/index';
import type { DiffHunk, FileDiff, FileDiffRequest, Result } from '../contracts/index';

import { fixtureAt, gitLines } from './fixtures.spec-support';
import { createGitRepositoryReader } from './git-repository-reader';
import {
  every,
  neighbour,
  pageOutcome,
  quiet,
  readsOf,
  ofItsOwn,
} from './git-reading.spec-support';
import type { Scratch } from './git-reading.spec-support';
import { checkedReader } from './git-trust';

/**
 * One file's diff read through the adapter from the `details` fixture
 * (`test/fixtures/generate.ts`; `git-details.spec.ts` describes its history), each
 * reply asserted whole, with the git processes the request started, counted by
 * git: `GIT_TRACE2_EVENT`, set to a file for the length of one request, makes
 * every git process append a `start` event to it, as `git-details.spec.ts`
 * counts them. Those helpers are written out again here, because importing a
 * test module registers its suites as well.
 */

const reader = createGitRepositoryReader();

let where = '';
let scratch = '';
const hashes = new Map<string, string>();
const REVISIONS = ['main~4', 'main~3', 'main~2', 'main^1', 'main'];

beforeAll(async () => {
  where = fixtureAt('details');
  const named = gitLines(where, ['rev-parse', ...REVISIONS]);
  REVISIONS.forEach((revision, at) => hashes.set(revision, named[at] ?? ''));
  scratch = mkdtempSync(join(tmpdir(), 'git-graphical-file-diff-'));
  expect((await reader.describe()).ok).toBe(true);
});

afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

const commit = (revision: string): FileDiffRequest['target'] => ({
  kind: 'commit',
  hash: hashes.get(revision) ?? '',
});

/** The git command of one trace `start` event's argument list: the first word that is not an option. */
function commandOf(argv: readonly string[]): string {
  for (let at = 1; at < argv.length; at += 1) {
    const word = argv[at] ?? '';
    if (word === '-C' || word === '-c') {
      at += 1;
    } else if (!word.startsWith('-')) {
      return word;
    }
  }
  return '';
}

/** One request's reply, and the git commands it started, in order. */
interface Counted {
  readonly reply: Result<FileDiff>;
  readonly started: readonly string[];
}

/** Ask for one file's diff in `repositoryPath`, counting the git processes started. */
async function counted(
  request: Partial<FileDiffRequest>,
  repositoryPath = where,
): Promise<Counted> {
  const trace = join(scratch, `trace-${String(Date.now())}-${String(Math.random()).slice(2)}.json`);
  writeFileSync(trace, '');
  const saved = process.env['GIT_TRACE2_EVENT'];
  process.env['GIT_TRACE2_EVENT'] = trace;
  try {
    const query = {
      oldPath: null,
      untracked: false,
      compare: 'changes' as const,
      encoding: 'utf-8' as const,
      ...request,
      repositoryPath,
    };
    const reply = await reader.readFileDiff(query as FileDiffRequest & { repositoryPath: string });
    const started = readFileSync(trace, 'utf8')
      .split('\n')
      .filter((line) => line.includes('"event":"start"'))
      .map((line) => commandOf((JSON.parse(line) as { argv?: string[] }).argv ?? []));
    return { reply, started };
  } finally {
    if (saved === undefined) {
      Reflect.deleteProperty(process.env, 'GIT_TRACE2_EVENT');
    } else {
      process.env['GIT_TRACE2_EVENT'] = saved;
    }
  }
}

const KINDS: Record<string, 'context' | 'removed' | 'added'> = {
  ' ': 'context',
  '-': 'removed',
  '+': 'added',
};

/** A hunk from its four numbers and its lines as git writes them, each kind's character first. */
function hunk(
  [oldStart = 0, oldLines = 0, newStart = 0, newLines = 0]: number[],
  ...lines: string[]
): DiffHunk {
  const read = lines.map((line) => ({
    kind: KINDS[line.charAt(0)] ?? 'context',
    text: line.slice(1),
  }));
  return { oldStart, oldLines, newStart, newLines, lines: read };
}

/** A whole successful reply. */
function success(
  path: string,
  fields: Partial<FileDiff>,
  oldPath: string | null = null,
): Result<FileDiff> {
  const none = {
    binary: false,
    hunks: [],
    oldLacksFinalNewline: false,
    newLacksFinalNewline: false,
  };
  return { ok: true, value: { path, oldPath, ...none, truncated: false, ...fields } };
}

const TWO = ['rev-parse', 'diff'];

describe('a file of a commit, read against its first parent in two git processes', () => {
  it('reads a modified file, a deletion and a binary file', async () => {
    const leaf = await counted({ target: commit('main~3'), path: 'deep/er/still/leaf.txt' });
    const hunks = [hunk([1, 1, 1, 2], ' leaf', '+and a second line')];
    expect(leaf).toEqual({ reply: success('deep/er/still/leaf.txt', { hunks }), started: TWO });
    const gone = await counted({ target: commit('main~3'), path: 'delete-me.txt' });
    const removed = [hunk([1, 1, 0, 0], '-to be deleted')];
    expect(gone).toEqual({ reply: success('delete-me.txt', { hunks: removed }), started: TWO });
    const binary = await counted({ target: commit('main~3'), path: 'binary.dat' });
    expect(binary).toEqual({ reply: success('binary.dat', { binary: true }), started: TWO });
  });

  it('reads a rename as a rename, its unchanged lines as context', async () => {
    const request = { target: commit('main~3'), path: 'renamed.txt', oldPath: 'rename-me.txt' };
    const lines = [' one', ' two', '-three', '+THREE', ' four', ' five'];
    const hunks = [hunk([1, 5, 1, 5], ...lines)];
    expect(await counted(request)).toEqual({
      reply: success('renamed.txt', { hunks }, 'rename-me.txt'),
      started: TWO,
    });
  });

  it('reads the names outside ASCII and those holding URI separators, as added', async () => {
    for (const [path, text] of [
      ['naïve café 日本.txt', '+not ASCII'],
      ['hash#percent%.txt', '+URI separators'],
    ] as const) {
      const hunks = [hunk([0, 0, 1, 1], text)];
      expect(await counted({ target: commit('main~3'), path }), path).toEqual({
        reply: success(path, { hunks }),
        started: TWO,
      });
    }
  });

  it('reads a root commit against the empty tree, and a merge against its first parent', async () => {
    const root = await counted({ target: commit('main~4'), path: 'rename-me.txt' });
    const hunks = [hunk([0, 0, 1, 5], '+one', '+two', '+three', '+four', '+five')];
    expect(root).toEqual({ reply: success('rename-me.txt', { hunks }), started: TWO });
    const merge = await counted({ target: commit('main'), path: 'side.txt' });
    const side = [hunk([0, 0, 1, 1], '+side')];
    expect(merge).toEqual({ reply: success('side.txt', { hunks: side }), started: TWO });
  });
});

describe('a file the commit did not change', () => {
  it('is refused, and no other commit’s lines come back', async () => {
    // added.txt is changed by main^1 and main~3, and not by the merge main or by main~2.
    for (const [revision, path] of [
      ['main', 'added.txt'],
      ['main~2', 'renamed.txt'],
    ] as const) {
      expect(await counted({ target: commit(revision), path }), revision).toEqual({
        reply: {
          ok: false,
          kind: FailureKind.BadRequest,
          message: `Git printed no change of \`${path}\` there.`,
        },
        started: TWO,
      });
    }
  });
});

describe('a repository opened by a folder inside it', () => {
  it('reads a file under the folder and one outside it by their paths from the top level', async () => {
    const inside = join(where, 'deep', 'er');
    for (const request of [
      { target: commit('main~3'), path: 'deep/er/still/leaf.txt' },
      { target: commit('main~3'), path: 'renamed.txt', oldPath: 'rename-me.txt' },
      { target: { kind: 'uncommitted' } as const, path: 'deep/er/still/leaf.txt' },
      { target: { kind: 'uncommitted' } as const, path: 'untracked ünï.txt', untracked: true },
    ]) {
      const fromTop = await counted(request);
      expect(fromTop.reply.ok, request.path).toBe(true);
      expect(await counted(request, inside), request.path).toEqual(fromTop);
    }
  });
});

describe('the uncommitted changes', () => {
  it('reads a tracked file against HEAD, staged or not, in two git processes', async () => {
    const leaf = await counted({ target: { kind: 'uncommitted' }, path: 'deep/er/still/leaf.txt' });
    const hunks = [hunk([1, 2, 1, 3], ' leaf', ' and a second line', '+and an uncommitted third')];
    expect(leaf).toEqual({ reply: success('deep/er/still/leaf.txt', { hunks }), started: TWO });
    const staged = await counted({ target: { kind: 'uncommitted' }, path: 'staged ✓ #%.txt' });
    const added = [hunk([0, 0, 1, 1], '+staged')];
    expect(staged).toEqual({ reply: success('staged ✓ #%.txt', { hunks: added }), started: TWO });
  });

  it('reads an untracked file from the disk, in one git process', async () => {
    const path = 'untracked ünï.txt';
    const untracked = await counted({ target: { kind: 'uncommitted' }, path, untracked: true });
    const hunks = [hunk([0, 0, 1, 1], '+untracked')];
    expect(untracked).toEqual({ reply: success(path, { hunks }), started: ['rev-parse'] });
  });
});

describe('a request that is not one, and git’s own failures', () => {
  it('refuses a target that is not one, and starts no git process', async () => {
    const message =
      'The file asked for is in neither a commit by its full object name nor the uncommitted changes.';
    for (const target of [
      { kind: 'commit', hash: 'HEAD~1' },
      { kind: 'commit', hash: '--output=x' },
      undefined,
    ]) {
      const { reply, started } = await counted({
        target: target as FileDiffRequest['target'],
        path: 'a',
      });
      expect(reply, JSON.stringify(target)).toEqual({
        ok: false,
        kind: FailureKind.BadRequest,
        message,
      });
      expect(started).toEqual([]);
    }
  });

  it('reads a path that looks like an option or a magic pathspec only as a name', async () => {
    for (const path of ['--output=x', ':(top)renamed.txt']) {
      const message = `Git printed no change of \`${path}\` there.`;
      expect(await counted({ target: commit('main~3'), path }), path).toEqual({
        reply: { ok: false, kind: FailureKind.BadRequest, message },
        started: TWO,
      });
    }
    expect(gitLines(where, ['status', '--porcelain', '--', 'x'])).toEqual([]);
  });

  it('answers an object name the repository does not hold, and a removed repository, with git’s failure', async () => {
    const missing = await counted({
      target: { kind: 'commit', hash: '0123456789'.repeat(4) },
      path: 'a',
    });
    expect(missing.reply).toMatchObject({ ok: false, kind: FailureKind.GitFailed });
    expect(missing.reply.ok ? '' : missing.reply.message).toContain('0123456789'.repeat(4));
    expect(missing.started).toEqual(['rev-parse']);
    const gone = await counted(
      { target: commit('main'), path: 'a' },
      join(scratch, 'no-repository'),
    );
    expect(gone.reply).toMatchObject({ ok: false, kind: FailureKind.GitFailed });
  });
});

/** A scratch of its own, and the reader that asks, for the cases below. */
let made: Scratch;
const asking = checkedReader(createGitRepositoryReader(), () => undefined);

if (process.platform !== 'win32') {
  describe('a folder whose name git’s answer could be taken for another', () => {
    ofItsOwn((scratched) => (made = scratched));

    it('is read as itself when it ends in a carriage return', async () => {
      const [where, hash] = quiet(made, 'cr\r');
      neighbour(made, 'cr', where);
      const link = join(made.folder, 'to-cr');
      symlinkSync(where, link);
      // Git is asked, and answers that the file is as committed.
      const { answers } = every(made, asking, 'read');
      expect(await readsOf(made, asking, link, hash)).toEqual({
        answers: { ...answers, uncommitted: 'bad-request' },
        ran: false,
      });
    });

    it('is not taken for the folder its first line names', async () => {
      // The diffs take a last line that reads as an object name for one, and refuse.
      const [where, hash] = quiet(made, `lf\n${'1'.repeat(40)}`);
      neighbour(made, 'lf', where);
      made.clear();
      const { answers } = every(made, asking, FailureKind.GitFailed);
      expect(await readsOf(made, asking, where, hash)).toEqual({
        answers: { ...answers, place: 'read', archive: 'read' },
        ran: false,
      });
    });
  });
}

if (process.platform === 'linux') {
  describe('a folder whose name is not UTF-8', () => {
    ofItsOwn((scratched) => (made = scratched));

    const notText = (path: string): Buffer =>
      Buffer.concat([Buffer.from(path), Buffer.from([0xff])]);

    it('is not taken for the folder of the character that replaces it', async () => {
      const [text, hash] = quiet(made, 'bytes');
      neighbour(made, 'bytes\ufffd', text);
      renameSync(text, notText(join(made.folder, 'bytes')));
      const link = join(made.folder, 'to-bytes');
      symlinkSync(notText('bytes'), link);
      made.clear();
      expect(await pageOutcome(asking, link)).toBe('read');
      expect(await readsOf(made, asking, link, hash)).toEqual(
        every(made, asking, FailureKind.GitFailed),
      );
    });
  });
}
