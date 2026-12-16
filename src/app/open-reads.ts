import { commitWalk, FailureKind } from '../contracts/index';
import type {
  BranchSelection,
  CommitDetails,
  DetailsTarget,
  DirectoryDiffOpened,
  DirectoryDiffRequest,
  FileDiff,
  FileDiffRequest,
  Result,
  TagDetails,
  UncommittedDetails,
} from '../contracts/index';
import type { ArchiveFormat, ArchiveWritten, RepositoryReader } from '../ports/index';
import type { FilePlace } from '../ports/repository-reader';

import type { RepositoryRequest } from './repository-protocol';

/**
 * The questions that read the open repository without changing the state
 * (E05-M01-S04, moved out of `./repository-host.ts` unchanged, which needed the room
 * under the 300-line limit for the archive): a commit's details, where a file is, a
 * file's diff, a commit's changes in the diff tool, an annotated tag's details and the
 * writing of an archive.
 *
 * What is open is the host's, and is asked for at each question through
 * {@link OpenReads.current}: this module keeps nothing between calls.
 */

/** What a read needs to know of the repository that is open. */
export interface OpenState {
  /** The path the repository was opened by. */
  readonly path: string;
  /** Which open made this state. */
  readonly ticket: number;
  /** The branches the state is read under. */
  readonly selection: BranchSelection;
}

/** What the reads are made with. */
export interface OpenReads {
  readonly reader: RepositoryReader;
  /** The repository that is open now, or `null`. */
  readonly current: () => OpenState | null;
}

/** The kinds of question this module answers. */
export type ReadRequest = Extract<
  RepositoryRequest,
  { kind: 'details' | 'file-place' | 'file-diff' | 'directory-diff' | 'tag-details' | 'archive' }
>;

/** What an archive is told when no repository is open. */
const NO_REPOSITORY = 'No repository is open, so no archive can be written.';

/** A reply of this process, as it is awaited. */
type Reply<T> = Promise<Result<T>>;

/** A read of the repository a path opened. */
type Read<T> = (repositoryPath: string) => Reply<T>;

/** A failure of this process rather than of git. */
function failed(kind: FailureKind, message: string): Result<never> {
  return { ok: false, kind, message };
}

/**
 * Read with `read` from the repository the state holds, on request and never
 * otherwise: nothing an open, a refresh or a load more does reads what it reads.
 * `nothing` is answered when no repository is open, and the reply is dropped,
 * answered with `dropped`, if a different repository was opened while it was
 * read, so the window is never handed what it read of a folder it no longer
 * shows. A branch selection applied meanwhile does not drop it: it changes which
 * commits a page holds, not what a commit or a file is.
 */
async function readOpen<T>(
  reads: OpenReads,
  nothing: string,
  dropped: string,
  read: Read<T>,
): Reply<T> {
  const repository = reads.current();
  if (repository === null) {
    return failed(FailureKind.Cancelled, nothing);
  }
  const answer = await read(repository.path);
  if (reads.current()?.ticket !== repository.ticket) {
    return failed(FailureKind.Cancelled, dropped);
  }
  return answer;
}

/** Read the details of `target` in the open repository (`readOpen`). */
function details(
  reads: OpenReads,
  target: DetailsTarget,
): Reply<CommitDetails | UncommittedDetails> {
  return readOpen(
    reads,
    'No repository is open, so there are no details to read.',
    'Another repository was opened while these details were being read, so this reply was dropped.',
    (repositoryPath) =>
      reads.reader.readDetails({
        repositoryPath,
        target,
        useMailmap: commitWalk(reads.current()?.selection).useMailmap,
      }),
  );
}

/** Where a changed file is in the open repository (E04-M01-S10, `readOpen`). */
function filePlace(
  reads: OpenReads,
  target: DetailsTarget,
  path: string,
  follow: boolean,
): Reply<FilePlace> {
  return readOpen(
    reads,
    'No repository is open, so there is no file to find.',
    'Another repository was opened while this file was being found, so this reply was dropped.',
    (repositoryPath) => reads.reader.readFilePlace({ repositoryPath, target, path, follow }),
  );
}

/** One file's changes in the open repository (E04-M02-S04, `readOpen`). */
function fileDiff(reads: OpenReads, request: FileDiffRequest): Reply<FileDiff> {
  return readOpen(
    reads,
    'No repository is open, so there is no file to read.',
    'Another repository was opened while this file was being read, so this reply was dropped.',
    (repositoryPath) => reads.reader.readFileDiff({ ...request, repositoryPath }),
  );
}

/**
 * A commit's changes opened in the diff tool in the open repository (E04-M02-S11,
 * `readOpen`). The reply is dropped if a different repository was opened meanwhile,
 * although the tool may have started by then: it is not ended, and the window is
 * told only that its reply was dropped.
 */
function directoryDiff(
  reads: OpenReads,
  request: DirectoryDiffRequest,
): Reply<DirectoryDiffOpened> {
  return readOpen(
    reads,
    'No repository is open, so there are no changes to open in the diff tool.',
    'Another repository was opened while the diff tool was being started, so this reply was dropped.',
    (repositoryPath) => reads.reader.openDirectoryDiff({ ...request, repositoryPath }),
  );
}

/** An annotated tag's details in the open repository (E05-M01-S03, `readOpen`). */
function tagDetails(reads: OpenReads, name: string): Reply<TagDetails> {
  return readOpen(
    reads,
    'No repository is open, so there is no tag to read.',
    'Another repository was opened while this tag was being read, so this reply was dropped.',
    (repositoryPath) => reads.reader.readTagDetails({ repositoryPath, name: `refs/tags/${name}` }),
  );
}

/**
 * The archive of `reference` written to `output` from the open repository (E05-M01-S04).
 * With no repository open it is refused rather than cancelled, because a cancellation
 * shows the person nothing after they chose a file, and the refusal says why no file
 * appeared. The reply is dropped, as `readOpen` drops one, if a different repository was
 * opened while the archive was written; the file is not removed.
 */
function archive(
  reads: OpenReads,
  reference: string,
  format: ArchiveFormat,
  output: string,
): Reply<ArchiveWritten> {
  if (reads.current() === null) {
    return Promise.resolve(failed(FailureKind.BadRequest, NO_REPOSITORY));
  }
  return readOpen(
    reads,
    NO_REPOSITORY,
    'Another repository was opened while the archive was written, so this reply was dropped.',
    (repositoryPath) => reads.reader.writeArchive({ repositoryPath, reference, format, output }),
  );
}

/** The answer to a question that reads the open repository without changing the state. */
export async function answerRead(reads: OpenReads, request: ReadRequest): Promise<Result<unknown>> {
  if (request.kind === 'details') return details(reads, request.target);
  if (request.kind === 'file-place') {
    return filePlace(reads, request.target, request.path, request.follow);
  }
  if (request.kind === 'file-diff') return fileDiff(reads, request);
  if (request.kind === 'directory-diff') return directoryDiff(reads, request);
  if (request.kind === 'archive') {
    return archive(reads, request.reference, request.format, request.output);
  }
  // What is left, by the types, is the one kind that remains.
  return tagDetails(reads, request.name);
}
