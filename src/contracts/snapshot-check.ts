import { RowFlag } from './layout';
import { RefFlag } from './refs';
import { isCommitUrl, SNAPSHOT_REF_KINDS } from './snapshot';
import type { Snapshot } from './snapshot';

/**
 * Whether a value parsed from JSON has the shape of a version 1 snapshot. Every
 * check answers the path of the first wrong key under it, or `undefined`, and
 * none of them throws on any JSON value.
 */

/** A JSON object, its keys not yet judged. */
export type Fields = Readonly<Record<string, unknown>>;

type Check = (value: unknown, path: string) => string | undefined;

export function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function holds(test: (value: unknown) => boolean): Check {
  return (value, path) => (test(value) ? undefined : path);
}

function integer(min: number, max: number): Check {
  return holds(
    (value) => Number.isSafeInteger(value) && Number(value) >= min && Number(value) <= max,
  );
}

function safeInteger(): Check {
  return holds((value) => Number.isSafeInteger(value));
}

function text(): Check {
  return holds((value) => typeof value === 'string');
}

function optional(check: Check): Check {
  return (value, path) => (value === undefined ? undefined : check(value, path));
}

function listOf(item: Check): Check {
  return (value, path) => {
    if (!Array.isArray(value)) {
      return path;
    }
    for (let at = 0; at < value.length; at += 1) {
      const wrong = item(value[at], `${path}[${String(at)}]`);
      if (wrong !== undefined) {
        return wrong;
      }
    }
    return undefined;
  };
}

/** An object with these keys. Keys it has besides them are ignored. */
function objectOf(
  keys: Readonly<Record<string, Check>>,
  path: string,
  value: unknown,
): string | undefined {
  if (!isFields(value)) {
    return path;
  }
  for (const [key, check] of Object.entries(keys)) {
    const wrong = check(value[key], path === '' ? key : `${path}.${key}`);
    if (wrong !== undefined) {
      return wrong;
    }
  }
  return undefined;
}

function object(keys: Readonly<Record<string, Check>>): Check {
  return (value, path) => objectOf(keys, path, value);
}

/** The lines of a row: a lane, a lane and a colour, as many times as there are lines. */
function lines(): Check {
  const lane = integer(0, 0xffff);
  const colour = integer(0, 254);
  return (value, path) => {
    if (!Array.isArray(value) || value.length % 3 !== 0) {
      return path;
    }
    const wrong = value.findIndex((entry, at) => (at % 3 === 2 ? colour : lane)(entry, path));
    return wrong === -1 ? undefined : `${path}[${String(wrong)}]`;
  };
}

function reference(commitCount: number): Check {
  const all = RefFlag.CheckedOut | RefFlag.AnnotatedTag | RefFlag.DetachedHead;
  const shape = object({
    n: text(),
    k: holds((value) => SNAPSHOT_REF_KINDS.some((kind) => kind === value)),
    c: integer(-1, commitCount - 1),
    f: optional(integer(0, all)),
  });
  return (value, path) => {
    const wrong = shape(value, path);
    if (wrong !== undefined) {
      return wrong;
    }
    const { c, k } = value as Fields;
    return c === -1 && k !== 'remote-head' ? `${path}.c` : undefined;
  };
}

function rowFlags(): Check {
  const all = RowFlag.Merge | RowFlag.Head | RowFlag.ClipAboveVertex | RowFlag.ClipBelowVertex;
  const inRange = integer(0, all);
  return (value, path) => inRange(value, path) ?? ((Number(value) & ~all) === 0 ? undefined : path);
}

function commit(commitCount: number, authorCount: number): Check {
  const zone = optional(integer(-0x8000, 0x7fff));
  return object({
    h: holds((value) => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value)),
    p: listOf(integer(-1, commitCount - 1)),
    a: integer(0, authorCount - 1),
    t: safeInteger(),
    d: optional(safeInteger()),
    z: zone,
    w: zone,
    s: text(),
    x: integer(0, 0xffff),
    k: integer(0, 254),
    f: optional(rowFlags()),
    e: lines(),
  });
}

function snapshotShape(commitCount: number, authorCount: number): Check {
  return object({
    generator: text(),
    repository: object({
      name: text(),
      commitUrl: optional(holds((value) => typeof value === 'string' && isCommitUrl(value))),
    }),
    window: object({
      count: integer(commitCount, commitCount),
      truncated: holds((value) => typeof value === 'boolean'),
    }),
    head: object({
      n: holds((value) => value === null || typeof value === 'string'),
      c: integer(-1, commitCount - 1),
    }),
    authors: listOf(text()),
    refs: listOf(reference(commitCount)),
    commits: listOf(commit(commitCount, authorCount)),
  });
}

/** The row whose flags disagree with its parents or with `head.c`. */
function wrongRowFlags(snapshot: Snapshot): string | undefined {
  const wrong = snapshot.commits.findIndex(({ p, f = 0 }, row) => {
    return (
      ((f & RowFlag.Merge) !== 0) !== p.length > 1 ||
      ((f & RowFlag.ClipBelowVertex) !== 0) !== (p.length === 0) ||
      ((f & RowFlag.Head) !== 0) !== (snapshot.head.c === row)
    );
  });
  return wrong === -1 ? undefined : `commits[${String(wrong)}].f`;
}

/** The path of a wrong key of `value`, whose version is already judged. */
export function wrongPathOf(value: Fields): string | undefined {
  const { authors, commits } = value;
  // Both lengths bound indices elsewhere, so both lists are judged first.
  if (!Array.isArray(authors)) {
    return 'authors';
  }
  if (!Array.isArray(commits)) {
    return 'commits';
  }
  return (
    snapshotShape(commits.length, authors.length)(value, '') ??
    wrongRowFlags(value as unknown as Snapshot)
  );
}
