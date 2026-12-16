import type {
  BranchSelection,
  CommitColumns,
  CommitDetails,
  DetailsTarget,
  DirectoryDiffOpened,
  DirectoryDiffRequest,
  FileDiff,
  FileDiffRequest,
  Refs,
  Result,
  TagDetails,
  UncommittedDetails,
  WorkingTree,
} from '../contracts/index';

/**
 * What the application needs from a repository, said without naming git.
 *
 * `docs/ADR-0002-architecture-and-performance.md` decision 1 puts the interfaces
 * `core/` needs from the world in this ring and their implementations in
 * `adapters/`. The name matters: an interface called `GitPort` would put the
 * chosen mechanism into the vocabulary of every caller, and the mechanism is the
 * one thing here that is replaceable. What a caller wants is a page of a
 * repository.
 *
 * This ring holds no implementation. It is interfaces over contract types, so
 * that a parser can be tested without a repository and a view can be built
 * against a reader that does not exist yet.
 */

/** What to read. */
export interface PageRequest {
  /** A path inside the repository, which is where the reader starts looking. */
  readonly repositoryPath: string;
  /**
   * How many commits to read.
   *
   * The reader reads the newest `pageSize` commits of the references it shows,
   * and reports separately whether there are more. "Load More" asks again with a
   * larger size rather than for a delta, which is what `GraphPage` documents: the
   * producing side grows and reuses its buffers, so a whole page costs a memcpy
   * where a delta would cost the consumer a merge step.
   */
  readonly pageSize: number;
  /**
   * Which branches the page shows, and whether remote-tracking branches are
   * read. Absent is every branch with remote-tracking branches shown, which is
   * exactly what a page read before selections existed held.
   *
   * It decides the page's working tree as well as its commits and references: a
   * page under a selection whose commits do not include HEAD's commit carries the
   * working tree withheld (`src/contracts/working-tree.ts`).
   */
  readonly selection?: BranchSelection;
}

/** One page of a repository, as the contract holds it. */
export interface RepositoryPage {
  /** The commits of the page, in the order the reader returned them. */
  readonly commits: CommitColumns;
  /** Every reference shown, pointing into {@link RepositoryPage.commits}. */
  readonly refs: Refs;
  /** The working tree, which decides the uncommitted row and what HEAD is called. */
  readonly workingTree: WorkingTree;
  /** Whether commits exist beyond this page, so the view can offer Load More. */
  readonly hasMore: boolean;
  /**
   * One byte per parent entry of {@link RepositoryPage.commits} (1 drawn, 0 not),
   * under a selection that follows only first parents, and absent otherwise
   * (E01-M02-S05). The first parent is always drawn; a later one is drawn when
   * the first-parent view lists it, which `git log --first-parent` alone does not
   * say.
   */
  readonly listedParents?: Uint8Array;
}

/** Which details to read, and where. */
export interface DetailsQuery {
  /** A path inside the repository, as a page was read from. */
  readonly repositoryPath: string;
  /**
   * A commit by its full object name, or the uncommitted changes. The reader
   * checks it before anything of it reaches git, because it came from the page.
   */
  readonly target: DetailsTarget;
  /**
   * Whether `.mailmap` is applied to the names and addresses read (the
   * repository's `useMailmap`, E01-M02-S05); absent reads as `false`.
   */
  readonly useMailmap?: boolean;
}

/** Where to find a changed file. */
export interface FilePlaceQuery {
  /** A path inside the repository, as a page was read from. */
  readonly repositoryPath: string;
  /** The details the file was listed in. Checked by the reader, because it came from the page. */
  readonly target: DetailsTarget;
  /** The file's path as the details reply carries it. Checked before the call. */
  readonly path: string;
  /**
   * Whether to follow the file to where the working tree has it now. A commit's
   * file is followed by one more git process; the uncommitted changes' path is
   * the working tree's already.
   */
  readonly follow: boolean;
}

/** Where a changed file is. */
export interface FilePlace {
  /** The repository's top level, as git prints it. */
  readonly top: string;
  /**
   * The file's path, relative to {@link FilePlace.top}, where the working tree has
   * it: the path asked for, or the one a rename since the commit gave it. `null`
   * when the working tree deleted it. Without `follow`, the path asked for.
   */
  readonly path: string | null;
}

