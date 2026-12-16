import type { DetailsLayout, DetailsOptions } from './details-layout';
import type { GraphOptions } from './graph-options';
import type { GraphPage } from './graph-page';
import type { Result } from './result';

/**
 * Every channel that crosses the process boundary, and the only place a channel
 * name is spelled. No string literal channel name appears anywhere else in the
 * codebase: the preload's allow-list, the main process's handlers and any test
 * all read these constants, so a typo cannot silently open a second channel.
 *
 * Frozen at runtime as well as at the type level, because the object is handed
 * to the preload, which runs beside untrusted page content.
 */
export const CHANNELS = /* @__PURE__ */ Object.freeze({
  /** Report the folder the application was started with, if it was given one. */
  startupRepository: 'repository:startup',
  /** Open a repository at a known path and return its first page, under the selection kept for it. */
  openRepository: 'repository:open',
  /** Stop waiting for the open asked for last: drop its reply and keep what was open before it. */
  cancelOpen: 'repository:cancel-open',
  /** Ask the main process to show a folder chooser. */
  chooseFolder: 'repository:choose-folder',
  /** Append the next block of commits to the open repository's page. */
  loadMoreCommits: 'repository:load-more-commits',
  /** Re-read the open repository, or apply a branch selection, and return the page. */
  refresh: 'repository:refresh',
  /** Read one commit's details, or the uncommitted changes', from the open repository. */
  commitDetails: 'repository:commit-details',
  /** Do one thing with one changed file: open it, or copy its path. */
  fileAction: 'repository:file-action',
  /** Read the changes of one changed file, as lines grouped in hunks (E04-M02-S04). */
  fileDiff: 'repository:file-diff',
  /** Open a commit's changes in the diff tool configured for git (E04-M02-S11). */
  directoryDiff: 'repository:directory-diff',
  /** Read an annotated tag's details from the open repository (E05-M01-S03). */
  tagDetails: 'repository:tag-details',
  /** Show the system's save dialog for the archive of one reference (E05-M01-S04). */
  chooseArchiveFile: 'repository:choose-archive-file',
  /** Write the archive of the one reference and file the person chose (E05-M01-S04). */
  writeArchive: 'repository:write-archive',
  /** Put a text the window chose on the clipboard (E05-M01-S01). Reads no repository. */
  copyText: 'clipboard:copy-text',
  /** Report the application's own versions. Reads no repository. */
  applicationInfo: 'application:info',
  /** Report the colour scheme in force. Reads no repository. */
  themeChoice: 'theme:choice',
  /** Apply a colour scheme to the application and keep it for the next start. */
  chooseTheme: 'theme:choose',
  /** Report the options of the Commit Details View in force. Reads no repository. */
  detailsOptions: 'details:options',
  /** Apply options of the Commit Details View and keep them for the next start. */
  chooseDetailsOptions: 'details:choose-options',
  /** Keep one repository's layout of the Commit Details View for the next start. */
  keepDetailsLayout: 'details:keep-layout',
  /** Report the options of the graph in force. Reads no repository. */
  graphOptions: 'graph:options',
  /** Apply options of the graph and keep them for the next start. */
  chooseGraphOptions: 'graph:choose-options',
  /**
   * The one message the main process sends the window unasked: a choice that
   * could not be kept for the next start ({@link UnkeptChoice}).
   */
  unkeptChoice: 'application:unkept-choice',
} as const);

/**
 * The parameter of the window's address that carries the folder the application
 * was started with, when it was given one (E04-M02-S01). The main process puts it
 * there as it loads the page, and the page reads it as its script starts, so that
 * its open starts without a round trip to the main process (carried finding C-19).
 * The open's notice is shown only once the window's first frame has reached the
 * screen (`afterFirstFrame`, `src/ui/opening.ts`, E04-M02-FIX-02).
 */
export const STARTUP_PATH_PARAMETER = 'open';

/** One of the channel names in {@link CHANNELS}. */
export type ChannelName = (typeof CHANNELS)[keyof typeof CHANNELS];

