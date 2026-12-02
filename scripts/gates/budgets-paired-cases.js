import { cpSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * The cases `budgets-paired.js` reads, and what runs one reading of each.
 *
 * Each case id is a job of the workflow's matrix, each holding both trees and the
 * whole series on one runner. `playwright` runs one file of the `budgets` project
 * filtered by title, `vitest` runs the timed benchmarks of
 * `gates:budgets:benchmarks` by file name, and `figures` is what the case must
 * print. Together they are every case of `gates:budgets`, which
 * `test/gates/budgets-paired-cases.test.ts` holds against the files on disk.
 */
export const CASES = {
  'start-empty': {
    playwright: { file: 'budgets-start.spec.ts', grep: 'cold start to a painted window' },
    figures: ['cold start to a painted window, empty repository, fastest of ten'],
  },
  'start-open': {
    playwright: { file: 'budgets-start.spec.ts', grep: 'cold start to a painted first page' },
    figures: ['cold start to a painted first page of 300, fastest of ten'],
  },
  'start-load': {
    playwright: { file: 'budgets-start.spec.ts', grep: 'ten thousand commits, one load' },
    figures: ['ten thousand commits read, laid out and painted, fastest of ten'],
  },
  'frames-scroll': {
    playwright: {
      file: 'budgets-frames.spec.ts',
      grep: 'main-thread work per frame while scrolling',
    },
    figures: [
      'mean main-thread work a frame',
      'worst main-thread frame of a run, its four slowest set aside',
      'longest main-thread frame, as timed, of the run where it is shortest',
    ],
  },
  'cancel-memory': {
    playwright: {
      file: 'budgets-cancel-memory.spec.ts',
      grep: 'ten opens cancelled after their read',
    },
    figures: [
      'ten cancelled: the utility process, MiB',
      'ten cancelled: every process, MiB',
      'ten completed: the utility process, MiB',
      'ten completed: every process, MiB',
    ],
  },
  memory: {
    playwright: { file: 'budgets-memory.spec.ts', grep: 'fifty thousand commits: memory' },
    figures: [
      'private memory, every process, 50000 commits',
      'private memory after five idle minutes over before',
      'processor time while idle',
      'timer and frame callbacks in the page while idle',
      'canvas redraws while idle',
      'callbacks in the main process while idle',
      'resident memory after closing',
    ],
  },
  'open-answering': {
    playwright: {
      file: 'open-repository.spec.ts',
      grep: 'the main process keeps answering while the whole of a large load runs',
    },
    figures: [
      'main-process round trips answered during a load',
      'worst main-process round trip during a load, ms',
    ],
  },
  benchmarks: {
    vitest: ['layout.timed.perf.test.ts', 'parse.timed.perf.test.ts', 'store.timed.perf.test.ts'],
    figures: [
      'microseconds to lay out one commit of a braided page',
      'microseconds to parse one commit of a streamed log into the store',
      'milliseconds to build ten thousand commits',
    ],
  },
};

/** The command of one reading of `id`, run with its tree as the working directory. */
export function commandOf(id, tree) {
  const entry = CASES[id];
  if (entry === undefined) {
    throw new Error(`no case ${id}; the cases are ${Object.keys(CASES).join(', ')}`);
  }
  if (entry.vitest !== undefined) {
    return [
      join(tree, 'node_modules', 'vitest', 'vitest.mjs'),
      'run',
      '--config',
      'vitest.perf.config.js',
      ...entry.vitest,
    ];
  }
  return [
    join(tree, 'node_modules', '@playwright', 'test', 'cli.js'),
    'test',
    '--project=budgets',
    entry.playwright.file,
    '--grep',
    entry.playwright.grep,
  ];
}

/** What `--copy-cases` copies from the head into the Base: the cases and what they import. */
export const COPIED = [
  'test/e2e',
  'test/fixtures',
  'perf',
  'playwright.config.js',
  'vitest.perf.config.js',
];

/** Generated folders that are never copied. */
const GENERATED = ['node_modules', 'repositories', 'test-results', 'playwright-report'];

function filesUnder(path) {
  if (!statSync(path).isDirectory()) return [path];
  return readdirSync(path).flatMap((name) =>
    GENERATED.includes(name) ? [] : filesUnder(join(path, name)),
  );
}

function differs(file, head, base) {
  try {
    return !readFileSync(join(base, relative(head, file))).equals(readFileSync(file));
  } catch {
    return true;
  }
}

/** Copy {@link COPIED} from `head` into `base`; returns one line per path for the log. */
export function copyCases(head, base) {
  return COPIED.map((path) => {
    const files = filesUnder(join(head, path));
    const differing = files.filter((file) => differs(file, head, base)).length;
    cpSync(join(head, path), join(base, path), {
      recursive: true,
      filter: (source) => !GENERATED.includes(source.split(/[\\/]/).pop() ?? ''),
    });
    return `copied ${path}: ${String(files.length)} files, ${String(differing)} differ from the Base's`;
  });
}
