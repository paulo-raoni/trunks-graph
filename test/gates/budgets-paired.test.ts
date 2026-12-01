import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { gateModule, root } from './report';

/**
 * The decisions of the paired budgets comparison, held: `scripts/gates/budgets-paired.js`
 * and the three modules it is made of, which the workflow's `budgets` jobs call
 * (`AGENTS.md` §11, *Paired readings*).
 *
 * Four things are decided there and each is held here: the verdict of one figure
 * from the readings of the two trees, the lane scope a branch name holds, the Base
 * a lane or a promotion is compared with, and which case ids run which files.
 *
 * The Base is read in a repository built here, in a temporary directory of this
 * run's own and removed after, never in this one: a lane cut from a merge commit,
 * a lane rebased onto a later `dev` commit, a branch with no lane commit, and a
 * history with and without a promotion tag.
 *
 * **The lines this hinges on** are the comparison of the head's median with the
 * Base's median and spread in `pairedVerdict`, which the first cases hold from
 * both sides (worse by exactly the spread is green, by more is red), and the
 * `scopeOfSubject` comparison in `laneBase`, which the Base cases hold.
 */

type Reading = number | undefined;
type Verdict = { verdict: 'green' | 'red' | 'unmeasured'; why?: string };
type Figure = { value: number; absolute: string };
type Case = { vitest?: string[]; playwright?: object; figures: string[] };
type Found = { hash: string; how: string };

interface Paired {
  readonly READINGS: number;
  readonly CASES: Readonly<Record<string, Case>>;
  readonly LINE_FIGURES: readonly string[];
  readonly pairedVerdict: (b: readonly Reading[], h: readonly Reading[], s?: boolean) => Verdict;
  readonly laneScopeOf: (ref: string) => string | undefined;
  readonly isPromotionRef: (ref: string) => boolean;
  readonly laneBase: (directory: string, scope: string) => { hash: string; walked: number };
  readonly baseOfRef: (directory: string, ref: string) => Found;
  readonly figuresOf: (out: string) => { figures: Map<string, Figure>; references: string[] };
  readonly endedBy: (output: string) => string;
  readonly commandOf: (id: string, tree: string) => string[];
}

const paired = await gateModule<Paired>('budgets-paired.js');

/** The verdict of the Base's readings against as many identical readings of the head. */
const against = (base: readonly number[], head: number, smaller = false): Verdict['verdict'] =>
  paired.pairedVerdict(base, Array<number>(base.length).fill(head), smaller).verdict;

describe('the paired verdict of one figure', () => {
  const base = [100, 105, 110, 102, 108];

  it('is green when the head is worse by exactly the spread of the Base, red by more', () => {
    expect(against(base, 115)).toBe('green');
    expect(against(base, 116)).toBe('red');
  });

  it('is green when the head is better, and red by any amount when the Base never varied', () => {
    expect(against(base, 1)).toBe('green');
    expect(paired.pairedVerdict([10, 10, 10, 10, 12], [10, 10, 10, 10, 9000]).verdict).toBe(
      'green',
    );
    expect(against([100, 100, 100], 100)).toBe('green');
    expect(against([100, 100, 100], 101)).toBe('red');
  });

  it('reads fewer as worse for a figure that asks it, by the same spread', () => {
    const fewer = [20, 22, 24, 21, 23];
    expect(against(fewer, 18, true)).toBe('green');
    expect(against(fewer, 17, true)).toBe('red');
  });

  it('is fixed at five readings of each tree', () => {
    expect(paired.READINGS).toBe(5);
  });
});

describe('the paired verdict of a figure that is missing', () => {
  it('is red for a figure missing from some readings, naming where', () => {
    const fromHead = paired.pairedVerdict([1, 1, 1], [1, undefined, 1]);
    expect([fromHead.verdict, fromHead.why]).toEqual([
      'red',
      'the figure is missing: the Base in 0 of 3, the head in 1 of 3',
    ]);
    expect(paired.pairedVerdict([1, undefined, 1], [1, 1, 1]).why).toContain('the Base in 1 of 3');
    expect(paired.pairedVerdict([1, 1], [undefined, undefined]).verdict).toBe('red');
  });

  it('is unmeasured, and not red, for a figure missing from every reading of both trees', () => {
    const none = [undefined, undefined];
    expect(paired.pairedVerdict(none, none).verdict).toBe('unmeasured');
  });
});

