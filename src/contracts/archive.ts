import type { Result } from './result';

/**
 * Saving an archive of a branch or a tag (E05-M01-S04): what the window asks of the
 * main process, which is two requests, and the two decisions the page and the main
 * process make from a name alone.
 *
 * The window asks twice, because the person chooses where the file goes in the
 * system's save dialog, which only the main process can show, and only then can the
 * window name the running action. `CHANNELS.chooseArchiveFile` (`./ipc.ts`) carries an
 * {@link ArchiveRequest} and shows the dialog; `CHANNELS.writeArchive` carries an
 * {@link ArchiveWriteRequest} and writes the archive of the one pair the person chose.
 * Both are checked in the main process, because the page is not trusted.
 */

/** The prefixes of a full reference name an archive is written of. */
const REFERENCE_PREFIXES = ['refs/heads/', 'refs/remotes/', 'refs/tags/'];

/** The characters a file name cannot hold on some platform, each of which the default name replaces. */
const UNSAFE_IN_FILE_NAME = /[\\/:*?"<>|]/g;

/** Choose where the archive of one reference is saved. */
export interface ArchiveRequest {
  /** A full reference name, under `refs/heads/`, `refs/remotes/` or `refs/tags/`. */
  readonly reference: string;
}

/** Write the archive of one reference to a file the person chose. */
export interface ArchiveWriteRequest {
  readonly reference: string;
  /** The absolute path the person chose. */
  readonly output: string;
}

/** The file the person chose, or the file written. */
export interface ArchiveFile {
  readonly output: string;
}

/** The reply of both channels: the path, or why there is none. */
export type ArchiveFileResponse = Result<ArchiveFile>;

/** Whether `value` is a full reference name with something after its prefix. */
function isReference(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    REFERENCE_PREFIXES.some((prefix) => value.startsWith(prefix) && value.length > prefix.length)
  );
}

/**
 * The request `value` is, or `null` when it is not one: an object whose `reference` is a
 * full name under `refs/heads/`, `refs/remotes/` or `refs/tags/` with at least one
 * character after it. The answer is a new object holding `reference` alone.
 */
export function archiveRequestOf(value: unknown): ArchiveRequest | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const { reference } = value as { readonly reference?: unknown };
  return isReference(reference) ? { reference } : null;
}

/**
 * The request `value` is, or `null` when it is not one: a reference as
 * {@link archiveRequestOf} takes it and an `output` that is a string with at least one
 * character. The answer is a new object holding the two alone.
 */
export function archiveWriteRequestOf(value: unknown): ArchiveWriteRequest | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const { reference, output } = value as {
    readonly reference?: unknown;
    readonly output?: unknown;
  };
  return isReference(reference) && typeof output === 'string' && output !== ''
    ? { reference, output }
    : null;
}

/**
 * The name the save dialog proposes for the archive of `reference`, which
 * {@link archiveRequestOf} accepts: the name the label shows, each character a file name
 * cannot hold replaced by `-`, and `.tar`. The folder is left to the system.
 */
export function archiveFileNameOf(reference: string): string {
  const prefix = REFERENCE_PREFIXES.find((candidate) => reference.startsWith(candidate)) ?? '';
  return `${reference.slice(prefix.length).replace(UNSAFE_IN_FILE_NAME, '-')}.tar`;
}

/** The format of the file the person chose, by its extension without regard to case, or `null` for any other name. */
export function archiveFormatOf(path: string): 'tar' | 'zip' | null {
  const lower = path.toLowerCase();
  if (lower.endsWith('.zip')) {
    return 'zip';
  }
  return lower.endsWith('.tar') ? 'tar' : null;
}
