/**
 * The `chaos` repository: the history real projects grow, written from a seed.
 *
 * Every other fixture is tame (a line, one merge, two roots, three short
 * branches). This one holds what makes a commit graph hard to lay out: dozens of
 * branches alive for hundreds of commits at once, merges in both directions,
 * criss-cross merges, octopus merges, squashes, rebased and cherry-picked work,
 * branches merged and deleted, orphan histories, and commit dates that run
 * backwards. {@link chaosHistory} is a **pure function of its parameters**: it
 * reads no clock and no machine, and its random numbers come from a
 * `Math.imul` generator written below, so one seed gives one repository, with
 * the same object names, on every machine.
 *
 * It imports nothing from `generate.ts`, not even a type: the dependency
 * cruiser follows type imports, and `generate.ts` imports this file. What it
 * returns is steps for `generate.ts` to run: one `git fast-import` stream that
 * writes every commit, then what a stream cannot do. {@link chaosShape} is the
 * thin function that runs them, given `generate.ts`'s own `scripted`.
 *
 * Every commit made is reachable from a branch, a remote-tracking branch or a
 * stash, so a page of the repository has exactly `commits` rows, the two stash
 * commits among them. A commit dropped when its branch is squashed and deleted
 * is not written at all.
 *
 * A branch's `fate` is `deleted` when it has no label at the end (its commits
 * are written on a scratch ref that is deleted), or `remote` when only a
 * remote-tracking branch names it. It is `held` when no random event may touch
 * it: an orphan history not yet joined, and HEAD's branch.
 */

type Person = Record<'authorName' | 'authorEmail' | 'committerName' | 'committerEmail', string>;
export interface ChaosParameters {
  readonly seed: number;
  readonly commits: number;
  readonly identity: Person;
  readonly seconds: number;
  readonly step: number;
  readonly zone: string;
}
export type ChaosStep = { args: string[]; input?: string[] };
type Fate = 'alive' | 'deleted' | 'remote';
type Branch = { name: string; file: string; tip: number; fate: Fate; held: boolean };
type Node = { parents: number[]; on: Branch; text: string; committed: number; authored: number };
type World = {
  p: ChaosParameters;
  next: () => number;
  nodes: Node[];
  branches: Branch[];
  live: number;
};
type Event = (w: World, n: number) => void;

/** Where the commits of a deleted branch are written: a ref that is itself deleted at the end. */
const SCRATCH = 'refs/fixture/scratch';
/** Commits written after HEAD's branch makes its last, so that its tip sits near the top. */
const HEAD_ROOM = 120;
const KINDS = ['feature', 'fix', 'topic', 'team', 'spike', 'chore', 'release'];
const WORDS = ['graph', 'lanes', 'merge', 'tags', 'stash', 'diff', 'refs', 'paging', 'theme'];

/** Mulberry32: integer arithmetic only, so every machine draws the same numbers. */
function generator(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
}

function must<T>(value: T | undefined): T {
  if (value === undefined) {
    throw new Error('chaos: nothing there');
  }
  return value;
}

const below = (w: World, n: number): number => w.next() % n;
const pick = <T>(w: World, list: T[]): T => must(list[below(w, list.length)]);
const nodeAt = (w: World, index: number): Node => must(w.nodes[index]);
const trunk = (w: World): Branch => must(w.branches[0]);
const active = (w: World): Branch[] => w.branches.filter((b) => b.fate === 'alive' && !b.held);
const others = (w: World): Branch[] => active(w).filter((b) => b !== trunk(w));
const named = (w: World, name: string): Branch => must(w.branches.find((b) => b.name === name));

function open(w: World, name: string, tip: number, held = false): Branch {
  const branch: Branch = {
    name,
    file: `b${String(w.branches.length)}.txt`,
    tip,
    fate: 'alive',
    held,
  };
  w.branches.push(branch);
  return branch;
}

