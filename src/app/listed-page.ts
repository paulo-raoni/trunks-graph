import { entryAt } from '../contracts/column-read';
import { RefKind } from '../contracts/index';
import type { BranchSelection, Refs, Result } from '../contracts/index';
import type { RepositoryPage, RepositoryReader } from '../ports/index';

/**
 * A page read under a branch selection, of a log given only names the repository's
 * own reference listing names (moved out of `./repository-host.ts` by E04-M02-S11,
 * to make room there under the 300-line limit; its text is unchanged but for the
 * reader it is now given).
 */

/**
 * The full names of the branches `refs` lists, as a selection names them: every
 * local branch, and while they are shown every remote-tracking branch and
 * remote's HEAD — the entries the Branches dropdown offers (`branchEntries` of
 * `src/contracts/branch-menu.ts`). Read here from the columns themselves rather
 * than through that module, which this process's bundle does not carry: with it,
 * `npm run gates:size` measured `src/contracts/branch-menu.ts` and
 * `src/contracts/ref-list.ts` arriving in `repository.cjs`, 891 bytes the module
 * manifest refuses (E04-M01-S16, 2026-11-08).
 */
function listedBranches(refs: Refs, showRemoteBranches: boolean): Set<string> {
  const listed = new Set<string>();
  for (let ref = 0; ref < refs.count; ref += 1) {
    const kind = entryAt(refs.kind, ref);
    const name = refs.names.slice(
      entryAt(refs.nameOffsets, ref),
      entryAt(refs.nameOffsets, ref + 1),
    );
    if (kind === RefKind.LocalHead) {
      listed.add(`refs/heads/${name}`);
    } else if (
      showRemoteBranches &&
      (kind === RefKind.RemoteBranch || kind === RefKind.RemoteSymbolicHead)
    ) {
      listed.add(`refs/remotes/${name}`);
    }
  }
  return listed;
}

/**
 * Read a page of `repositoryPath` under `selection`, of a log given only names its
 * own reference listing names as a branch or a remote branch.
 *
 * A selected name that passes the adapter's checks can still read another
 * reference: git tries a name under `refs/tags/` among other places, so where the
 * branch `refs/heads/gone` was deleted while it was selected, a tag spelled
 * `refs/heads/gone` was read in its place (review round 01 of E04-M01, on git
 * 2.51.0). The listing a page is read with is what says which branches exist, and
 * it is read in the same request as the log, after it (`readGitPage` of
 * `src/adapters/git-page.ts`). So the page is read, and if its listing does not
 * name every selected name as a branch, it is read again under the names it does
 * name. Every read after the first drops at least one name, so there is at most
 * one read more than there are names, and the page answered is one whose own
 * listing names every name its log was given. A repository with every selected
 * branch present pays for one read, as before.
 *
 * The selection kept is the one asked for, never the narrowed one: a branch made
 * again under a deleted name is read again from the next page on.
 */
export async function readListed(
  reader: RepositoryReader,
  repositoryPath: string,
  pageSize: number,
  selection: BranchSelection,
): Promise<Result<RepositoryPage>> {
  let narrowed = selection;
  for (;;) {
    const read = await reader.readPage({ repositoryPath, pageSize, selection: narrowed });
    if (!read.ok || narrowed.branches === null) {
      return read;
    }
    const listed = listedBranches(read.value.refs, narrowed.showRemoteBranches);
    const branches = narrowed.branches.filter((name) => listed.has(name));
    if (branches.length === narrowed.branches.length) {
      return read;
    }
    narrowed = { ...narrowed, branches };
  }
}
