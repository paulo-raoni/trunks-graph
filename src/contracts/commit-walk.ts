import type { BranchSelection, CommitOrder } from './ipc';

/**
 * How the log is walked (E01-M02-S05): the four choices of a
 * {@link BranchSelection} about ordering and following, each resolved.
 *
 * **Why this ring.** What each choice means for the read is a decision that can be
 * wrong, and `src/adapters/` and `src/ui/` are outside the mutation gate's scope,
 * so both ask here instead of reading the optional fields themselves. This ring
 * imports only its siblings and keeps nothing between calls.
 */
export interface CommitWalk {
  /** The order the log is read in. */
  readonly commitOrder: CommitOrder;
  /** Whether only the first parent of each merge is followed. */
  readonly onlyFollowFirstParent: boolean;
  /** Whether commits only a reflog names are read (on every branch only). */
  readonly includeCommitsMentionedByReflogs: boolean;
  /** Whether `.mailmap` is applied to names and addresses. */
  readonly useMailmap: boolean;
}

/** What a selection that names none of the four reads: commit date order, nothing more. */
export const DEFAULT_COMMIT_WALK: CommitWalk = {
  commitOrder: 'date',
  onlyFollowFirstParent: false,
  includeCommitsMentionedByReflogs: false,
  useMailmap: false,
};

/** The three orders, in the order the list shows them. */
export const COMMIT_ORDERS: readonly CommitOrder[] = ['date', 'author-date', 'topo'];

const OPTIONS: Readonly<Record<CommitOrder, string>> = {
  date: '--date-order',
  'author-date': '--author-date-order',
  topo: '--topo-order',
};

/**
 * The four choices of `selection`, each resolved: a field that is absent takes its
 * default, an order that is not one of {@link COMMIT_ORDERS} reads as `'date'`, and
 * a boolean is `true` only when it is exactly `true`, so every selection kept
 * before these fields existed keeps its meaning.
 */
export function commitWalk(selection: BranchSelection | undefined): CommitWalk {
  const order = selection?.commitOrder;
  return {
    commitOrder: order !== undefined && COMMIT_ORDERS.includes(order) ? order : 'date',
    onlyFollowFirstParent: selection?.onlyFollowFirstParent === true,
    includeCommitsMentionedByReflogs: selection?.includeCommitsMentionedByReflogs === true,
    useMailmap: selection?.useMailmap === true,
  };
}

/**
 * Only the fields of `walk` that differ from their default, so a selection with the
 * defaults holds none of them and the record kept for it is what it was before
 * these fields existed.
 */
export function walkFields(walk: CommitWalk): Partial<BranchSelection> {
  const fields: {
    -readonly [K in keyof CommitWalk]?: CommitWalk[K];
  } = {};
  if (walk.commitOrder !== DEFAULT_COMMIT_WALK.commitOrder) {
    fields.commitOrder = walk.commitOrder;
  }
  if (walk.onlyFollowFirstParent !== DEFAULT_COMMIT_WALK.onlyFollowFirstParent) {
    fields.onlyFollowFirstParent = walk.onlyFollowFirstParent;
  }
  if (
    walk.includeCommitsMentionedByReflogs !== DEFAULT_COMMIT_WALK.includeCommitsMentionedByReflogs
  ) {
    fields.includeCommitsMentionedByReflogs = walk.includeCommitsMentionedByReflogs;
  }
  if (walk.useMailmap !== DEFAULT_COMMIT_WALK.useMailmap) {
    fields.useMailmap = walk.useMailmap;
  }
  return fields;
}

/** The option of `git log` that reads in `order`. Each shows no parent before its children. */
export function orderOption(order: CommitOrder): string {
  return OPTIONS[order];
}