/** A commit on `b`: its time follows its index, now and then running back before its parent's. */
function make(w: World, b: Branch, parents: number[], text: string, at = 0): number {
  const index = w.nodes.length;
  const first = parents[0];
  const committed =
    first !== undefined && below(w, 12) === 0
      ? nodeAt(w, first).committed - (1 + below(w, 30)) * w.p.step
      : w.p.seconds + index * w.p.step;
  const authored = at === 0 ? committed - below(w, 4 * 604_800) : at;
  w.nodes.push({ parents, on: b, text, committed, authored });
  w.live += 1;
  b.tip = index;
  return index;
}

function chain(w: World, b: Branch, count: number): void {
  for (let n = 0; n < count; n += 1) {
    make(w, b, b.tip < 0 ? [] : [b.tip], `${b.name}: change ${String(w.nodes.length)}`);
  }
}

const plain: Event = (w) => {
  chain(w, pick(w, active(w)), 1);
};

const grow: Event = (w) => {
  const name = `${pick(w, KINDS)}/${pick(w, WORDS)}-${String(w.branches.length)}`;
  chain(w, active(w).length < 62 ? open(w, name, pick(w, active(w)).tip) : pick(w, active(w)), 1);
};

/** Both directions: `n` is 1 when the base merges a branch, 0 when a branch merges its base. */
const merge: Event = (w, n) => {
  const branch = pick(w, others(w));
  const base = below(w, 10) < 6 ? trunk(w) : pick(w, active(w));
  const [into, from] = n === 1 ? [base, branch] : [branch, base];
  if (base === branch || base.tip === branch.tip) {
    chain(w, branch, 1);
  } else {
    make(w, into, [into.tip, from.tip], `Merge ${from.name} into ${into.name}`);
    branch.fate = n === 1 && below(w, 100) < 15 ? 'deleted' : branch.fate;
  }
};

/** The trunk merges up to `n` branches with different tips in one commit. */
const octo: Event = (w, n) => {
  const list = [...new Map(others(w).map((b) => [b.tip, b])).values()];
  const joined = [...list, ...list].slice(below(w, list.length)).slice(0, n);
  make(
    w,
    trunk(w),
    [...new Set([trunk(w).tip, ...joined.map((b) => b.tip)])],
    `Merge ${String(n)}`,
  );
  for (const b of joined) b.fate = below(w, 100) < 15 ? 'deleted' : 'alive';
};

/** Two merges that each take the other's tip: their parent pairs are the same. */
const cross: Event = (w) => {
  const [a, b] = [pick(w, others(w)), pick(w, others(w))];
  const [x, y] = [a.tip, b.tip];
  if (x === y) {
    chain(w, a, 1);
  } else {
    make(w, a, [x, y], `Merge ${b.name} into ${a.name}`);
    make(w, b, [y, x], `Merge ${a.name} into ${b.name}`);
  }
};

/** A branch's work as one commit on the trunk; `n` is 1 to delete the branch, 0 to leave it. */
const squash: Event = (w, n) => {
  const branch = pick(w, others(w));
  make(w, trunk(w), [trunk(w).tip], `Squash ${branch.name}`);
  if (n === 1) {
    branch.fate = 'deleted';
    w.live = reached(w).count;
  }
};

/** A branch's last commits copied onto the trunk's tip, as another branch: same messages, same author dates. */
const rebase: Event = (w) => {
  const branch = pick(w, others(w));
  const copied: Node[] = [];
  for (let at = branch.tip; copied.length < 5;) {
    const node = nodeAt(w, at);
    if (node.on !== branch || node.parents.length !== 1) break;
    copied.unshift(node);
    at = must(node.parents[0]);
  }
  const onto = open(w, `rebase/${String(w.branches.length)}`, trunk(w).tip);
  for (const node of copied) make(w, onto, [onto.tip], node.text, node.authored);
  chain(w, onto, copied.length < 2 ? 1 : 0);
};

/** `n` commits applied to a second branch as they are on the first: one message, one author date. */
const cherry: Event = (w, n) => {
  for (let time = 0; time < n; time += 1) {
    const [from, to] = [pick(w, others(w)), pick(w, others(w))];
    const node = nodeAt(w, from.tip);
    if (from !== to && node.parents.length === 1) make(w, to, [to.tip], node.text, node.authored);
  }
};

