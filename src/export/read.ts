import { basename } from 'node:path';

import { readTopLevel } from '../adapters/git-file-place';
import { createGitRepositoryReader } from '../adapters/git-repository-reader';
import { checkedReader } from '../adapters/git-trust';
import { FailureKind } from '../contracts/index';
import type { BranchSelection, Failure, GraphPage, Result } from '../contracts/index';
import { createLayoutState } from '../core/layout/index';
import { addPage, createRowBlock, layoutReading } from '../core/page/index';
import type { RepositoryPage, RepositoryReader } from '../ports/index';

import { fullNames } from './branches';

/**
 * What a snapshot is made of, read from a clone through the git adapter. Every
 * read is checked against the settings the clone itself holds, and none of them
 * is accepted (`src/adapters/git-trust.ts`).
 */

/** What is read, as the command line says it. */
export interface ReadRequest {
  readonly clone: string;
  readonly maxCommits: number;
  readonly branches: readonly string[] | null;
  readonly name: string | null;
}

export interface Exported {
  readonly page: GraphPage;
  readonly name: string;
}

/** Why a read failed, as the person is told it: git's own message, unless the clone was refused. */
function saidOf(failure: Failure): string {
  if (failure.kind !== FailureKind.NeedsTrust) {
    return failure.message;
  }
  return (
    'The clone’s own settings name programs or files, so it was not read:\n' +
    `${failure.message}\n` +
    'A fresh clone of it can be exported, because git copies no settings into a clone.'
  );
}

function valueOf<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(saidOf(result));
  }
  return result.value;
}

/** Every branch, with remote-tracking branches and tags shown and stashes off. */
const EVERY_BRANCH: BranchSelection = {
  branches: null,
  showRemoteBranches: true,
  showTags: true,
  showStashes: false,
};

/** One page of the clone, of the branches asked for. */
async function readPage(reader: RepositoryReader, request: ReadRequest): Promise<RepositoryPage> {
  const { clone: repositoryPath, maxCommits: pageSize, branches } = request;
  if (branches === null) {
    return valueOf(await reader.readPage({ repositoryPath, pageSize, selection: EVERY_BRANCH }));
  }
  // A read of one commit lists every reference.
  const first = valueOf(
    await reader.readPage({ repositoryPath, pageSize: 1, selection: EVERY_BRANCH }),
  );
  const selection = { ...EVERY_BRANCH, branches: fullNames(branches, first.refs) };
  const read = valueOf(await reader.readPage({ repositoryPath, pageSize, selection }));
  // A branch deleted since it was looked up is one git skipped without a word.
  fullNames(branches, read.refs);
  return read;
}

/**
 * `read` laid out as one page, the working tree taken as clean before it is laid
 * out, so that no row says otherwise whatever the clone holds.
 */
function laidOut(read: RepositoryPage): GraphPage {
  const clean: RepositoryPage = {
    ...read,
    workingTree: {
      ...read.workingTree,
      hasChanges: false,
      changedFileCount: 0,
      untrackedFileCount: 0,
    },
  };
  const block = createRowBlock();
  return addPage(block, layoutReading(createLayoutState(), block, clean), clean);
}

/** The name of the clone's top folder. Not behind the check, so only for a clone that was read. */
async function folderName(reader: RepositoryReader, clone: string): Promise<string> {
  const { program } = valueOf(await reader.describe());
  return basename(valueOf(await readTopLevel(program, clone)));
}

/**
 * The page and the name of the snapshot `request` asks for.
 *
 * @throws Error saying why the clone could not be read
 */
export async function readExport(request: ReadRequest): Promise<Exported> {
  const reader = checkedReader(createGitRepositoryReader(), () => undefined);
  const page = laidOut(await readPage(reader, request));
  return { page, name: request.name ?? (await folderName(reader, request.clone)) };
}
