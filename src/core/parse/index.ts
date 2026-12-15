/**
 * The parsers: git's bytes in, contract values out, and nothing else.
 *
 * This is the single import surface the git adapter uses. Everything here is
 * pure — no process, no file system, no clock — which is why it sits in
 * `src/core/` and carries the project's highest gates
 * (`docs/ADR-0002-architecture-and-performance.md` decision 1). The adapter's
 * job is to obtain bytes and to hand them over; every decision that can be wrong
 * about what those bytes mean is made here.
 */
export {
  COMMIT_LOG_FORMAT,
  createCommitLogParser,
  finishCommitLog,
  mailmapped,
  pushCommitLog,
} from './commit-log';
export type { CommitLogParser, CommitSink } from './commit-log';

export {
  createListedParser,
  createParentMarks,
  finishListed,
  listedBytes,
  markParents,
  pushListed,
} from './listed-parents';
export type { ListedParser, ParentMarks } from './listed-parents';

export { resolveCommitRows } from './commit-lookup';
export type { CommitRowLookup } from './commit-lookup';

export { addReference, buildRefs, createReferenceList, markDetachedFrom } from './reference-list';
export type { ReferenceList } from './reference-list';

export {
  createReferenceParser,
  finishReferences,
  pushReferences,
  REFERENCE_FORMAT,
} from './reference-records';
export type { ReferenceParser } from './reference-records';

export {
  addStashReferences,
  createStashListParser,
  emptyStashList,
  finishStashList,
  interleaveStashes,
  pushStashList,
  STASH_FORMAT,
  stashBaseNames,
  stashPlacement,
  isStashCommit,
  thirdParentOf,
  withUntrackedFiles,
} from './stash-list';
export type { StashEntry, StashList, StashListParser, StashPlacement } from './stash-list';

export { createChangedFilesParser, finishChangedFiles, pushChangedFiles } from './changed-files';
export type { ChangedFilesParser } from './changed-files';

export {
  COMMIT_DETAILS_FORMAT,
  createCommitDetailsParser,
  finishCommitDetails,
  pushCommitDetails,
} from './commit-details';
export type { CommitDetailsParser } from './commit-details';

export {
  createUncommittedStatusParser,
  EMPTY_TREE,
  finishUncommittedStatus,
  pushUncommittedStatus,
  uncommittedDetailsOf,
} from './uncommitted-files';
export type { UncommittedStatusParser } from './uncommitted-files';

export {
  buildWorkingTree,
  createStatusParser,
  finishStatus,
  pushStatus,
} from './working-tree-status';
export type { StatusFacts, StatusParser } from './working-tree-status';

export { currentPathOf } from './current-path';

export { diffToolOf } from './diff-tool';

export {
  createAddedFileParser,
  createFileDiffParser,
  diffPairOf,
  diffPlaceOf,
  fileDiffPathspecs,
  finishAddedFile,
  finishFileDiff,
  literalPathspecsOn,
  outerPaths,
  pushFileDiff,
} from './file-diff';
export type { DiffPair, DiffPlace, FileDiffParser } from './file-diff';

export {
  createTagDetailsParser,
  finishTagDetails,
  pushTagDetails,
  TAG_DETAILS_FORMAT,
} from './tag-details';
export type { TagDetailsParser } from './tag-details';
