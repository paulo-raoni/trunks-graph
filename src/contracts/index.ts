/**
 * The shared vocabulary of the whole application: the data the graph is made
 * of, and the contract that carries it between processes.
 *
 * This ring imports nothing — not a library, not a Node builtin, not another
 * ring — and holds no behaviour. It is the one thing the git adapter, the layout
 * core and the renderer share, which is what lets them be built in parallel
 * without touching each other's files.
 */
export { BRIDGE_GLOBAL_NAME } from './bridge';
export type { GitGraphicalBridge } from './bridge';

export { HASH_BYTE_LENGTH } from './commits';
export type { CommitColumns } from './commits';

/**
 * Reading a {@link CommitColumns}.
 *
 * These belong to this ring and not to `src/core/`, because the page is a
 * **compressed encoding** — binary object names, offset tables, one string blob
 * — and no consumer can read a single field of it without them. A data contract
 * whose consumers cannot read it is not a complete contract. None of them has an
 * alternative implementation either: changing what `hexHashOf` returns is
 * changing what the contract means, not choosing a different policy, which is
 * the test that keeps the **builder** in `src/core/store/`
 * (`docs/ADR-0002-architecture-and-performance.md` decision 3, amended
 * 2026-09-12, and `docs/plan/E01-commit-graph/M01-first-graph/S08-contract-decode-api.md`).
 *
 * This is what lets `src/ui/` draw a commit at all: the renderer may import this
 * ring and nothing else (`ui-only-contracts`), so with the decoders in `core/`
 * it could not read the page it is given.
 */
export {
  authorOf,
  commitCount,
  committerOf,
  hexHashOf,
  parentsOf,
  subjectOf,
} from './commit-columns';
export type { Person } from './commit-columns';

/**
 * Reading a {@link Refs}.
 *
 * Here for the same reason the page decoders above are, and by the same test:
 * a reference's name is the slice of the name blob between its two offsets and
 * cannot be anything else, so reading it back is the contract's own job. `Refs`
 * is a columnar block with a name blob and an offset table, so without these a
 * consumer of the contract has **no way to read a reference's name at all**,
 * which is the same incompleteness `CommitColumns` had before S08.
 */
export { refCommitOf, refCount, refFlagsOf, refKindOf, refNameOf } from './ref-list';

/**
 * The rules of the bar's Branches dropdown, over a {@link Refs} block and a
 * {@link BranchSelection}.
 *
 * Here rather than in `src/core/` because the renderer is the only caller and it
 * may import this ring and nothing else (`ui-only-contracts`), while every rule
 * in it is a decision that `docs/ADR-0002-architecture-and-performance.md`
 * decision 1 keeps out of `src/ui/`. This ring is the one inside both the
 * renderer's reach and the mutation gate's scope.
 */
export {
  boxText,
  branchEntries,
  isChecked,
  matchingEntries,
  menuOf,
  pressShowAll,
  sameEntries,
  sameSelection,
  selectionOf,
  SHOW_ALL,
  SHOW_ALL_LABEL,
  showingRemotes,
  toggleBranch,
} from './branch-menu';
export type { BranchEntry, BranchMenu } from './branch-menu';

/**
 * The context menus of the graph (E05-M01-S01): what a right-click names, which entries
 * its menu lists, what each copy puts on the clipboard, and the check a request to write
 * the clipboard passes in the main process.
 */
export {
  archiveReferenceOf,
  copiedTextOf,
  entryText,
  menuActionText,
  menuGroupsOf,
  menuTargetAt,
  referenceOf,
} from './context-menus';
export type {
  MenuAction,
  MenuGroups,
  MenuItem,
  MenuPage,
  MenuTarget,
  PointedLabel,
} from './context-menus';

/**
 * Which entries of the context menus are hidden (E05-M01-S05): the keys a choice is kept by, how a
 * stored list is read, how one checkbox changes it, and which entries a menu then lists.
 */
export {
  hiddenMenuActionsOf,
  MENU_ACTION_KEYS,
  visibleGroupsOf,
  withMenuAction,
} from './menu-visibility';
export type { MenuActionKey, MenuName } from './menu-visibility';
export { copyTextRequestOf } from './clipboard-text';
export type { CopiedText, CopyTextRequest, CopyTextResponse } from './clipboard-text';

/**
 * An annotated tag's details, the request for them and the check that request passes before
 * anything of it reaches git (E05-M01-S03).
 */
export { tagDetailsRequestOf } from './tag-details';
export type { TagDetails, TagDetailsRequest, TagDetailsResponse, TagTagger } from './tag-details';

/**
 * Saving an archive of a branch or a tag (E05-M01-S04): the two requests the window makes, the
 * checks they pass in the main process before anything of them reaches git or the disk, and the
 * two decisions made from a name alone, the default file name and the format.
 */
