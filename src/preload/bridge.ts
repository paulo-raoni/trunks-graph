import { contextBridge, ipcRenderer } from 'electron';

import { BRIDGE_GLOBAL_NAME, CHANNELS, unkeptChoiceOf } from '../contracts/index';
import type {
  ApplicationInfoResponse,
  ArchiveFileResponse,
  ArchiveRequest,
  ArchiveWriteRequest,
  CancelOpenResponse,
  ChannelName,
  ChooseFolderResponse,
  ChooseThemeRequest,
  ChooseThemeResponse,
  CopyTextRequest,
  CopyTextResponse,
  DetailsOptions,
  DetailsOptionsResponse,
  DetailsRequest,
  DetailsResponse,
  DirectoryDiffRequest,
  DirectoryDiffResponse,
  FileActionRequest,
  FileActionResponse,
  FileDiffRequest,
  FileDiffResponse,
  GitGraphicalBridge,
  GraphOptions,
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
  TagDetailsRequest,
  TagDetailsResponse,
  ThemeChoiceResponse,
  UnkeptChoice,
} from '../contracts/index';

/**
 * Send one request over one channel.
 *
 * Deliberately not exported and deliberately not exposed: the renderer gets the
 * methods below and never this function, so it cannot name a channel of its
 * own. Every channel the page can reach is spelled out in `bridge`, which is the
 * allow-list.
 */
async function request<TResponse>(channel: ChannelName, payload?: unknown): Promise<TResponse> {
  const response: unknown = await ipcRenderer.invoke(channel, payload);
  return response as TResponse;
}

const bridge: GitGraphicalBridge = {
  startupRepository: (): Promise<StartupRepositoryResponse> =>
    request<StartupRepositoryResponse>(CHANNELS.startupRepository),
  openRepository: (openRequest: OpenRepositoryRequest): Promise<OpenRepositoryResponse> =>
    request<OpenRepositoryResponse>(CHANNELS.openRepository, openRequest),
  cancelOpen: (): Promise<CancelOpenResponse> => request<CancelOpenResponse>(CHANNELS.cancelOpen),
  chooseFolder: (): Promise<ChooseFolderResponse> =>
    request<ChooseFolderResponse>(CHANNELS.chooseFolder),
  loadMoreCommits: (loadRequest: LoadMoreCommitsRequest): Promise<LoadMoreCommitsResponse> =>
    request<LoadMoreCommitsResponse>(CHANNELS.loadMoreCommits, loadRequest),
  refresh: (refreshRequest: RefreshRequest): Promise<RefreshResponse> =>
    request<RefreshResponse>(CHANNELS.refresh, refreshRequest),
  commitDetails: (detailsRequest: DetailsRequest): Promise<DetailsResponse> =>
    request<DetailsResponse>(CHANNELS.commitDetails, detailsRequest),
  fileAction: (actionRequest: FileActionRequest): Promise<FileActionResponse> =>
    request<FileActionResponse>(CHANNELS.fileAction, actionRequest),
  fileDiff: (diffRequest: FileDiffRequest): Promise<FileDiffResponse> =>
    request<FileDiffResponse>(CHANNELS.fileDiff, diffRequest),
  directoryDiff: (directoryRequest: DirectoryDiffRequest): Promise<DirectoryDiffResponse> =>
    request<DirectoryDiffResponse>(CHANNELS.directoryDiff, directoryRequest),
  tagDetails: (tagRequest: TagDetailsRequest): Promise<TagDetailsResponse> =>
    request<TagDetailsResponse>(CHANNELS.tagDetails, tagRequest),
  chooseArchiveFile: (archiveRequest: ArchiveRequest): Promise<ArchiveFileResponse> =>
    request<ArchiveFileResponse>(CHANNELS.chooseArchiveFile, archiveRequest),
  writeArchive: (writeRequest: ArchiveWriteRequest): Promise<ArchiveFileResponse> =>
    request<ArchiveFileResponse>(CHANNELS.writeArchive, writeRequest),
  copyText: (copyRequest: CopyTextRequest): Promise<CopyTextResponse> =>
    request<CopyTextResponse>(CHANNELS.copyText, copyRequest),
  applicationInfo: (): Promise<ApplicationInfoResponse> =>
    request<ApplicationInfoResponse>(CHANNELS.applicationInfo),
  themeChoice: (): Promise<ThemeChoiceResponse> =>
    request<ThemeChoiceResponse>(CHANNELS.themeChoice),
  chooseTheme: (themeRequest: ChooseThemeRequest): Promise<ChooseThemeResponse> =>
    request<ChooseThemeResponse>(CHANNELS.chooseTheme, themeRequest),
  detailsOptions: (): Promise<DetailsOptionsResponse> =>
    request<DetailsOptionsResponse>(CHANNELS.detailsOptions),
  chooseDetailsOptions: (options: DetailsOptions): Promise<DetailsOptionsResponse> =>
    request<DetailsOptionsResponse>(CHANNELS.chooseDetailsOptions, options),
  graphOptions: (): Promise<GraphOptionsResponse> =>
    request<GraphOptionsResponse>(CHANNELS.graphOptions),
  chooseGraphOptions: (options: GraphOptions): Promise<GraphOptionsResponse> =>
    request<GraphOptionsResponse>(CHANNELS.chooseGraphOptions, options),
  keepDetailsLayout: (keepRequest: KeepDetailsLayoutRequest): Promise<KeepDetailsLayoutResponse> =>
    request<KeepDetailsLayoutResponse>(CHANNELS.keepDetailsLayout, keepRequest),
  // The page is handed the checked payload and never the event, whose `sender`
  // is this preload's `ipcRenderer`.
  unkeptChoice: (listener: (unkept: UnkeptChoice) => void): void => {
    ipcRenderer.on(CHANNELS.unkeptChoice, (_event: unknown, payload: unknown) => {
      const unkept = unkeptChoiceOf(payload);
      if (unkept !== null) {
        listener(unkept);
      }
    });
  },
};

contextBridge.exposeInMainWorld(BRIDGE_GLOBAL_NAME, bridge);
