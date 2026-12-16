import type {
  CommitDetails,
  DirectoryDiffOpened,
  FileDiff,
  Result,
  TagDetails,
  UncommittedDetails,
} from '../contracts/index';
import type {
  ArchiveQuery,
  ArchiveWritten,
  DetailsQuery,
  DirectoryDiffQuery,
  FileDiffQuery,
  PageRequest,
  ReaderDescription,
  RepositoryPage,
  RepositoryReader,
  TagDetailsQuery,
} from '../ports/index';
import type { FilePlace, FilePlaceQuery } from '../ports/repository-reader';

import { writeGitArchive } from './git-archive';
import { readGitDetails } from './git-details';
import { readGitDirectoryDiff } from './git-directory-diff';
import { readGitFileDiff } from './git-file-diff';
import { readGitFilePlace, readTopLevel } from './git-file-place';
import { discoverGit } from './git-executable';
import type { DiscoveryOptions, GitExecutable } from './git-executable';
import { readGitPage } from './git-page';
import { readGitTagDetails } from './git-tag-details';

/**
 * The `RepositoryReader` this application actually runs: the git command-line
 * interface, over a pipe.
 *
 * It is the only implementation of the port, and the port is what makes that
 * sentence removable: `core/` never names git, so the parsers are tested without
 * a repository and a second reader — a fake for the renderer's tests, a
 * different mechanism entirely — costs nothing here.
 *
 * Discovery is memoised on success and retried after a failure, because "git is
 * missing" is a state a user fixes while the application is open, and a cached
 * refusal is a restart the user should not need.
 */

/** How to build the reader. Everything is optional and defaults to this process. */
export interface GitReaderOptions {
  /** A git the user configured, tried before `PATH` and the install locations. */
  readonly configuredPath?: string | undefined;
  /** The platform to search as. Defaults to the one this process runs on. */
  readonly platform?: string | undefined;
  /** The environment to search in. Defaults to this process's own. */
  readonly environment?: NodeJS.ProcessEnv | undefined;
}

/** A reader that finds git for itself and reads pages with it. */
export function createGitRepositoryReader(options: GitReaderOptions = {}): RepositoryReader {
  const discovery: DiscoveryOptions = {
    configuredPath: options.configuredPath,
    platform: options.platform ?? process.platform,
    environment: options.environment ?? process.env,
  };
  let pending: Promise<Result<GitExecutable>> | null = null;

  const locate = (): Promise<Result<GitExecutable>> => {
    pending ??= discoverGit(discovery).then((found) => {
      if (!found.ok) {
        pending = null;
      }
      return found;
    });
    return pending;
  };

  /** Run `read` with the git found, or answer why there is none. */
  const withGit = async <T>(read: (git: string) => Promise<Result<T>>): Promise<Result<T>> => {
    const found = await locate();
    return found.ok ? read(found.value.path) : found;
  };

  return {
    describe: async (): Promise<Result<ReaderDescription>> => {
      const found = await locate();
      if (!found.ok) {
        return found;
      }
      return { ok: true, value: { program: found.value.path, version: found.value.version.text } };
    },
    readPage: (request: PageRequest): Promise<Result<RepositoryPage>> =>
      withGit((git) => readGitPage(git, request)),
    readDetails: (query: DetailsQuery): Promise<Result<CommitDetails | UncommittedDetails>> =>
      withGit((git) => readGitDetails(git, query)),
    readFilePlace: (query: FilePlaceQuery): Promise<Result<FilePlace>> =>
      withGit((git) => readGitFilePlace(git, query)),
    readFileDiff: (query: FileDiffQuery): Promise<Result<FileDiff>> =>
      withGit((git) => readGitFileDiff(git, query)),
    openDirectoryDiff: (query: DirectoryDiffQuery): Promise<Result<DirectoryDiffOpened>> =>
      withGit((git) => readGitDirectoryDiff(git, query)),
    readTagDetails: (query: TagDetailsQuery): Promise<Result<TagDetails>> =>
      withGit((git) => readGitTagDetails(git, query)),
    writeArchive: (query: ArchiveQuery): Promise<Result<ArchiveWritten>> =>
      withGit(async (git) => {
        const top = await readTopLevel(git, query.repositoryPath);
        return top.ok ? writeGitArchive(git, { ...query, repositoryPath: top.value }) : top;
      }),
  };
}
