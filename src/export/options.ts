import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { isCommitUrl } from '../contracts/snapshot';

/**
 * The command line of the exporter, checked whole before git is started
 * (`docs/INTEGRATION-WEB.md` §3).
 */

/** How many commits are read when `--max-commits` is not given. */
const DEFAULT_COMMITS = 1000;

/** The most `--max-commits` may ask for: the reader allocates for the count before it reads. */
const MOST_COMMITS = 100_000;

const OPTIONS = {
  out: { type: 'string' },
  'max-commits': { type: 'string' },
  branches: { type: 'string' },
  name: { type: 'string' },
  'commit-url': { type: 'string' },
  pretty: { type: 'boolean' },
} as const;

export interface ExportOptions {
  /** The folder of the clone, absolute. */
  readonly clone: string;
  /** The file to write, absolute. */
  readonly out: string;
  readonly maxCommits: number;
  /** The names given to `--branches`, or `null` for every branch. */
  readonly branches: readonly string[] | null;
  /** The display name, or `null` for the name of the clone's top folder. */
  readonly name: string | null;
  readonly commitUrl: string | null;
  readonly pretty: boolean;
}

function commitsOf(text: string | undefined): number {
  if (text === undefined) {
    return DEFAULT_COMMITS;
  }
  const count = /^[0-9]+$/.test(text) ? Number(text) : 0;
  if (count < 1 || count > MOST_COMMITS) {
    throw new Error(
      `--max-commits takes a whole number from 1 to ${String(MOST_COMMITS)}, not "${text}".`,
    );
  }
  return count;
}

function branchesOf(text: string | undefined): string[] | null {
  if (text === undefined) {
    return null;
  }
  const names = text.split(',');
  if (names.includes('')) {
    throw new Error(`--branches holds an empty name, "", which is no branch: "${text}".`);
  }
  return names;
}

function commitUrlOf(url: string | undefined): string | null {
  if (url !== undefined && !isCommitUrl(url)) {
    throw new Error(
      `--commit-url must start with http:// or https:// and contain {hash}, not "${url}".`,
    );
  }
  return url ?? null;
}

/** Refuse an option given an empty value, which `parseArgs` takes for a value. */
function assertValued(values: Readonly<Record<string, string | boolean | undefined>>): void {
  for (const [option, value] of Object.entries(values)) {
    if (value === '' && option !== 'branches') {
      throw new Error(`--${option} needs a value.`);
    }
  }
}

/**
 * The options of `args`, every relative path taken from `folder`.
 *
 * @throws Error saying what is wrong with the command line
 */
export function optionsOf(args: readonly string[], folder: string): ExportOptions {
  const { values, positionals } = parseArgs({
    args: [...args],
    options: OPTIONS,
    allowPositionals: true,
  });
  assertValued(values);
  const [clone, ...rest] = positionals;
  if (clone === undefined || clone === '' || rest.length > 0) {
    throw new Error(`Give the path to one clone, not ${String(positionals.length)} paths.`);
  }
  if (values.out === undefined) {
    throw new Error('Give the file to write with --out <file.json>.');
  }
  return {
    clone: resolve(folder, clone),
    out: resolve(folder, values.out),
    maxCommits: commitsOf(values['max-commits']),
    branches: branchesOf(values.branches),
    name: values.name ?? null,
    commitUrl: commitUrlOf(values['commit-url']),
    pretty: values.pretty ?? false,
  };
}