describe('the lane scope a branch name holds', () => {
  it.each([
    ['feat/e01-m02-s03-lane-colours', 'e01-m02-s03'],
    ['fix/e01-m02-fix-01', 'e01-m02-fix-01'],
    ['refs/heads/ci/e04-m02-s09-ci-on-lane-branches', 'e04-m02-s09'],
    ['ci/e04-m02-s09-ci-on-lane-branches--probe-1', 'e04-m02-s09'],
    ['fix/e01-m02-fix-12--probe-3', 'e01-m02-fix-12'],
  ])('reads %s as the lane %s', (branch, scope) => {
    expect(paired.laneScopeOf(branch)).toBe(scope);
  });

  it.each([
    'dev',
    'wip/e01-m02-s03-x',
    'feat/e1-m02-s03-x',
    'feat/e01-m02-s03-Upper',
    'feat/not-a-lane',
  ])('reads %s as no lane', (branch) => {
    expect(paired.laneScopeOf(branch)).toBeUndefined();
  });

  it.each([
    ['heads/dev', true],
    ['heads/main', true],
    ['heads/review/e04-m02-01', true],
    ['pull/12/merge', true],
    ['heads/feat/e01-m02-s03-x', false],
    ['tags/v0.1.0', false],
  ])('compares refs/%s with a promotion: %s', (ref, promotion) => {
    expect(paired.isPromotionRef(`refs/${ref}`)).toBe(promotion);
  });
});

let repository = '';