/**
 * The repository the application was started with.
 *
 * It is a reply rather than a push, because the renderer is what decides when it
 * is ready to draw one and a message sent before the document loads is a message
 * nobody received. `path` is `null` when the application was started with no
 * folder, which is the empty state and not a failure.
 */
export interface StartupRepository {
  /** An absolute path, or `null` when no folder was named on the command line. */
  readonly path: string | null;
}

/** The startup folder, or why it could not be reported. */
export type StartupRepositoryResponse = Result<StartupRepository>;

/**
 * The order a page is read in: commit date, author date or topological
 * (E01-M02-S05). It lives here, beside {@link BranchSelection}, so that
 * `./commit-walk.ts` imports it without a cycle.
 */
export type CommitOrder = 'date' | 'author-date' | 'topo';

/**
 * Which branches a page shows, and whether remote-tracking branches are shown at
 * all.
 *
 * - `branches: null` is **every branch**: every local branch, every
 *   remote-tracking branch while they are shown, every tag, and HEAD. It is what
 *   a repository with nothing kept opens on, and what the window showed before a
 *   selection existed.
 * - `branches: [...]` is **the union of the histories of the branches named**,
 *   and nothing else: no tag, no HEAD, no branch that is not named. Each name is
 *   a full reference name as git spells it, `refs/heads/<branch>` for a local
 *   branch and `refs/remotes/<remote>/<branch>` for a remote-tracking one — the
 *   prefix is what tells a local branch called `origin/main` from the
 *   remote-tracking `origin/main`, and what keeps a tag of the same name from
 *   being read instead. A name with neither prefix is not read, and neither is
 *   one that git's ref-name rules refuse (those of `git check-ref-format`): a
 *   prefix alone let `refs/heads/side..HEAD` and `refs/heads/side...refs/stash`
 *   through, which git reads as ranges, taking in HEAD's and the stash's commits
 *   (E03-M01's review round 04 measured both; the fixtures suite of
 *   `src/adapters/` holds both refused, by E04-M01-S02). A name git does
 *   not resolve, such as a branch deleted since it was chosen, is skipped, and a
 *   list whose every name is skipped reads no commit at all. An empty list reads
 *   no commit either; it is not a second spelling of every branch.
 * - `showRemoteBranches: false` reads no remote-tracking branch and labels no
 *   commit with one, whatever `branches` names; local branches and tags stay.
 * - `showTags: false` reads no tag, so no label is a tag's and a commit only a tag
 *   reaches is not read; `showCommitsOnlyReferencedByTags: false` leaves out such
 *   a commit and keeps the tags other branches reach; `showStashes: false` reads
 *   no stash, so there is no stash row, no stash label and no commit only a stash
 *   reaches. Each of the three that is absent reads as `true`
 *   (`shownReferences` of `./shown-references.ts`).
 *
 * - `commitOrder` is the order of the log: `'date'` (commit date, the default),
 *   `'author-date'` or `'topo'`; each shows no parent before its children, which
 *   the layout relies on. `onlyFollowFirstParent` reads and draws only the first
 *   parent of each merge, drawing a line to a later parent only when that parent is
 *   listed anyway. `includeCommitsMentionedByReflogs` also reads every commit a
 *   reflog names, on every branch only. `useMailmap` applies `.mailmap` to the
 *   names and addresses of rows, stashes and details. Each absent field reads as
 *   its default (`commitWalk` of `./commit-walk.ts`).
 *
 * Every reference that is read still labels the commits it points at, so a
 * branch that is not selected keeps its label on a commit a selected one reaches.
 */
