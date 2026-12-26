import { FailureKind, readSnapshot } from '../contracts/index';
import type { Failure, Result, SnapshotRead } from '../contracts/index';

/**
 * Fetching one snapshot the build shipped and reading it. Each failure is said
 * in words a visitor can read, and a name that is not in the list never becomes
 * a request.
 */

/** What the browser's `fetch` answers, as far as it is read. */
export interface SnapshotReply {
  readonly ok: boolean;
  readonly status: number;
  readonly text: () => Promise<string>;
}

export type FetchSnapshot = (address: string) => Promise<SnapshotReply>;

export function refused(message: string): Failure {
  return { ok: false, kind: FailureKind.BadRequest, message };
}

/** The text at `snapshots/<name>.json`, relative to the page. */
async function textOf(name: string, fetchSnapshot: FetchSnapshot): Promise<Result<string>> {
  const failed = `The snapshot "${name}" could not be fetched`;
  try {
    const reply = await fetchSnapshot(`snapshots/${name}.json`);
    return reply.ok
      ? { ok: true, value: await reply.text() }
      : refused(`${failed}: the server answered ${String(reply.status)}.`);
  } catch {
    return refused(`${failed}: the server did not answer.`);
  }
}

export async function snapshotNamed(
  name: string,
  names: readonly string[],
  fetchSnapshot: FetchSnapshot,
): Promise<Result<SnapshotRead>> {
  if (!names.includes(name)) {
    return refused(`This demo has no snapshot named "${name}".`);
  }
  const text = await textOf(name, fetchSnapshot);
  if (!text.ok) {
    return text;
  }
  let value: unknown;
  try {
    value = JSON.parse(text.value);
  } catch {
    return refused(`The snapshot "${name}" is not JSON.`);
  }
  const read = readSnapshot(value);
  return read.ok ? read : refused(`The snapshot "${name}" could not be read: ${read.message}`);
}
