/**
 * An annotated tag's details (E05-M01-S02): what the window shows of a tag
 * object, read in the utility process by the git adapter.
 *
 * Not exported by `./index.ts` yet: the wiring slice that carries it to the
 * window exports it with its channel.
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