const root: Event = (w, n) => {
  chain(w, open(w, `history-${String(n)}`, -1, true), 4);
};

const adopt: Event = (w, n) => {
  const branch = named(w, `history-${String(n)}`);
  make(w, trunk(w), [trunk(w).tip, branch.tip], `Join the history of ${branch.name}`);
  Object.assign(branch, { fate: 'deleted', held: false });
};

const remote: Event = (w) => {
  const branch = open(w, 'remote-only', trunk(w).tip, true);
  chain(w, branch, 3);
  branch.fate = 'remote';
};

const head: Event = (w) => {
  chain(w, open(w, 'wip/current', trunk(w).tip, true), 2);
};

/** The commits any branch tip reaches, which is every commit the repository keeps. */
function reached(w: World): { seen: Uint8Array; count: number } {
  const seen = new Uint8Array(w.nodes.length);
  const stack = w.branches.filter((b) => b.fate !== 'deleted').map((b) => b.tip);
  let count = 0;
  for (let at = stack.pop(); at !== undefined; at = stack.pop()) {
    if (at >= 0 && seen[at] !== 1) {
      seen[at] = 1;
      count += 1;
      stack.push(...nodeAt(w, at).parents);
    }
  }
  return { seen, count };
}

const EVENTS = [root, remote, merge, cross, squash, adopt, rebase, cherry, octo, head, plain, grow];

/** Three numbers an entry: when, in thousandths of the commits; which event; its argument. The last never comes. */
const SCHEDULE = [
  ...[40, 0, 1, 80, 0, 2, 120, 1, 0, 150, 2, 1, 160, 2, 0, 200, 3, 0, 250, 4, 1, 280, 5, 1],
  ...[320, 6, 0, 350, 7, 3, 400, 8, 8, 450, 4, 0, 500, 5, 2, 550, 8, 4, 580, 3, 0, 600, 9, 0],
  ...[620, 6, 0, 650, 0, 3, 700, 7, 2, 750, 8, 5, 800, 4, 0, 1000, 10, 0],
];

/** Three numbers an entry: a weight, an event, its argument; between the scheduled ones. */
const RANDOM = [60, 10, 0, 10, 11, 0, 5, 2, 0, 6, 2, 1, 1, 3, 0, 1, 6, 0, 2, 7, 1, 1, 8, 3];

/** The entry `at` of a table: its first number, its event and its argument. */
function entry(table: number[], at: number): [number, Event, number] {
  return [must(table[3 * at]), must(EVENTS[must(table[3 * at + 1])]), must(table[3 * at + 2])];
}

/** A random entry, by weight. */
function draw(w: World): [number, Event, number] {
  let roll = below(
    w,
    RANDOM.reduce((sum, value, at) => (at % 3 === 0 ? sum + value : sum), 0),
  );
  for (let at = 0; ; at += 1) {
    roll -= must(RANDOM[3 * at]);
    if (roll < 0) return entry(RANDOM, at);
  }
}

function simulate(w: World): void {
  const budget = w.p.commits - 2;
  let settled = false;
  chain(w, open(w, 'main', -1), 1);
  for (let due = 0; w.live < budget;) {
    const [when, event, arg] = entry(SCHEDULE, due);
    const [, drawn, drawnArg] = budget - w.live < 12 ? entry(RANDOM, 0) : draw(w);
    const current = w.branches.find((b) => b.name === 'wip/current');
    if (current !== undefined && !settled && budget - w.live <= HEAD_ROOM) {
      chain(w, current, 1);
      settled = true;
    } else if (others(w).length < 8) {
      grow(w, 0);
    } else if (w.live * 1000 >= when * budget) {
      event(w, arg);
      due += 1;
    } else {
      drawn(w, drawnArg);
    }
  }
}

const data = (text: string): string[] => [`data ${String(text.length + 1)}`, text];

/** First-parent steps back from a commit. */
function behind(w: World, at: number, steps: number): number {
  return steps === 0 ? at : behind(w, nodeAt(w, at).parents[0] ?? at, steps - 1);
}