export {
  archiveFileNameOf,
  archiveFormatOf,
  archiveRequestOf,
  archiveWriteRequestOf,
} from './archive';
export type {
  ArchiveFile,
  ArchiveFileResponse,
  ArchiveRequest,
  ArchiveWriteRequest,
} from './archive';

/**
 * Which row a key goes to when the details of a row are open (E04-M01-S11).
 */
export { NO_MOVE, rowAfterMove } from './row-moves';
export type { RowMove } from './row-moves';

/**
 * The rules of the branch selection kept per repository: which stored value is a
 * selection, which one an open reads under, and which kept branches survive the
 * repository's references.
 *
 * Here because each is a decision `docs/ADR-0002-architecture-and-performance.md`
 * decision 1 keeps out of `src/app/`, whose main process reads and writes the
 * kept records and calls these, and because this ring is inside the mutation
 * gate's scope.
 */
export { keptSelection, openingSelection, survivingSelection } from './kept-selection';
export { shownReferences, walksTags } from './shown-references';
export type { ShownReferences } from './shown-references';
/**
 * How the log is walked: the order, first parent only, reflog commits and
 * `.mailmap`, each resolved from a selection (E01-M02-S05).
 */
export {
  COMMIT_ORDERS,
  commitWalk,
  DEFAULT_COMMIT_WALK,
  orderOption,
  walkFields,
} from './commit-walk';
export type { CommitWalk } from './commit-walk';

/**
 * The details of one commit or of the uncommitted changes, asked for on their
 * own channel, and the check a request from the page passes before any of it
 * reaches a command line.
 */
export { detailsTargetOf, isObjectName } from './commit-details';

/**
 * What a person can do with a changed file, the check a request for it passes
 * before anything of it reaches git or the file system, and the rows of the
 * pane that lists the files (E04-M01-S10).
 */
export { absolutePathIn, fileActionRequestOf, isRelativeFilePath, liesInside } from './file-action';
export type {
  FileAction,
  FileActionDone,
  FileActionRequest,
  FileActionResponse,
} from './file-action';
/**
 * The changes of one changed file, as lines grouped in hunks, the bound a reply
 * keeps to, and the check a request for them passes before anything of it reaches
 * git or the file system (E04-M02-S04).
 */
export { FILE_DIFF_BYTE_LIMIT, FILE_DIFF_LINE_LIMIT, fileDiffRequestOf } from './file-diff';
/**
 * A commit's changes opened in the diff tool configured for git, and the check a
 * request for it passes before anything of it reaches git (E04-M02-S11).
 */
export { directoryDiffRequestOf } from './directory-diff';
export type {
  DirectoryDiffOpened,
  DirectoryDiffRequest,
  DirectoryDiffResponse,
} from './directory-diff';
/** The encodings a file's text can be decoded with (E04-M02-S07). */
export { DEFAULT_FILE_ENCODING, FILE_ENCODINGS, fileEncodingOf } from './file-encoding';
export type { FileEncoding } from './file-encoding';
export type {
  DiffHunk,
  DiffLine,
  DiffLineKind,
  FileCompare,
  FileDiff,
  FileDiffRequest,
  FileDiffResponse,
} from './file-diff';
export { actionsOf, CHAIN_SEPARATOR, fileRowsOf, letterOf, toneOf } from './file-tree';
export type {
  FileCounts,
  FileRow,
  FileTone,
  FileTreeRow,
  FileView,
  FileViewOptions,
  FolderRow,
} from './file-tree';
export type {
  ChangedFile,
  CommitDetails,
  DetailsPerson,
  DetailsRequest,
  DetailsResponse,
  DetailsTarget,
  FileStatus,
  SnapshotDetails,
  UncommittedDetails,
} from './commit-details';

/**
 * The check a choice the main process could not keep passes before the page is
 * told of it: the preload calls it, and that bundle may import this ring alone.
 */
export { unkeptChoiceOf } from './unkept-choice';

export type { GraphPage } from './graph-page';

export { UNKNOWN_INDEX } from './indices';

/**
 * The rules of the Commit Details View's size, place and options kept across
 * restarts: the defaults, the limits, the checks a record and a value from the
 * page pass, and the clamps a drag goes through (E04-M01-S12).
 */
export {
  DEFAULT_DETAILS_LAYOUT,
  DEFAULT_DETAILS_OPTIONS,
  draggedDivider,
  draggedHeight,
  heightRoom,
  keptDetailsLayout,
  keptDetailsOptions,
  MAX_DIVIDER,
  MAX_KEPT_HEIGHT,
  MIN_DETAILS_HEIGHT,
  MIN_DIVIDER,
} from './details-layout';
export type { DetailsLayout, DetailsOptions, DetailsPlace } from './details-layout';

