import {
  commitWalk,
  FailureKind,
  HASH_BYTE_LENGTH,
  shownReferences,
  UNKNOWN_INDEX,
} from '../contracts/index';
import type { CommitColumns, Result } from '../contracts/index';
import {
  addStashReferences,
  buildRefs,
  buildWorkingTree,
  createCommitLogParser,
  createListedParser,
  createParentMarks,
  createReferenceList,
  createReferenceParser,
  createStashListParser,
  createStatusParser,
  finishCommitLog,
  finishListed,
  finishReferences,
  finishStashList,
  finishStatus,
  interleaveStashes,
  listedBytes,
  markDetachedFrom,
  markParents,
  pushCommitLog,
  pushListed,
  pushReferences,
  pushStashList,
  pushStatus,
  resolveCommitRows,
  stashBaseNames,
  stashPlacement,
} from '../core/parse/index';
import type {
  CommitSink,
  ParentMarks,
  ReferenceList,
  StashList,
  StatusFacts,
} from '../core/parse/index';
import { shownWorkingTree } from '../core/page/index';
import { appendCommit, buildCommitColumns, createCommitStoreBuilder } from '../core/store/index';
import type { CommitStoreBuilder } from '../core/store/index';
import type { PageRequest, RepositoryPage } from '../ports/index';

import {
  commitLogArgs,
  listedArgs,
  referenceArgs,
  repositoryProbeArgs,
  revisionInput,
  selectsAnyRevision,
  stashArgs,
  statusArgs,
} from './git-commands';
import { runGit } from './git-process';

/**
 * One page of a repository: four git invocations (five under a selection that follows
 * only first parents) and a fifth, the probe, only when one of them fails; four parsers
 * (five), one store.
 *
 * This module holds no rule about what the output means
 * (`docs/ADR-0002-architecture-and-performance.md` decision 1). It obtains
 * bytes, hands them to `src/core/parse/`, and joins the four results at the one
 * point where they meet: a reference names an object, and the row that object
 * landed in is only known once the commits have been read.
 *
 * **The stash list is read first**, before the log, since E04-M01-S14: the log
 * needs it twice, for the commits the stashes were made on, which it is given as
 * further tips on every branch, and for the stash rows, which are put into its
 * stream (`interleaveStashes` of `src/core/parse/stash-list.ts`). The stashes'
 * references join the reference listing after it, as they did when the listing
 * read them itself, so the references keep their order. The invocations are the
 * same ones.
 *
 * **Under a selection that follows only first parents there is one more, read
 * before the log** (E01-M02-S05): `git rev-list --first-parent` with the log's
 * revisions lists the commits the log will list, and each parent entry of the page
 * is marked drawn or not by it (`src/core/parse/listed-parents.ts`), because
 * `git log --first-parent` names both parents of a merge and never lists the
 * second's history. The marks ride with the page as `listedParents`.
 *
 * It does not lay out lanes and it does not build a `GraphPage`. Layout is S04's
 * and assembly is S06's.
 */

/** The commits `git stash` makes beside a stash: the index commit and the untracked-files commit. */
const INTERNAL_COMMITS_PER_STASH = 2;

/** The commits of a page, and whether the repository has more of them. */
interface PagedCommits {
  readonly columns: CommitColumns;
  readonly hasMore: boolean;
  /** One byte per parent entry of `columns`, under a first-parent selection only. */
  readonly listedParents?: Uint8Array;
}

/** What a page is filled with: the store being built, the marks of a first-parent view, and the rows counted. */
interface PageFill {
  readonly builder: CommitStoreBuilder;
  readonly marks: ParentMarks | undefined;
  seen: number;
}

/**
 * The sink the page's rows go to: every row is counted, and the first `pageSize`
 * are appended to the store and marked in the same step, so the bytes of a
 * first-parent view stay aligned with the stored parent entries.
 */
function fillSink(fill: PageFill, pageSize: number): CommitSink {
  return (commit) => {
    fill.seen += 1;
    if (fill.seen <= pageSize) {
      appendCommit(fill.builder, commit);
      if (fill.marks !== undefined) {
        markParents(fill.marks, commit);
      }
    }
  };
}

/** The commits `fill` holds, with more when a row past `pageSize` was counted. */
function pagedCommits(fill: PageFill, pageSize: number): PagedCommits {
  return {
    columns: buildCommitColumns(fill.builder),
    hasMore: fill.seen > pageSize,
    ...(fill.marks === undefined ? {} : { listedParents: listedBytes(fill.marks) }),
  };
}

