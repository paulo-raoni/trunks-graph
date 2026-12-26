import { app, clipboard, dialog, ipcMain } from 'electron';
import type { BrowserWindow } from 'electron';

import {
  CHANNELS,
  copyTextRequestOf,
  directoryDiffRequestOf,
  FailureKind,
  fileDiffRequestOf,
  keptSelection,
  openingSelection,
  tagDetailsRequestOf,
} from '../contracts/index';
import type {
  ApplicationInfoResponse,
  CancelledOpen,
  CancelOpenResponse,
  ChooseFolderResponse,
  ChooseThemeRequest,
  ChooseThemeResponse,
  CommitDetails,
  CopyTextResponse,
  DetailsOptionsResponse,
  DetailsRequest,
  DetailsResponse,
  DetailsTarget,
  DirectoryDiffOpened,
  DirectoryDiffResponse,
  FileActionResponse,
  FileDiff,
  FileDiffResponse,
  GraphOptionsResponse,
  GraphPage,
  KeepDetailsLayoutRequest,
  KeepDetailsLayoutResponse,
  LoadMoreCommitsRequest,
  OpenRepositoryRequest,
  OpenRepositoryResponse,
  RefreshRequest,
  Result,
  StartupRepositoryResponse,
  TagDetails,
  TagDetailsResponse,
  ThemeChoiceResponse,
  UncommittedDetails,
} from '../contracts/index';
import type { ReaderDescription } from '../ports/index';

import { registerArchiveHandlers } from './archive-handler';
import type { DetailsStore } from './details-store';
import { fileAction } from './file-action-handler';
import type { GraphOptionsStore } from './graph-options-store';
import type { RepositoryClient } from './repository-client';
import type { SelectionStore } from './selections';
import type { ThemeStore } from './theme';
import { openTrusted } from './trust';
import type { TrustStore } from './trust';

/**
 * Every channel of `src/contracts/ipc.ts`, answered.
 *
 * This is the whole of what the main process does with a repository: it
 * forwards. Nine of the twenty-two channels it answers (counted by `ipcMain.handle`, twenty
 * in this file and two in `./archive-handler.ts`, and by `context.client.ask` in this file,
 * E05-M01-S04) are a message to the utility
 * process and its answer handed back, a commit's details among them, a
 * file's diff once its request is checked (`fileDiffRequestOf`, E04-M02-S04), and
 * the opening of a commit's changes in the diff tool configured for git once its
 * request is checked (`directoryDiffRequestOf`, E04-M02-S11), and the reading of an annotated tag's details
 * once its request is checked (`tagDetailsRequestOf`, E05-M01-S03); the
 * cancel of an open is such a message too, sent only once the open it cancels was
 * asked there (`registerOpenHandlers`, E07-M01-S06); another, the
 * file action, is such a message and then a write to the clipboard or a call to
 * the file manager, which only this process may make (`fileAction` below); one is a
 * write to the clipboard of a text the window chose, once the request is checked
 * (`copyTextRequestOf`, `copyText` below, E05-M01-S01); one is a
 * folder dialog, which only a process that owns a window can show; two are the archive's,
 * a save dialog and then the write of the one archive the person chose there, asked of the
 * utility process (`registerArchiveHandlers`, E05-M01-S04); one is a
 * string read off the command line at startup; two read and set the colour
 * scheme, which is the application's and not a repository's (`./theme.ts`); and
 * three read and keep the Commit Details View's options, the application's, and
 * each repository's layout, which the open's reply carries (`./details-store.ts`,
 * E04-M01-S12; two more read and keep the options of the graph, which
 * `registerGraphOptionsHandlers` registers, E01-M02-S01). A
 * request for details is forwarded unchecked, because the reader checks it
 * (`detailsTargetOf` of `src/contracts/commit-details.ts`). No git process is
 * started here, nothing is parsed here, and nothing here waits on anything but
 * another process's reply
 * or the write of a few bytes of settings, which is what
 * `docs/ADR-0002-architecture-and-performance.md` decision 2 requires of the
 * process that owns the window.
 *
 * A refresh is forwarded **whole**, the request spread into the question with its
 * `kind` written over it, rather than field by field: the branch selection it can
 * carry is the utility process's to read (`./repository-host.ts`).
 *
 * **The branch selection kept per repository** is this process's
 * (`./selections.ts`), because it is the one process every instance's windows
 * share nothing with but the disk. An open reads the record for its path, asks
 * for the page under it, and answers the page with the selection it was read
 * under; a refresh that applied a selection keeps that selection for the
 * repository last opened, once the utility process has answered it with a page,
 * so a selection overtaken by another is never kept. Which selection an open
 * reads under and whether a record is one are decided by
 * `src/contracts/kept-selection.ts`; nothing here decides them. Which kept
 * branches the repository still has is decided there too, and asked by the
 * renderer, which already reads the page's references for its list.
 *
 * The handlers are registered once, for the application rather than for a
 * window, because `ipcMain.handle` is keyed by channel and a second registration
 * of the same channel throws. The dialog therefore takes the window it should be
 * modal to as an argument rather than closing over one.
 */