/** Git in the built repository, with an identity and no signing of its own. */
function git(...args: readonly string[]): string {
  const identity = ['-c', 'user.name=Base', '-c', 'user.email=base@fixture.invalid'];
  const unsigned = ['-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false'];
  return execFileSync('git', [...identity, ...unsigned, '-C', repository, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function commit(subject: string): string {
  git('commit', '--quiet', '--allow-empty', '-m', subject);
  return git('rev-parse', 'HEAD');
}

const hashes: Record<string, string> = {};

/** A lane merged into dev with --no-ff as `AGENTS.md` section 5 merges one, and a lane cut from it. */
function buildLanes(): void {
  git('switch', '--quiet', '--create', 'feat/e01-m02-s01-merged');
  commit('feat(e01-m02-s01): first commit of a lane');
  commit('test(e01-m02-s01): second commit of a lane');
  git('switch', '--quiet', 'dev');
  git('merge', '--quiet', '--no-ff', 'feat/e01-m02-s01-merged', '-m', 'feat(e01-m02-s01): merged');
  hashes['merge'] = git('rev-parse', 'HEAD');
  git('switch', '--quiet', '--create', 'feat/e01-m02-s02-cut');
  commit('feat(e01-m02-s02): first');
  commit('test(e01-m02-s02): second');
  // dev moves on, and the lane is rebased onto it, as a `## Rebase` does.
  git('switch', '--quiet', 'dev');
  hashes['moved'] = commit('docs(plan): dev moves on');
  git('switch', '--quiet', '--create', 'feat/e01-m02-s02-rebased', 'feat/e01-m02-s02-cut');
  git('rebase', '--quiet', 'dev');
}

beforeAll(() => {
  repository = mkdtempSync(join(tmpdir(), 'gg-paired-base-'));
  git('init', '--quiet', '--initial-branch=dev');
  commit('chore: scaffold');
  git('tag', '-a', 'v0.1.0', '-m', 'first promotion');
  hashes['tag'] = git('rev-parse', 'HEAD');
  hashes['plan'] = commit('docs(plan): plan the next milestone');
  buildLanes();
  git('switch', '--quiet', '--orphan', 'only-lane');
  commit('feat(e01-m02-s09): the only commit there is');
  git('switch', '--quiet', '--orphan', 'untagged');
  commit('chore: nothing promoted');
});

afterAll(() => {
  rmSync(repository, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});

describe('the Base of a lane, read in a repository built here', () => {
  it('is the merge commit a lane was cut from, with the lane commits walked', () => {
    git('switch', '--quiet', 'feat/e01-m02-s02-cut');
    expect(paired.laneBase(repository, 'e01-m02-s02')).toMatchObject({
      hash: hashes['merge'],
      walked: 2,
    });
  });

  it('is the dev commit a lane was rebased onto', () => {
    git('switch', '--quiet', 'feat/e01-m02-s02-rebased');
    expect(paired.laneBase(repository, 'e01-m02-s02')).toMatchObject({
      hash: hashes['moved'],
      walked: 2,
    });
  });

  it('stops at the first commit that is not of its lane, and reads no other lane as its own', () => {
    git('switch', '--quiet', 'feat/e01-m02-s01-merged');
    expect(paired.laneBase(repository, 'e01-m02-s01')).toMatchObject({
      hash: hashes['plan'],
      walked: 2,
    });
    git('switch', '--quiet', 'feat/e01-m02-s02-cut');
    expect(() => paired.laneBase(repository, 'e01-m02-s01')).toThrow(
      /no lane commit of e01-m02-s01/,
    );
  });

  it('fails for a branch with no lane commit, and for a history that is nothing but the lane', () => {
    git('switch', '--quiet', 'dev');
    expect(() => paired.laneBase(repository, 'e01-m02-s09')).toThrow(
      /no lane commit of e01-m02-s09/,
    );
    git('switch', '--quiet', 'only-lane');
    expect(() => paired.laneBase(repository, 'e01-m02-s09')).toThrow(/no commit that is not of/);
  });
});

describe('the Base of a pushed ref, read in the same repository', () => {
  it('fails, in the task sentence, for a branch name that holds no lane scope', () => {
    git('switch', '--quiet', 'dev');
    expect(() => paired.baseOfRef(repository, 'refs/heads/feat/not-a-lane')).toThrow(
      /holds no lane scope/,
    );
  });

  it('reads the lane scope out of a probe branch name and finds the same Base', () => {
    git('switch', '--quiet', 'feat/e01-m02-s02-cut');
    const found = paired.baseOfRef(repository, 'refs/heads/feat/e01-m02-s02-cut--probe-2');
    expect(found.hash).toBe(hashes['merge']);
    expect(found.how).toContain('2 lane commits of e01-m02-s02 walked');
  });

  it('is the previous promotion tag for dev, a review branch and a pull request, whatever HEAD is', () => {
    for (const branch of ['dev', 'feat/e01-m02-s02-cut']) {
      git('switch', '--quiet', branch);
      for (const ref of ['refs/heads/dev', 'refs/heads/review/e04-m02-01', 'refs/pull/7/merge']) {
        const found = paired.baseOfRef(repository, ref);
        expect([found.hash, found.how]).toEqual([
          hashes['tag'],
          'the previous promotion tag v0.1.0',
        ]);
      }
    }
  });

  it('fails for a promotion ref with no promotion tag behind HEAD', () => {
    git('switch', '--quiet', 'untagged');
    expect(() => paired.baseOfRef(repository, 'refs/heads/main')).toThrow(/no promotion tag/);
  });
});

describe('the figures a case prints', () => {
  const output = [
    '  ok   [ci regime] cold start to a painted window, empty repository, fastest of ten is 812 ms, against a baseline of 700.',
    '  FAIL [ci regime] longest main-thread frame, as timed, of the run where it is shortest regressed to 41.5 ms from a baseline of 10.',
    '  ok   milliseconds to build ten thousand commits is 55.25 ms, against a baseline of 60. [10000 commits]',
    '  ok   [strict regime] processor time while idle is NaN per cent, against a baseline of 1.',
    "  kept reading: the reference's 2400 timings have a 95th percentile of 3.4 ms, against a bound of 4 ms",
    "  DISCARDED reading 1 of 3: the reference's 2400 timings have a 95th percentile of 5.0 ms: slow",
    '  ten cancelled: the utility process 120.5 MiB, every process 640.0 MiB',
    '  ten completed: the utility process 130.0 MiB, every process 650.5 MiB, read at the cap',
    '  a 2210 ms load answered 87 main-process round trips, worst 41 ms',
  ].join('\r\n');
  const read = paired.figuresOf(output);
  const value = (name: string): number | undefined => read.figures.get(name)?.value;

  it('reads every verdict line, with or without a regime, with the case’s own judgement', () => {
    const name = 'cold start to a painted window, empty repository, fastest of ten';
    expect(read.figures.get(name)).toEqual({ value: 812, absolute: 'ok' });
    const longest = 'longest main-thread frame, as timed, of the run where it is shortest';
    expect(read.figures.get(longest)).toEqual({ value: 41.5, absolute: 'FAIL' });
    expect(value('milliseconds to build ten thousand commits')).toBe(55.25);
    expect(read.figures.has('processor time while idle')).toBe(false);

    expect(value('ten cancelled: the utility process, MiB')).toBe(120.5);
    expect(value('ten completed: every process, MiB')).toBe(650.5);
    expect(value('main-process round trips answered during a load')).toBe(87);
    expect(value('worst main-process round trip during a load, ms')).toBe(41);
    expect(read.references).toEqual(['kept 3.4 ms', 'DISCARDED 5.0 ms']);
  });

  it('names the assertion that ended a case before its figures printed', () => {
    const lines = ['  1) [budgets] > a', '    Error: expect(received).toBe(1)', '  > 118 |  x'];
    expect(paired.endedBy(lines.join('\n'))).toBe('Error: expect(received).toBe(1) / > 118 |  x');
    expect(paired.endedBy('nothing')).toBe('no error line in the output');
  });
});

/** Every file a case is read from: the budgets suites and the timed benchmarks. */
function caseSources(): string {
  const under = (folder: string, keep: (name: string) => boolean): string[] =>
    readdirSync(join(root, folder))
      .filter(keep)
      .map((name) => join(root, folder, name));
  const suites = under('test/e2e', (name) => /^(budgets-.*|open-repository)\.spec\.ts$/.test(name));
  return [...suites, ...under('perf', (name) => name.endsWith('.timed.perf.test.ts'))]
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n');
}

interface Suite {
  readonly specs?: readonly { readonly title: string; readonly file: string }[];
  readonly suites?: readonly Suite[];
}

const walk = (suite: Suite): string[] => [
  ...(suite.specs ?? []).map((spec) => `${spec.file} > ${spec.title}`),
  ...(suite.suites ?? []).flatMap(walk),
];

/** The cases `playwright test --list` shows for `args`, as `file > title`. */
function listed(args: readonly string[]): string[] {
  const cli = join(root, 'node_modules', '@playwright', 'test', 'cli.js');
  const output = execFileSync(
    process.execPath,
    [cli, 'test', '--list', '--reporter=json', ...args],
    {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  return (JSON.parse(output) as { suites: Suite[] }).suites.flatMap(walk);
}

describe('the case ids', () => {
  it('run every timed benchmark file of perf/, and no other', () => {
    const onDisk = readdirSync(join(root, 'perf')).filter((name) =>
      name.endsWith('.timed.perf.test.ts'),
    );
    const named = Object.values(paired.CASES).flatMap((each) => each.vitest ?? []);
    expect(named.sort()).toEqual(onDisk.sort());
  });

  it('name figures that the case files print, but for the ones read from a line a case prints', () => {
    const text = caseSources();
    const names = Object.values(paired.CASES).flatMap((each) => each.figures);
    const missing = names
      .filter((name) => !paired.LINE_FIGURES.includes(name))
      .filter((name) => !text.includes(name));
    expect(missing).toEqual([]);
  });

  it('select, through the command a reading runs, one budgets case each, and every one between them', () => {
    const every = listed(['--project=budgets']);
    expect(every.length).toBeGreaterThan(0);
    const chosen = Object.keys(paired.CASES)
      .filter((id) => paired.CASES[id]?.playwright !== undefined)
      .flatMap((id) => {
        const [, , , ...arguments_] = paired.commandOf(id, root);
        const found = listed(['--project=budgets', ...arguments_]);
        expect(found, id).toHaveLength(1);
        return found;
      });
    expect(chosen.sort()).toEqual(every.sort());
  });
});
