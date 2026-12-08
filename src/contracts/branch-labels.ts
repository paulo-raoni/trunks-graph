import { RefKind } from './refs';

/**
 * Which remote-tracking branches a row shows inside their local branch's label
 * instead of as labels of their own (E01-M02-S03).
 *
 * **Why this ring.** Whether `origin/side` is the remote half of the label `side`
 * or a label of its own is a decision that can be wrong, and
 * `docs/ADR-0002-architecture-and-performance.md` decision 1 keeps every decision
 * out of `src/ui/`. The row model hands the labels it found on one row to
 * {@link combineLabels}; this module imports only its siblings, holds no DOM and
 * keeps nothing between calls.
 *
 * **A name that holds a slash is ambiguous.** References are stored without the
 * boundary of their remote, so `a/b/c` is remote `a` with branch `b/c`, or remote
 * `a/b` with branch `c`. The rule below is this project's choice and not an observation; git
 * itself leaves the name ambiguous:
 *
 * - the *known remotes* are the names of the page's remote symbolic HEADs less
 *   their `/HEAD`; a remote-tracking label whose name begins with a known remote
 *   and a `/` belongs to the **longest** such remote, and joins the local label
 *   of the rest of its name when that local is on the row, and otherwise stays its
 *   own label;
 * - when no known remote prefixes it, it joins, among the row's local labels it
 *   could be the tracking branch of ({@link trackingRemote} is not `null`), the
 *   one with the **longest** name;
 * - a remote-tracking label joins at most one local label.
 */

/** What a label holds before it is combined: its kind, the name it reads, and whether HEAD is on it. */
export interface BranchLabel {
  readonly kind: RefKind;
  readonly name: string;
  readonly checkedOut: boolean;
}

/** A label with the remotes whose same-named branch sits on its commit, in the order they were given. */
export interface CombinedLabel extends BranchLabel {
  readonly remotes: readonly string[];
}

/**
 * The remote's part of `remoteName` when it is `<remote>/<localName>` with a
 * non-empty `<remote>`, and `null` otherwise: `trackingRemote('side',
 * 'origin/side')` is `'origin'`, and `'origin/xside'` and `'side'` beside `'side'`
 * answer `null`.
 */
export function trackingRemote(localName: string, remoteName: string): string | null {
  const suffix = `/${localName}`;
  return remoteName.length > suffix.length && remoteName.endsWith(suffix)
    ? remoteName.slice(0, -suffix.length)
    : null;
}

/** The longer name first. */
function longerFirst(a: string, b: string): number {
  return b.length - a.length;
}

/** A label being combined: its remotes are still being collected. */
interface Pending extends BranchLabel {
  readonly remotes: string[];
}

/**
 * The local label that remote-tracking `name` joins and the remote's part of it,
 * or `null` when it joins none.
 */
function joinOf(
  name: string,
  locals: readonly Pending[],
  knownRemotes: readonly string[],
): { readonly local: Pending; readonly remote: string } | null {
  const [known] = knownRemotes.filter((remote) => name.startsWith(`${remote}/`)).sort(longerFirst);
  if (known !== undefined) {
    const rest = name.slice(known.length + 1);
    const local = locals.find((candidate) => candidate.name === rest);
    return local === undefined ? null : { local, remote: known };
  }
  const candidates = locals.flatMap((local) => {
    const remote = trackingRemote(local.name, name);
    return remote === null ? [] : [{ local, remote }];
  });
  const [longest] = candidates.sort((a, b) => longerFirst(a.local.name, b.local.name));
  return longest ?? null;
}

/**
 * `labels`, a row's labels in kind order, with every remote-tracking label that
 * joins a local label of the row removed from its own place and its remote's part
 * added, in order, to that local label's `remotes`. Every other label keeps its
 * place, with `remotes` empty. `knownRemotes` are the names of the page's
 * remotes.
 */
export function combineLabels(
  labels: readonly BranchLabel[],
  knownRemotes: readonly string[],
): readonly CombinedLabel[] {
  const pending: Pending[] = labels.map((label) => ({ ...label, remotes: [] }));
  const locals = pending.filter((label) => label.kind === RefKind.LocalHead);
  return pending.filter((label) => {
    if (label.kind !== RefKind.RemoteBranch) {
      return true;
    }
    const join = joinOf(label.name, locals, knownRemotes);
    join?.local.remotes.push(join.remote);
    return join === null;
  });
}