/** What the folder chooser says at the top, and what its accept button reads. */
const CHOOSER_TITLE = 'Open Repository';
const CHOOSER_BUTTON = 'Open';

/** What a request to keep a layout is told when it is not one. */
const NOT_A_DETAILS_LAYOUT =
  'The request holds no path, or a layout this application does not write.';

/** What the renderer is told when the user dismissed the chooser. */
const DISMISSED = 'No folder was chosen.';

/** Everything the handlers need from the rest of the composition root. */
export interface HandlerContext {
  /** The seam to the process that reads repositories. */
  readonly client: RepositoryClient;
  /** The folder named on the command line, already absolute, or `null`. */
  readonly startupPath: string | null;
  /** The window a modal dialog belongs to, looked up when one is shown. */
  readonly windowOf: () => BrowserWindow | null;
  /** The colour scheme in force, already applied before the window was created. */
  readonly theme: ThemeStore;
  /** The branch selection kept for each repository. */
  readonly selections: SelectionStore;
  /** The settings each repository was trusted with (E02-M04-S01). */
  readonly trust: TrustStore;
  /** The Commit Details View's options and each repository's layout (E04-M01-S12). */
  readonly details: DetailsStore;
  /** The options of the graph, kept per person (E01-M02-S01). */
  readonly graphOptions: GraphOptionsStore;
}

/** Show the folder chooser and report what the user picked. */
async function chooseFolder(context: HandlerContext): Promise<ChooseFolderResponse> {
  const parent = context.windowOf();
  const options = {
    title: CHOOSER_TITLE,
    buttonLabel: CHOOSER_BUTTON,
    properties: ['openDirectory' as const],
  };
  const chosen =
    parent === null
      ? await dialog.showOpenDialog(options)
      : await dialog.showOpenDialog(parent, options);
  const path = chosen.filePaths[0];
  if (chosen.canceled || path === undefined) {
    return { ok: false, kind: FailureKind.Cancelled, message: DISMISSED };
  }
  return { ok: true, value: { path } };
}

/**
 * The versions this application is built on, including git's.
 *
 * git's is asked of the utility process, because that is where discovery lives
 * and the main process may not run git itself. A missing git is reported as
 * `null` rather than as a failure, which `src/contracts/ipc.ts` fixes as the
 * invariant of this reply: the window has to be able to say what it is running
 * on even when git is absent.
 */
async function applicationInfo(context: HandlerContext): Promise<ApplicationInfoResponse> {
  const described = await context.client.ask<ReaderDescription>({ kind: 'describe' });
  return {
    ok: true,
    value: {
      name: app.getName(),
      version: app.getVersion(),
      electron: process.versions.electron,
      chromium: process.versions.chrome,
      node: process.versions.node,
      git: described.ok ? described.value.version : null,
    },
  };
}

/** What a request to write the clipboard is told when it is not one. */
const NOT_A_TEXT = 'The request holds no text to put on the clipboard.';

/**
 * Put the text the window asked for on the clipboard (E05-M01-S01), checked first, because it
 * came from the page: a request that is not one is refused here and writes nothing. Which text
 * it is, is the window's (`copiedTextOf` of `src/contracts/context-menus.ts`).
 */
async function copyText(value: unknown): Promise<CopyTextResponse> {
  const request = copyTextRequestOf(value);
  if (request === null) {
    return { ok: false, kind: FailureKind.BadRequest, message: NOT_A_TEXT };
  }
  await clipboard.writeText(request.text);
  return { ok: true, value: { text: request.text } };
}

/** What a request to open a commit's changes in the diff tool is told when it is not one. */
const NOT_A_DIRECTORY_DIFF = 'The external diff tool opens the changes of a commit only.';

/**
 * Forward a request for a commit's changes in the diff tool, checked first, because
 * it came from the page: a request that is not one is refused here and asks the
 * utility process nothing, and the one forwarded holds `target` alone.
 */
async function directoryDiff(
  context: HandlerContext,
  value: unknown,
): Promise<DirectoryDiffResponse> {
  const request = directoryDiffRequestOf(value);
  if (request === null) {
    return { ok: false, kind: FailureKind.BadRequest, message: NOT_A_DIRECTORY_DIFF };
  }
  return context.client.ask<DirectoryDiffOpened>({ ...request, kind: 'directory-diff' });
}

