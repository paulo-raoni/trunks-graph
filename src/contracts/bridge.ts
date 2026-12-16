import type { ArchiveFileResponse, ArchiveRequest, ArchiveWriteRequest } from './archive';
import type { CopyTextRequest, CopyTextResponse } from './clipboard-text';
import type { DetailsRequest, DetailsResponse } from './commit-details';
import type { DetailsOptions } from './details-layout';
import type { DirectoryDiffRequest, DirectoryDiffResponse } from './directory-diff';
import type { FileActionRequest, FileActionResponse } from './file-action';
import type { FileDiffRequest, FileDiffResponse } from './file-diff';
import type { GraphOptions } from './graph-options';
import type {
  ApplicationInfoResponse,
  CancelOpenResponse,
  ChooseFolderResponse,
  DetailsOptionsResponse,
  GraphOptionsResponse,
  KeepDetailsLayoutRequest,
  KeepDetailsLayoutResponse,
  LoadMoreCommitsRequest,
  LoadMoreCommitsResponse,
  OpenRepositoryRequest,
  OpenRepositoryResponse,
  RefreshRequest,
  RefreshResponse,
  StartupRepositoryResponse,
} from './ipc';
import type { ChooseThemeRequest, ChooseThemeResponse, ThemeChoiceResponse } from './ipc';
import type { TagDetailsRequest, TagDetailsResponse } from './tag-details';
import type { UnkeptChoice } from './ipc';

/** The property the preload attaches the bridge to on the renderer's global. */
export const BRIDGE_GLOBAL_NAME = 'gitGraphical';

/**
 * The only surface the renderer has on the rest of the application.
 *
 * It is a fixed set of methods, one per channel, and not a generic `invoke`
 * that takes a channel name: a generic one would let anything running in the
 * page reach a channel the renderer was never meant to use, which is the whole
 * reason the bridge exists. Adding a capability here is a change to this file
 * and to the preload, and therefore visible in review.
 *
 * Every method that asks resolves to a `Result`. None of them rejects on a
 * failure the user could be told about; a rejection here means the bridge itself
 * is broken. One method does not ask: {@link GitGraphicalBridge.unkeptChoice}
 * subscribes to the one message the main process sends unasked.
 */
export interface GitGraphicalBridge {
  /** Report the folder the application was started with, if it was given one. */
  readonly startupRepository: () => Promise<StartupRepositoryResponse>;
  /** Open a repository by absolute path, on the branch selection kept for it. */
  readonly openRepository: (request: OpenRepositoryRequest) => Promise<OpenRepositoryResponse>;
  /**
   * Stop waiting for the open asked for last, whose page has not been drawn: its
   * reply changes nothing, and what was open before it stays open (E07-M01-S06).
   */
  readonly cancelOpen: () => Promise<CancelOpenResponse>;
  /** Show the folder chooser and report what the user picked. */
  readonly chooseFolder: () => Promise<ChooseFolderResponse>;
  /** Append more commits to the open repository's page. */
  readonly loadMoreCommits: (request: LoadMoreCommitsRequest) => Promise<LoadMoreCommitsResponse>;
  /**
   * Re-read the open repository from disk under the branch selection in force,
   * or apply the selection the request carries and answer its first page.
   */
  readonly refresh: (request: RefreshRequest) => Promise<RefreshResponse>;
  /**
   * Read the details of one commit of the open repository, named by its full
   * object name, or of its uncommitted changes, from git, at each call.
   */
  readonly commitDetails: (request: DetailsRequest) => Promise<DetailsResponse>;
  /**
   * Open one changed file in the file manager, or copy its absolute or relative
   * path to the clipboard (E04-M01-S10). The request is checked once, in the main
   * process, before anything of it reaches git or the file system.
   */
  readonly fileAction: (request: FileActionRequest) => Promise<FileActionResponse>;
  /**
   * Read the changes of one changed file of a commit, a stash or the uncommitted
   * changes, as lines grouped in hunks, from git at each call (E04-M02-S04). The
   * request is checked once, in the main process, before anything of it reaches git
   * or the file system.
   */
  readonly fileDiff: (request: FileDiffRequest) => Promise<FileDiffResponse>;
  /**
   * Start git's diff tool on a commit's changes against its first parent, and
   * answer once it has started, never once it has ended (E04-M02-S11). The request
   * is checked once, in the main process, before anything of it reaches git.
   */
  readonly directoryDiff: (request: DirectoryDiffRequest) => Promise<DirectoryDiffResponse>;
  /**
   * Read an annotated tag's details from the open repository (E05-M01-S03). The request is
   * checked once, in the main process, before anything of it reaches git.
   */
  readonly tagDetails: (request: TagDetailsRequest) => Promise<TagDetailsResponse>;
  /**
   * Show the system's save dialog for the archive of one reference and answer the file the person
   * chose (E05-M01-S04). The request is checked once, in the main process.
   */
  readonly chooseArchiveFile: (request: ArchiveRequest) => Promise<ArchiveFileResponse>;
  /**
   * Write the archive of the reference and file the person chose last, and nothing else: any other
   * pair is refused in the main process (E05-M01-S04).
   */
  readonly writeArchive: (request: ArchiveWriteRequest) => Promise<ArchiveFileResponse>;
  /**
   * Put a text on the clipboard, which only the main process may write (E05-M01-S01). The
   * request is checked once, in the main process, before anything of it reaches the clipboard.
   */
  readonly copyText: (request: CopyTextRequest) => Promise<CopyTextResponse>;
  /** Report the application's own versions. */
  readonly applicationInfo: () => Promise<ApplicationInfoResponse>;
  /** Report the colour scheme in force. */
  readonly themeChoice: () => Promise<ThemeChoiceResponse>;
  /** Apply a colour scheme to the whole application and keep it for the next start. */
  readonly chooseTheme: (request: ChooseThemeRequest) => Promise<ChooseThemeResponse>;
  /** Report the options of the Commit Details View in force (E04-M01-S12). */
  readonly detailsOptions: () => Promise<DetailsOptionsResponse>;
  /** Apply options of the Commit Details View and keep them for the next start. */
  readonly chooseDetailsOptions: (request: DetailsOptions) => Promise<DetailsOptionsResponse>;
  /** Keep one repository's layout of the Commit Details View for the next start. */
  readonly keepDetailsLayout: (
    request: KeepDetailsLayoutRequest,
  ) => Promise<KeepDetailsLayoutResponse>;
  /** Report the options of the graph in force (E01-M02-S01). */
  readonly graphOptions: () => Promise<GraphOptionsResponse>;
  /** Apply options of the graph and keep them for the next start. */
  readonly chooseGraphOptions: (request: GraphOptions) => Promise<GraphOptionsResponse>;
  /**
   * Call `listener` each time the main process says a choice could not be kept
   * for the next start. It is handed the two strings of the message, checked,
   * and never the message itself; a message that is not one is dropped.
   */
  readonly unkeptChoice: (listener: (unkept: UnkeptChoice) => void) => void;
}

declare global {
  interface Window {
    /**
     * The bridge the preload exposed. Present in every window this application
     * creates; absent in any other context, which is why the renderer must not
     * assume it when running outside the shell.
     */
    readonly gitGraphical: GitGraphicalBridge;
  }
}