export interface BranchSelection {
  /** Full reference names of the branches shown, or `null` for every branch. */
  readonly branches: readonly string[] | null;
  /** Whether remote-tracking branches are read and labelled. */
  readonly showRemoteBranches: boolean;
  /** Whether tags are read and labelled; absent reads as `true`. */
  readonly showTags?: boolean;
  /** Whether a commit only a tag reaches is read; absent reads as `true`. */
  readonly showCommitsOnlyReferencedByTags?: boolean;
  /** Whether stashes are read and shown as rows; absent reads as `true`. */
  readonly showStashes?: boolean;
  /** The order the log is read in; absent reads as `'date'`. */
  readonly commitOrder?: CommitOrder;
  /** Whether only the first parent of each merge is followed; absent reads as `false`. */
  readonly onlyFollowFirstParent?: boolean;
  /** Whether commits only a reflog names are read, on every branch only; absent reads as `false`. */
  readonly includeCommitsMentionedByReflogs?: boolean;
  /** Whether `.mailmap` is applied to the names and addresses read; absent reads as `false`. */
  readonly useMailmap?: boolean;
}

/**
 * Open the repository rooted at, or containing, `path`.
 *
 * A repository opens on the selection last applied to it — by `path`, as it is
 * spelled — which the main process keeps across restarts and between instances
 * on one user-data directory, and on every branch with remote-tracking branches
 * shown when nothing is kept. The reply says which selection that was. Refresh
 * and Load More keep it, as they keep any selection applied later, and every
 * selection a Refresh applies is kept for the repository in its place.
 *
 * A kept selection is read as it was kept, so it can name a branch the
 * repository no longer has; `survivingSelection` says which of its branches
 * remain, and a Refresh applying that is how a caller drops the rest.
 */
export interface OpenRepositoryRequest {
  /** An absolute path to a working tree or to a directory inside one. */
  readonly path: string;
  /**
   * Absent, the open reads under what is kept. Present, it opens on every
   * branch with remote-tracking branches shown or not as this says, and what is
   * kept is neither read nor changed by the open.
   */
  readonly showRemoteBranches?: boolean;
}

/** An opened repository's first page, and the selection it was read under. */
export interface OpenedPage extends GraphPage {
  /**
   * The selection the page was read under, and the one Refresh and Load More now
   * keep: the one kept for the repository, or every branch.
   */
  readonly selection: BranchSelection;
  /**
   * The layout of the Commit Details View kept for the path, or the defaults
   * (E04-M01-S12). Answered with the page so that it is applied in the same task
   * and no click can meet the defaults first.
   */
  readonly detailsLayout: DetailsLayout;
}

/** The first page, or why the repository could not be opened. */
export type OpenRepositoryResponse = Result<OpenedPage>;

/**
 * What is open once the open asked for last was cancelled (E07-M01-S06).
 *
 * A cancel takes no request. It ends the git processes still reading for that
 * open, its reply is a `FailureKind.Cancelled` failure whenever it is answered
 * after the cancel, and a page its read had already put in place is replaced by
 * the repository open before it, as that one was loaded, so Refresh, Load More
 * and a commit's details read the repository the window still shows. It is for
 * an open whose page has not been drawn: the window sends one only while its
 * notice of that open is shown.
 */
export interface CancelledOpen {
  /** The path the repository now open was opened by, or `null` when none is open. */
  readonly path: string | null;
}

/** What is open after the cancel, or why the cancel could not be made. */
export type CancelOpenResponse = Result<CancelledOpen>;

/** The folder the user picked. */
export interface ChosenFolder {
  /** Absolute path of the chosen directory. */
  readonly path: string;
}

/**
 * The chosen folder, or a {@link FailureKind} of `cancelled` when the user
 * dismissed the dialog. Dismissal is an outcome, not an exception.
 */
export type ChooseFolderResponse = Result<ChosenFolder>;

/** Append at most `count` more commits to the open repository's page. */
export interface LoadMoreCommitsRequest {
  /** How many further commits to load. The producer may return fewer. */
  readonly count: number;
}

/** The whole page again, grown. Not a delta; see {@link GraphPage}. */
export type LoadMoreCommitsResponse = Result<GraphPage>;