/** What a request for a tag's details is told when it is not one. */
const NOT_A_TAG_REQUEST = 'The request names no tag whose details can be read.';

/**
 * Forward a request for an annotated tag's details, checked first, because it came from the
 * page: a request that is not one is refused here and asks the utility process nothing, and
 * the one forwarded holds `name` alone.
 */
async function tagDetails(context: HandlerContext, value: unknown): Promise<TagDetailsResponse> {
  const request = tagDetailsRequestOf(value);
  if (request === null) {
    return { ok: false, kind: FailureKind.BadRequest, message: NOT_A_TAG_REQUEST };
  }
  return context.client.ask<TagDetails>({ ...request, kind: 'tag-details' });
}

/** What the window is told when the open it asked for was cancelled before it answered. */
const OPEN_CANCELLED: OpenRepositoryResponse = {
  ok: false,
  kind: FailureKind.Cancelled,
  message: 'This open was cancelled, so its reply was dropped.',
};

/**
 * What this process knows of the opens asked of it, shared by the handlers of an
 * open, a cancel and a refresh.
 */
interface Opens {
  /**
   * The path of the repository opened last, which a selection a Refresh applies
   * is kept for. Set by an open that answered a page, which the utility process
   * answers only once that repository is the one it has open, and by a cancel,
   * to the repository the utility process has open after it.
   */
  opened: string;
  /** How many opens have been asked for; each is numbered as it arrives. */
  asked: number;
  /** Every open numbered up to this was cancelled. */
  cancelled: number;
  /** The number of the open last asked of the utility process. */
  posted: number;
}

/**
 * Register the open and its cancel (E07-M01-S06).
 *
 * An open is numbered the moment it arrives, before it waits on anything, and a
 * cancel cancels every open numbered so far. An open cancelled before it was
 * asked of the utility process is never asked, and one cancelled before its
 * reply came back answers {@link OPEN_CANCELLED} whatever the reply was. A cancel
 * is passed on to the utility process only once the open it cancels has been
 * asked there, so it arrives after that open on the same channel, which keeps
 * messages in order; and what the utility process says is open after it is the
 * repository a selection is kept for from then on.
 */
function registerOpenHandlers(context: HandlerContext, opens: Opens): void {
  ipcMain.handle(
    CHANNELS.openRepository,
    async (_event: unknown, request: OpenRepositoryRequest): Promise<OpenRepositoryResponse> => {
      opens.asked += 1;
      const number = opens.asked;
      const { path } = request;
      const kept = await context.selections.read(path);
      if (number <= opens.cancelled) {
        return OPEN_CANCELLED;
      }
      const selection = openingSelection(kept, request.showRemoteBranches);
      // Asks the person first, when the repository's settings need their trust.
      const reply = await openTrusted(context, opens, { path, number }, (trust) => {
        opens.posted = number;
        return context.client.ask<GraphPage>({ kind: 'open', path, selection, trust });
      });
      if (number <= opens.cancelled) {
        return OPEN_CANCELLED;
      }
      if (!reply.ok) {
        return reply;
      }
      opens.opened = path;
      // The layout is read at each open and answered with the page, so it is applied
      // in the same task as the page and no click can meet the defaults first.
      const detailsLayout = context.details.layout(path);
      return { ok: true, value: { ...reply.value, selection, detailsLayout } };
    },
  );

  ipcMain.handle(CHANNELS.cancelOpen, async (): Promise<CancelOpenResponse> => {
    opens.cancelled = opens.asked;
    if (opens.posted !== opens.asked) {
      return { ok: true, value: { path: opens.opened === '' ? null : opens.opened } };
    }
    const reply = await context.client.ask<CancelledOpen>({ kind: 'cancel-open' });
    if (reply.ok) {
      opens.opened = reply.value.path ?? '';
    }
    return reply;
  });
}

/** What a request for a file's diff is told when it is not one. */
const NOT_A_FILE_DIFF =
  'The request names no file of a commit or of the uncommitted changes whose diff can be read.';

/**
 * Forward a request for one file's diff, checked first, because it came from the
 * page: a request that is not one is refused here and asks the utility process
 * nothing, so no git process starts for it.
 */
async function fileDiff(context: HandlerContext, value: unknown): Promise<FileDiffResponse> {
  const request = fileDiffRequestOf(value);
  if (request === null) {
    return { ok: false, kind: FailureKind.BadRequest, message: NOT_A_FILE_DIFF };
  }
  return context.client.ask<FileDiff>({ ...request, kind: 'file-diff' });
}

