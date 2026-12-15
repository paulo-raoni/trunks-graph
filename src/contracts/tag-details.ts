import type { Result } from './result';

/**
 * An annotated tag's details (E05-M01-S02): what the window shows of a tag
 * object, read in the utility process by the git adapter.
 *
 * Carried to the window by `CHANNELS.tagDetails` (`./ipc.ts`, E05-M01-S03), which asks for
 * one tag by its name and checks the request with {@link tagDetailsRequestOf}.
 */

/** Who made the tag object, as its `tagger` line says. */
export interface TagTagger {
  readonly name: string;
  /** The address, without the angle brackets git writes around it. */
  readonly email: string;
  /** The date, in seconds since the epoch. */
  readonly date: number;
  /** The offset from UTC the tagger was at, in minutes. */
  readonly offsetMinutes: number;
}

/** One annotated tag. */
export interface TagDetails {
  /** The tag's name as its label shows it, `v1.0`, without `refs/tags/`. */
  readonly name: string;
  /** `null` for a tag object with no tagger line, which git allows and old repositories hold. */
  readonly tagger: TagTagger | null;
  /** The tag's message, line breaks kept, without a signature block and without its final line feed. */
  readonly message: string;
  /** The tag object's full object name. */
  readonly objectHash: string;
  /** The full object name of the commit the tag points at. */
  readonly commitHash: string;
}

/** Read the details of the annotated tag named `name`. */
export interface TagDetailsRequest {
  /** The tag's name as its label shows it, without `refs/tags/`. */
  readonly name: string;
}

/** The tag's details, or why they could not be read. */
export type TagDetailsResponse = Result<TagDetails>;

/**
 * The request `value` is, or `null` when it is not one: an object whose `name` is
 * a string with at least one character. The answer is a new object holding `name`
 * alone, so a field the page added never travels on.
 */
export function tagDetailsRequestOf(value: unknown): TagDetailsRequest | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const { name } = value as { readonly name?: unknown };
  return typeof name === 'string' && name !== '' ? { name } : null;
}