/**
 * Re-read the open repository from disk, under the selection last applied — or,
 * with `selection`, apply that selection and read its first page.
 *
 * Without `selection` it re-reads as many commits as are loaded, under the
 * selection the repository was opened or last refreshed with. With it, the
 * selection replaces that one for every later Refresh and Load More, and the
 * reply is a first page under it, laid out from nothing. A reply read under a
 * selection that was replaced while it was being read is dropped, answered as a
 * `FailureKind.Cancelled` failure, so the window ends on the selection asked
 * for last.
 */
export interface RefreshRequest {
  /** The selection to apply, or absent to keep the one in force. */
  readonly selection?: BranchSelection;
}

/** The whole page again, re-read. */
export type RefreshResponse = Result<GraphPage>;

/**
 * The versions the application is built on, for an about box and for bug
 * reports.
 *
 * Invariant: `git` is `null` until the git adapter has discovered an executable.
 * A missing git is reported here as `null` rather than as a failure, because the
 * window has to be able to say what it is running on even when git is absent.
 */
export interface ApplicationInfo {
  /** The product's display name. */
  readonly name: string;
  /** The product's own version. */
  readonly version: string;
  /** The Electron version the shell is running. */
  readonly electron: string;
  /** The Chromium version the renderer is running. */
  readonly chromium: string;
  /** The Node version the main process is running. */
  readonly node: string;
  /** The discovered git version, or `null` when git has not been found. */
  readonly git: string | null;
}

/** The application's versions. */
export type ApplicationInfoResponse = Result<ApplicationInfo>;

/**
 * The colour schemes a person can choose. `System` follows the operating
 * system's light or dark preference, including when it changes while the window
 * is open, and is what the application starts on until a person chooses.
 *
 * The choice belongs to the application, not to a repository: opening another
 * repository keeps it, and the main process keeps it across restarts.
 */
export const ThemeChoice = /* @__PURE__ */ Object.freeze({
  /** The light scheme, whatever the operating system prefers. */
  Light: 'light',
  /** The dark scheme, whatever the operating system prefers. */
  Dark: 'dark',
  /** Whichever of the two the operating system prefers. */
  System: 'system',
} as const);

/** One of the values of {@link ThemeChoice}. */
export type ThemeChoice = (typeof ThemeChoice)[keyof typeof ThemeChoice];

/** The colour scheme in force. */
export interface ThemeSetting {
  /** What the person chose, or `system` when they never chose. */
  readonly choice: ThemeChoice;
}

/** The colour scheme in force. */
export type ThemeChoiceResponse = Result<ThemeSetting>;

/** Apply `choice` to the whole application, and keep it for the next start. */
export interface ChooseThemeRequest {
  /** The scheme to apply. A value outside {@link ThemeChoice} changes nothing. */
  readonly choice: ThemeChoice;
}

/**
 * The colour scheme in force after the request: the one asked for, or the one
 * that stayed when the request named none of the three.
 */
export type ChooseThemeResponse = Result<ThemeSetting>;

/**
 * A choice the main process could not write for the next start, sent to the
 * window on {@link CHANNELS}`.unkeptChoice` so that it can say so: the choice
 * still applies until the application closes. It is a push, the only one, because
 * the failure happens after the reply that applied the choice may already have
 * been drawn. Each kind is sent at most once per run (`sayUnkept`,
 * `src/app/window.ts`).
 */
export interface UnkeptChoice {
  /** The choice in plain words, such as `theme choice` or `branch selection`. */
  readonly what: string;
  /** The absolute path of the file that could not be written. */
  readonly file: string;
}

/** Keep a repository's layout: `path` is the one it was opened by (`OpenRepositoryRequest.path`). */
export interface KeepDetailsLayoutRequest {
  readonly path: string;
  readonly layout: DetailsLayout;
}

/** The options of the Commit Details View in force. */
export type DetailsOptionsResponse = Result<DetailsOptions>;

/** The options of the graph in force (E01-M02-S01). */
export type GraphOptionsResponse = Result<GraphOptions>;

/** The layout kept, or why it was not. */
export type KeepDetailsLayoutResponse = Result<DetailsLayout>;