/** Register the channels that open and read a repository. */
function registerRepositoryHandlers(context: HandlerContext): void {
  const opens: Opens = { opened: '', asked: 0, cancelled: 0, posted: 0 };
  registerOpenHandlers(context, opens);

  ipcMain.handle(CHANNELS.chooseFolder, (): Promise<ChooseFolderResponse> => chooseFolder(context));

  ipcMain.handle(
    CHANNELS.loadMoreCommits,
    (_event: unknown, request: LoadMoreCommitsRequest): Promise<Result<GraphPage>> =>
      context.client.ask<GraphPage>({ kind: 'load-more', count: request.count }),
  );

  ipcMain.handle(
    CHANNELS.commitDetails,
    (_event: unknown, request: DetailsRequest | undefined): Promise<DetailsResponse> =>
      context.client.ask<CommitDetails | UncommittedDetails>({
        kind: 'details',
        // Forwarded unchecked, because it came from the page and the reader checks it.
        target: request?.target as DetailsTarget,
      }),
  );

  ipcMain.handle(
    CHANNELS.fileAction,
    (_event: unknown, request: unknown): Promise<FileActionResponse> =>
      fileAction(context.client, request),
  );

  ipcMain.handle(
    CHANNELS.directoryDiff,
    (_event: unknown, request: unknown): Promise<DirectoryDiffResponse> =>
      directoryDiff(context, request),
  );

  ipcMain.handle(
    CHANNELS.tagDetails,
    (_event: unknown, request: unknown): Promise<TagDetailsResponse> =>
      tagDetails(context, request),
  );

  ipcMain.handle(
    CHANNELS.fileDiff,
    (_event: unknown, request: unknown): Promise<FileDiffResponse> => fileDiff(context, request),
  );

  ipcMain.handle(
    CHANNELS.refresh,
    async (_event: unknown, request: RefreshRequest): Promise<Result<GraphPage>> => {
      const reply = await context.client.ask<GraphPage>({ ...request, kind: 'refresh' });
      // Checked before it is written, because it came from the page.
      const selection = keptSelection(request.selection);
      if (reply.ok && selection !== null) {
        // Awaited, so the page under a selection is drawn only once the
        // selection is on the disk for the next open, in any instance.
        await context.selections.keep(opens.opened, selection);
      }
      return reply;
    },
  );
}

/** The two channels of the graph's options, the application's and not a repository's. */
function registerGraphOptionsHandlers(context: HandlerContext): void {
  ipcMain.handle(CHANNELS.graphOptions, (): GraphOptionsResponse => {
    return { ok: true, value: context.graphOptions.options() };
  });

  ipcMain.handle(
    CHANNELS.chooseGraphOptions,
    async (_event: unknown, request: unknown): Promise<GraphOptionsResponse> => {
      // Checked before it is written, because it came from the page.
      return { ok: true, value: await context.graphOptions.choose(request) };
    },
  );
}

/** Register every channel. Called once, before the first window is created. */
export function registerHandlers(context: HandlerContext): void {
  ipcMain.handle(CHANNELS.startupRepository, (): StartupRepositoryResponse => {
    return { ok: true, value: { path: context.startupPath } };
  });

  registerRepositoryHandlers(context);
  registerGraphOptionsHandlers(context);
  registerArchiveHandlers(context);

  ipcMain.handle(CHANNELS.applicationInfo, (): Promise<ApplicationInfoResponse> =>
    applicationInfo(context),
  );

  ipcMain.handle(
    CHANNELS.copyText,
    (_event: unknown, request: unknown): Promise<CopyTextResponse> => copyText(request),
  );

  ipcMain.handle(CHANNELS.themeChoice, (): ThemeChoiceResponse => {
    return { ok: true, value: { choice: context.theme.current() } };
  });

  ipcMain.handle(CHANNELS.detailsOptions, (): DetailsOptionsResponse => {
    return { ok: true, value: context.details.options() };
  });

  ipcMain.handle(
    CHANNELS.chooseDetailsOptions,
    async (_event: unknown, request: unknown): Promise<DetailsOptionsResponse> => {
      // Checked before it is written, because it came from the page.
      return { ok: true, value: await context.details.choose(request) };
    },
  );

  ipcMain.handle(
    CHANNELS.keepDetailsLayout,
    async (
      _event: unknown,
      request: Partial<KeepDetailsLayoutRequest> | undefined,
    ): Promise<KeepDetailsLayoutResponse> => {
      const kept = await context.details.keep(request?.path, request?.layout);
      return kept === null
        ? { ok: false, kind: FailureKind.BadRequest, message: NOT_A_DETAILS_LAYOUT }
        : { ok: true, value: kept };
    },
  );

  ipcMain.handle(
    CHANNELS.chooseTheme,
    async (
      _event: unknown,
      request: ChooseThemeRequest | undefined,
    ): Promise<ChooseThemeResponse> => {
      const choice = await context.theme.choose(request?.choice);
      return { ok: true, value: { choice } };
    },
  );
}
