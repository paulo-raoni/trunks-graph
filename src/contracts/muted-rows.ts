import { entryAt } from './column-read';
import type { CommitColumns } from './commits';
import type { GraphPage } from './graph-page';
import { UNKNOWN_INDEX } from './indices';
import { RowFlag } from './layout';

/**
 * Which rows are drawn with muted text (E01-M02-S06): a merge commit, and a commit
 * HEAD does not reach, each when its option is on, and never the uncommitted row or a
 * stash.
 *
 * **Why this ring.** Which rows are muted, and when the page may say a commit is not
 * HEAD's, are decisions that can be wrong, and
 * `docs/ADR-0002-architecture-and-performance.md` decision 1 keeps every decision out
 * of `src/ui/`. This module imports only its siblings, holds no DOM and keeps nothing
 * between calls.
 *
 * **Why the walk is not `reachingMarks`.** That function (`./vertex-tooltip`) marks the
 * commits that reach one commit, by one pass from it down to row 0. Muting needs the
 * opposite direction, the commits HEAD reaches, for every row at once, and asking
 * `reachingMarks` about each row would cost one pass per row. {@link headAncestorMarks}
 * is one pass from HEAD's row to the end of the page. The ordering both rest on, that
 * no commit is listed before any of its children, is argued in `reachingMarks`'s
 * comment and is not repeated here.
 */

/**
 * The loaded commits HEAD reaches, as a byte per commit: entry `i` of the answer, which
 * has `commits.count` entries, is 1 exactly when loaded commit `i` is `head` or is
 * reached from it through the parent entries of loaded commits, and 0 otherwise.
 *
 * **Why one pass is exact.** Every commit on a path from HEAD to a loaded commit lies
 * between them in the page, so one pass over the indices from `head` to `count - 1`,
 * increasing, which marks each parent entry of a marked commit, reaches every loaded
 * ancestor (the page is read without *Only Follow First Parent*, and HEAD's commit is
 * listed with its ancestors: an inference from the documented meaning of `git log`,
 * checked on one history by `test/e2e/uncommitted-and-muted-chaos.spec.ts`).
 *
 * **What is skipped, by construction, and without a comparison of indices.** The pass
 * writes `marks[Math.max(parent, child)]`. A parent entry at or above its child (a
 * parent listed before it) is never followed: the write lands on the child's own mark,
 * which is 1 already. A parent entry that is `UNKNOWN_INDEX` (`0xffffffff`) gives an
 * index past the end, and writing past the end of a `Uint8Array` is ignored. A test
 * written beside either would be one no input could fail. A later page patches earlier
 * commits' parent entries to its new rows (`src/core/store/pending-parents.ts`), so the
 * answer is made again over the whole page and never extended.
 *
 * @throws RangeError when `head` is not a commit of the page
 */
export function headAncestorMarks(commits: CommitColumns, head: number): Uint8Array {
  if (!Number.isInteger(head) || head < 0 || head >= commits.count) {
    throw new RangeError(`commit ${String(head)} is not one of a page of ${String(commits.count)}`);
  }
  const marks = new Uint8Array(commits.count);
  marks[head] = 1;
  for (let child = head; child < commits.count; child += 1) {
    const end = entryAt(commits.parentOffsets, child + 1);
    if (marks[child] === 1) {
      for (let at = entryAt(commits.parentOffsets, child); at < end; at += 1) {
        marks[Math.max(entryAt(commits.parentIndices, at), child)] = 1;
      }
    }
  }
  return marks;
}

/**
 * The marks of the commits HEAD reaches for muting the commits it does not, or `null`
 * when the page cannot prove them: the option is off, HEAD's commit is not on the page
 * (`UNKNOWN_INDEX`: a later page, or a branch selection that does not reach HEAD), or
 * the page was read following only first parents, where a path through a parent the
 * view does not list is invisible (the reason `inHeadOf` of `src/ui/vertex-tooltip.ts`
 * gives). A row is never muted on a guess.
 */
export function ancestorsOfHead(
  page: GraphPage,
  muteNotAncestorsOfHead: boolean,
  onlyFollowFirstParent: boolean,
): Uint8Array | null {
  const head = page.workingTree.headCommitIndex;
  if (!muteNotAncestorsOfHead || head === UNKNOWN_INDEX || onlyFollowFirstParent) {
    return null;
  }
  return headAncestorMarks(page.commits, head);
}

/**
 * Whether layout row `row` is drawn muted: never the uncommitted row or a stash, a
 * merge commit while `muteMergeCommits`, and a commit `ancestors` (from
 * {@link ancestorsOfHead}) does not mark. The commit's index is the layout row less one
 * when the page shows the uncommitted row.
 */
export function isMutedRow(
  page: GraphPage,
  row: number,
  muteMergeCommits: boolean,
  ancestors: Uint8Array | null,
): boolean {
  const commit = page.workingTree.hasChanges ? row - 1 : row;
  const flags = entryAt(page.layout.flags, row);
  if (commit < 0 || (flags & RowFlag.Stash) !== 0) {
    return false;
  }
  return (muteMergeCommits && (flags & RowFlag.Merge) !== 0) || ancestors?.[commit] === 0;
}