/**
 * The marks of a first-parent view: the commits `git rev-list --first-parent`
 * lists for the revisions the log of `request` is given, read before the log, or
 * `undefined` when the selection follows every parent. A failure is the page's.
 */
async function readParentMarks(
  executable: string,
  request: PageRequest,
  tips: readonly string[],
): Promise<Result<ParentMarks | undefined>> {
  const { selection } = request;
  if (selection === undefined || !commitWalk(selection).onlyFollowFirstParent) {
    return { ok: true, value: undefined };
  }
  const parser = createListedParser();
  const outcome = await runGit({
    executable,
    args: listedArgs(request.repositoryPath, selection, tips, true),
    input: revisionInput(selection, tips),
    onOutput: (chunk) => {
      pushListed(parser, chunk);
    },
  });
  if (!outcome.ok) {
    return outcome;
  }
  return { ok: true, value: createParentMarks(finishListed(parser)) };
}

/**
 * Read the commits, feeding each one to the store as its record completes.
 *
 * One more commit than the page is asked for, and the extra row is counted and
 * dropped rather than stored: it is how "are there more" is answered without a
 * second walk of the history, and it is the only reason this function counts at
 * all.
 *
 * A selection that names no branch to read runs no log at all and reads an empty
 * page, because a log given no revision walks HEAD (`selectsAnyRevision` in
 * `./git-commands.ts`).
 *
 * **The log is asked for two more commits per stash**, the index commit and the
 * untracked-files commit each stash may have, which a branch made on a stash's own
 * commit makes the log walk and `interleaveStashes` drops. Without them such a
 * page would be short of rows and would answer "no more" while there are more
 * (E07-M01-S01, carried finding C-26). They only widen what is read: the rows
 * counted are the ones left after the drops.
 *
 * The rows counted are the log's commits with the stash rows put in among them
 * (`interleaveStashes`), so a page of a repository with stashes holds as many
 * rows as one without: the stash rows take the places of commits, which the next
 * page reads. Each row appended to the store is marked in the same step, so the
 * bytes of a first-parent view stay aligned with the stored parent entries.
 */
async function readCommits(
  executable: string,
  request: PageRequest,
  stashes: StashList,
): Promise<Result<PagedCommits>> {
  const builder = createCommitStoreBuilder(request.pageSize);
  if (!selectsAnyRevision(request.selection)) {
    return { ok: true, value: { columns: buildCommitColumns(builder), hasMore: false } };
  }
  const everyBranch = (request.selection?.branches ?? null) === null;
  const tips = everyBranch ? stashBaseNames(stashes) : [];
  const marks = await readParentMarks(executable, request, tips);
  if (!marks.ok) {
    return marks;
  }
  const fill: PageFill = { builder, marks: marks.value, seen: 0 };
  const placement = stashPlacement(everyBranch, commitWalk(request.selection).commitOrder);
  const parser = createCommitLogParser(
    interleaveStashes(stashes, placement, fillSink(fill, request.pageSize)),
  );
  const outcome = await runGit({
    executable,
    args: commitLogArgs(
      request.repositoryPath,
      request.pageSize + 1 + stashes.entries.length * INTERNAL_COMMITS_PER_STASH,
      request.selection,
      tips,
      true,
    ),
    input: revisionInput(request.selection ?? { branches: null, showRemoteBranches: true }, tips),
    onOutput: (chunk) => {
      pushCommitLog(parser, chunk);
    },
  });
  if (!outcome.ok) {
    return outcome;
  }
  finishCommitLog(parser);
  return { ok: true, value: pagedCommits(fill, request.pageSize) };
}

/** Read the stash entries, each into the commit of a stash row. */
async function readStashes(
  executable: string,
  repositoryPath: string,
  useMailmap: boolean,
): Promise<Result<StashList>> {
  const parser = createStashListParser();
  const outcome = await runGit({
    executable,
    args: stashArgs(repositoryPath, useMailmap),
    onOutput: (chunk) => {
      pushStashList(parser, chunk);
    },
  });
  if (!outcome.ok) {
    return outcome;
  }
  return { ok: true, value: finishStashList(parser) };
}

/**
 * Read the stash entries while the request shows stashes, and none otherwise: a
 * page with stashes hidden has no stash row, no stash reference and no stash base
 * to walk, and the stash list is not asked for.
 */
async function readShownStashes(
  executable: string,
  request: PageRequest,
): Promise<Result<StashList>> {
  const shown = request.selection === undefined || shownReferences(request.selection).showStashes;
  return shown
    ? readStashes(executable, request.repositoryPath, commitWalk(request.selection).useMailmap)
    : { ok: true, value: finishStashList(createStashListParser()) };
}

