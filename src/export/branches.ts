import { refCount, refKindOf, refNameOf, RefKind } from '../contracts/index';
import type { Refs } from '../contracts/index';

/**
 * The names given to `--branches`, as the full reference names a selection holds.
 *
 * Every name has to be a branch the repository lists. git is run with
 * `--ignore-missing`, so it would say nothing of a name it cannot resolve, and it
 * may read a tag of that spelling in its place (`src/adapters/git-commands.ts`).
 */

/** The full names of the local and of the remote-tracking branches `refs` lists. */
function listed(refs: Refs): { local: Set<string>; remote: Set<string> } {
  const local = new Set<string>();
  const remote = new Set<string>();
  for (let ref = 0; ref < refCount(refs); ref += 1) {
    const kind = refKindOf(refs, ref);
    if (kind === RefKind.LocalHead) {
      local.add(refNameOf(refs, ref));
    } else if (kind === RefKind.RemoteBranch || kind === RefKind.RemoteSymbolicHead) {
      remote.add(refNameOf(refs, ref));
    }
  }
  return { local, remote };
}

/**
 * The full reference name of each of `names`: the local branch of that name, or
 * else the remote-tracking one.
 *
 * @throws Error naming the first name that is neither
 */
export function fullNames(names: readonly string[], refs: Refs): string[] {
  const { local, remote } = listed(refs);
  return names.map((name) => {
    if (local.has(name)) {
      return `refs/heads/${name}`;
    }
    if (remote.has(name)) {
      return `refs/remotes/${name}`;
    }
    throw new Error(`The clone has no branch named "${name}".`);
  });
}