function commitLines(w: World, index: number): string[] {
  const { identity: who, zone } = w.p;
  const node = nodeAt(w, index);
  const [from, ...merged] = node.parents;
  const ref = {
    alive: `refs/heads/${node.on.name}`,
    remote: `refs/remotes/origin/${node.on.name}`,
  };
  return [
    `commit ${node.on.fate === 'deleted' ? SCRATCH : ref[node.on.fate]}`,
    `mark :${String(index + 1)}`,
    `author ${who.authorName} <${who.authorEmail}> ${String(node.authored)} ${zone}`,
    `committer ${who.committerName} <${who.committerEmail}> ${String(node.committed)} ${zone}`,
    ...data(node.text),
    `from ${from === undefined ? '0'.repeat(40) : `:${String(from + 1)}`}`,
    ...merged.map((parent) => `merge :${String(parent + 1)}`),
    `M 644 inline ${node.on.file}`,
    ...data(`change ${String(index)}`),
    '',
  ];
}

/** Lightweight tags and remote-tracking branches: refs that are no commit's own. */
function refLines(w: World): string[] {
  const refs = new Map<string, number>();
  for (let n = 1; n <= 12; n += 1) refs.set(`tags/v0.${String(n)}`, pick(w, active(w)).tip);
  for (const branch of w.branches.filter((b) => b.fate === 'alive')) {
    const main = branch === trunk(w);
    if (main || below(w, 3) === 0) {
      refs.set(`remotes/origin/${branch.name}`, behind(w, branch.tip, main ? 3 : below(w, 3)));
    }
  }
  return [...refs].flatMap(([ref, at]) => [`reset refs/${ref}`, `from :${String(at + 1)}`, '']);
}

/**
 * The repository as the steps that build it. `commits` is the number of rows a
 * page of it holds: every commit of the history, and the two stashes.
 */
export function chaosHistory(p: ChaosParameters): ChaosStep[] {
  if (p.commits < 600) {
    throw new RangeError('chaos needs at least 600 commits for every case it holds to fit');
  }
  const w: World = { p, next: generator(p.seed), nodes: [], branches: [], live: 0 };
  simulate(w);
  const { seen } = reached(w);
  const stream = w.nodes.flatMap((_, index) => (seen[index] === 1 ? commitLines(w, index) : []));
  const wip = (branch: string, message: string): string[][] => [
    ['symbolic-ref', 'HEAD', `refs/heads/${branch}`],
    ['reset', '--quiet', '--hard'],
    ['restore', '--source=main~3', '--worktree', '--', 'b0.txt'],
    ['stash', 'push', '--quiet', '--message', message],
  ];
  const commands = [
    ...wip('main', 'work on the trunk'),
    ...wip('wip/current', 'work in progress'),
    ['restore', '--source=main~3', '--worktree', '--', 'b0.txt'],
    ['restore', '--source=history-3', '--worktree', '--', named(w, 'history-3').file],
    ['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main'],
    ['update-ref', '-d', SCRATCH],
    ...Array.from('123456', (n) => [
      'tag',
      '-a',
      '-m',
      `Release ${n}`,
      `release-${n}`,
      `main~${n}0`,
    ]),
  ];
  return [
    { args: ['fast-import', '--done', '--quiet'], input: [...stream, ...refLines(w), 'done'] },
    ...commands.map((args) => ({ args })),
  ];
}

type Workspace = { identity: Person; clock: { seconds: number; step: number; zone: string } };

/** The shape `chaos`, with the seed `specification.json` holds for it, as `generate.ts` runs it. */
export function chaosShape<W extends Workspace>(
  scripted: (steps: ChaosStep[]) => (workspace: W, count: number) => void,
  readSpecification: () => object,
): (workspace: W, count: number) => void {
  return (workspace, commits) => {
    const seeds = (readSpecification() as { seeds: Record<string, number> }).seeds;
    const { identity, clock } = workspace;
    scripted(chaosHistory({ seed: must(seeds['chaos']), commits, identity, ...clock }))(
      workspace,
      commits,
    );
  };
}