/**
 * Which file's diff to read, and where (E04-M02-S04): the request's six fields,
 * which the main process checked (`fileDiffRequestOf` of
 * `src/contracts/file-diff.ts`), and the repository. The reader checks the target
 * again, because it reaches a command line.
 */
export interface FileDiffQuery extends FileDiffRequest {
  /** A path inside the repository, as a page was read from. */
  readonly repositoryPath: string;
}

/**
 * Which commit's changes to open in the diff tool, and where (E04-M02-S11): the
 * request, which the main process checked (`directoryDiffRequestOf` of
 * `src/contracts/directory-diff.ts`), and the repository. The reader checks the
 * target again, because it reaches a command line.
 */
export interface DirectoryDiffQuery extends DirectoryDiffRequest {
  /** A path inside the repository, as a page was read from. */
  readonly repositoryPath: string;
}

/**
 * Which annotated tag's details to read (E05-M01-S02): the tag's full name,
 * `refs/tags/<tag>`, and the repository. The reader checks the name again,
 * because it reaches a command line.
 */
export interface TagDetailsQuery {
  /** A path inside the repository, as a page was read from. */
  readonly repositoryPath: string;
  /** The tag's full reference name. */
  readonly name: string;
}

/** The formats an archive is written in. */
export type ArchiveFormat = 'tar' | 'zip';

/**
 * Which reference to write an archive of, in which format and where
 * (E05-M01-S02). The reader checks every field again, because they reach a
 * command line.
 */
export interface ArchiveQuery {
  /** A path inside the repository, as a page was read from. */
  readonly repositoryPath: string;
  /** A full name under `refs/heads/`, `refs/remotes/` or `refs/tags/`. */
  readonly reference: string;
  readonly format: ArchiveFormat;
  /** The absolute path of the file to write. */
  readonly output: string;
}

/** What was written. */
export interface ArchiveWritten {
  /** The path of the archive, as it was asked for. */
  readonly output: string;
}

/** Where the program that reads repositories was found, and which one it is. */
export interface ReaderDescription {
  /** The absolute path the reader is running. */
  readonly program: string;
  /** Its version, exactly as it reports it. */
  readonly version: string;
}

/**
 * The seam between the application and whatever reads repositories for it.
 *
 * Every method answers with a `Result` rather than throwing: an `Error` does not
 * survive a structured clone with its type intact, and a boundary that throws
 * makes every caller's failure handling optional
 * (`src/contracts/result.ts`).
 */
export interface RepositoryReader {
  /** Which reader this is, or why there is none. */
  describe(): Promise<Result<ReaderDescription>>;
  /** One page of the repository, or why it could not be read. */
  readPage(request: PageRequest): Promise<Result<RepositoryPage>>;
  /**
   * One commit's details or the uncommitted changes', or why they could not be
   * read: a target that is neither, or a hash that is not a commit of the
   * repository, is a failure.
   */
  readDetails(query: DetailsQuery): Promise<Result<CommitDetails | UncommittedDetails>>;
  /** The repository's top level and, if asked, the current place of one changed file. */
  readFilePlace(query: FilePlaceQuery): Promise<Result<FilePlace>>;
  /**
   * One file's changes at a commit, a stash or the uncommitted changes, as lines
   * grouped in hunks and bounded (`FILE_DIFF_LINE_LIMIT`, `FILE_DIFF_BYTE_LIMIT`),
   * or why they could not be read.
   */
  readFileDiff(query: FileDiffQuery): Promise<Result<FileDiff>>;
  /**
   * Start the diff tool configured for git on a commit's changes against its first
   * parent, and answer once it has started: it is not waited for and not ended
   * (E04-M02-S11). Refused when no tool is configured or the commit changes no file.
   */
  openDirectoryDiff(query: DirectoryDiffQuery): Promise<Result<DirectoryDiffOpened>>;
  /** An annotated tag's details, read from the repository (E05-M01-S03). */
  readTagDetails(query: TagDetailsQuery): Promise<Result<TagDetails>>;
  /**
   * Write an archive of a reference's whole tree to a file, or say why it could not be written
   * (E05-M01-S04). The reader finds the repository's top level first, so the archive holds the
   * whole tree whichever folder of the working tree `repositoryPath` names.
   */
  writeArchive(query: ArchiveQuery): Promise<Result<ArchiveWritten>>;
}