/** Read the references, and put the stash entries after them in one list. */
async function readReferences(
  executable: string,
  request: PageRequest,
  stashList: StashList,
): Promise<Result<ReferenceList>> {
  const { repositoryPath } = request;
  const list = createReferenceList();
  const references = createReferenceParser(list);
  const named = await runGit({
    executable,
    args: referenceArgs(
      repositoryPath,
      request.selection?.showRemoteBranches,
      request.selection === undefined || shownReferences(request.selection).showTags,
    ),
    onOutput: (chunk) => {
      pushReferences(references, chunk);
    },
  });
  if (!named.ok) {
    return named;
  }
  finishReferences(references);
  addStashReferences(list, stashList);
  return { ok: true, value: list };
}

/** Read the working tree. */
async function readStatus(
  executable: string,
  repositoryPath: string,
): Promise<Result<StatusFacts>> {
  const parser = createStatusParser();
  const outcome = await runGit({
    executable,
    args: statusArgs(repositoryPath),
    onOutput: (chunk) => {
      pushStatus(parser, chunk);
    },
  });
  if (!outcome.ok) {
    return outcome;
  }
  finishStatus(parser);
  return { ok: true, value: parser.facts };
}

/**
 * Every object name whose row is wanted: the references, then HEAD's own commit.
 *
 * HEAD rides along at the end so that one pass over the page answers it too,
 * rather than a second pass answering one question.
 */
function targetsWithHead(list: ReferenceList, facts: StatusFacts): Uint8Array {
  const used = list.count * HASH_BYTE_LENGTH;
  const targets = new Uint8Array(used + (facts.hasHead ? HASH_BYTE_LENGTH : 0));
  targets.set(list.targets.subarray(0, used));
  if (facts.hasHead) {
    targets.set(facts.headHash, used);
  }
  return targets;
}

/** Join the four readings into the page the port promises, under the selection it was read for. */
function assemble(
  request: PageRequest,
  commits: PagedCommits,
  list: ReferenceList,
  facts: StatusFacts,
): RepositoryPage {
  const targets = targetsWithHead(list, facts);
  const rows = resolveCommitRows(
    targets,
    targets.length / HASH_BYTE_LENGTH,
    commits.columns.hashes,
    commits.columns.count,
  ).rows;
  const headRow = facts.hasHead ? (rows[list.count] ?? UNKNOWN_INDEX) : UNKNOWN_INDEX;
  markDetachedFrom(list, rows, facts.isDetached ? headRow : UNKNOWN_INDEX);
  return {
    commits: commits.columns,
    refs: buildRefs(list, rows),
    workingTree: shownWorkingTree(buildWorkingTree(facts, headRow), request.selection),
    hasMore: commits.hasMore,
    ...(commits.listedParents === undefined ? {} : { listedParents: commits.listedParents }),
  };
}

/** The reads of a page, each failing as git fails it. */
async function readPageParts(
  executable: string,
  request: PageRequest,
): Promise<Result<RepositoryPage>> {
  const stashes = await readShownStashes(executable, request);
  if (!stashes.ok) {
    return stashes;
  }
  const commits = await readCommits(executable, request, stashes.value);
  if (!commits.ok) {
    return commits;
  }
  const references = await readReferences(executable, request, stashes.value);
  if (!references.ok) {
    return references;
  }
  const status = await readStatus(executable, request.repositoryPath);
  if (!status.ok) {
    return status;
  }
  return { ok: true, value: assemble(request, commits.value, references.value, status.value) };
}

/**
 * One page of the repository at `request.repositoryPath`.
 *
 * The page's reads run first. **The probe runs only when one of them fails**, and
 * is the only place `FailureKind.NotARepository` comes from: every read would fail
 * on a path that is not a repository, but only the probe is asked a question whose
 * whole answer is whether it is one. When the probe fails too, its failure is the
 * answer; when it succeeds, the read's own failure is. A cancelled read runs
 * nothing more. An open of a repository starts no process for it, which pays for
 * the read of the settings that stands before the page (`./git-trust.ts`).
 */
export async function readGitPage(
  executable: string,
  request: PageRequest,
): Promise<Result<RepositoryPage>> {
  const page = await readPageParts(executable, request);
  if (page.ok || page.kind === FailureKind.Cancelled) {
    return page;
  }
  const probe = await runGit({ executable, args: repositoryProbeArgs(request.repositoryPath) });
  if (probe.ok) {
    return page;
  }
  return probe.kind === FailureKind.GitMissing
    ? probe
    : { ...probe, kind: FailureKind.NotARepository };
}