/**
 * The options of the graph kept across restarts, the check a record and a choice
 * pass, and how the Date column spells a date (E01-M02-S01).
 */
export { dateText } from './date-text';
export {
  BRANCH_LABELS,
  DEFAULT_GRAPH_OPTIONS,
  DEFAULT_LANE_COLOURS,
  GRAPH_STYLES,
  isWidth,
  keptGraphOptions,
  LABEL_ALIGNMENTS,
  MAX_COLUMN_WIDTH,
  MAX_GRAPH_COLUMN_WIDTH,
  MIN_COLUMN_WIDTH,
  MIN_GRAPH_COLUMN_WIDTH,
  UNCOMMITTED_DRAWINGS,
} from './graph-options';
export type {
  BranchLabels,
  DateFormat,
  DateType,
  GraphOptions,
  GraphStyle,
  LabelAlignment,
  UncommittedDrawing,
} from './graph-options';

/** Which rows are drawn with muted text, and the commits HEAD reaches (E01-M02-S06). */
export { ancestorsOfHead, headAncestorMarks, isMutedRow } from './muted-rows';

/** What width each column is drawn at, and how far a drag takes one (E01-M02-S09). */
export {
  automaticGraphWidth,
  draggedWidth,
  drawnWidths,
  graphDragCeiling,
  MIN_DESCRIPTION_WIDTH,
  READABLE_DESCRIPTION_WIDTH,
} from './column-widths';
export type { ColumnWidths } from './column-widths';

/** Where a reference label sits, and how far right a row's lines reach (E01-M02-S07). */
export { labelPlace, rightmostLane } from './graph-look';
export type { LabelPlace } from './graph-look';

/**
 * Which remote-tracking branches join their local branch's label on one row
 * (E01-M02-S03).
 */
export { combineLabels, trackingRemote } from './branch-labels';
export type { BranchLabel, CombinedLabel } from './branch-labels';

export { CHANNELS, ThemeChoice } from './ipc';
export type {
  ApplicationInfo,
  ApplicationInfoResponse,
  BranchSelection,
  CancelledOpen,
  CancelOpenResponse,
  ChannelName,
  ChooseFolderResponse,
  ChooseThemeRequest,
  ChooseThemeResponse,
  ChosenFolder,
  CommitOrder,
  DetailsOptionsResponse,
  GraphOptionsResponse,
  KeepDetailsLayoutRequest,
  KeepDetailsLayoutResponse,
  LoadMoreCommitsRequest,
  LoadMoreCommitsResponse,
  OpenedPage,
  OpenRepositoryRequest,
  OpenRepositoryResponse,
  RefreshRequest,
  RefreshResponse,
  StartupRepository,
  StartupRepositoryResponse,
  ThemeChoiceResponse,
  ThemeSetting,
  UnkeptChoice,
} from './ipc';

export { RowFlag, UNCOMMITTED_COLOUR } from './layout';
export type { LayoutRows } from './layout';

export type { PersonTable } from './people';

export { RefFlag, RefKind } from './refs';
export type { Refs } from './refs';

export { FailureKind } from './result';
export type { Failure, Result, Success } from './result';

export type { WorkingTree } from './working-tree';

/**
 * What the diff view draws and decides (E04-M02-S05): the request a file's row makes,
 * the rows and the sentences of a reply, the view's head, and the place the area is
 * drawn in while a diff is shown.
 */
export {
  diffNotesOf,
  diffRowsOf,
  diffTitleOf,
  fileDiffRequestFor,
  fileViewsOf,
  placeInForce,
} from './diff-rows';
export type { DiffRow, DiffRowKind } from './diff-rows';

/**
 * What hovering a commit's vertex says, which loaded commits reach it, and where the
 * box saying so goes (E01-M02-S08). Here because each is a decision
 * `docs/ADR-0002-architecture-and-performance.md` decision 1 keeps out of `src/ui/`.
 */
export {
  reachingMarks,
  TOOLTIP_LINE,
  TOOLTIP_MARGIN,
  TOOLTIP_MAX_WIDTH,
  tooltipMaxWidth,
  tooltipPlace,
  vertexTooltipOf,
} from './vertex-tooltip';
export type { TooltipPlace, TooltipSize, VertexTooltip } from './vertex-tooltip';

/**
 * A graph page written as a schema-version-1 snapshot and read back
 * (`docs/INTEGRATION-WEB.md` §2), for the exporter and the browser build of E08-M01.
 */
export { SNAPSHOT_SCHEMA_VERSION } from './snapshot';
export type {
  Snapshot,
  SnapshotCommit,
  SnapshotRead,
  SnapshotRef,
  SnapshotSource,
} from './snapshot';
export { snapshotOf } from './snapshot-write';
export { readSnapshot } from './snapshot-read';
