import { FailureKind } from '../../contracts/index';
import type { Result } from '../../contracts/index';
import type { TagDetails } from '../../contracts/tag-details';

import { decodeUtf8 } from './bytes';
import { createNulRecordReader, finishNulRecords, pushNulRecords } from './nul-records';
import type { NulRecordReader } from './nul-records';
import { rawDateOffsetMinutes, rawDateSeconds } from './raw-date';

/**
 * One annotated tag's details, from `git for-each-ref` asked for one reference
 * name (E05-M01-S02).
 *
 * **The format.** Every field ends with a NUL (`%00`), which no tag message can
 * hold and no reference name or object name does, so unlike the unit separator
 * of `./records.ts` it cannot be written into the message, which is read whole.
 * `for-each-ref` ends each record with a line feed after the last field's NUL,
 * so a record's first field, but the first record's, starts with one line feed,
 * and the output ends with one (measured with git 2.56.0, one scratch
 * repository). Fields are counted, not searched for: a record is
 * {@link FIELD_COUNT} fields.
 *
 * **Which atoms, and why none begins with an asterisk.** `%(object)` and
 * `%(type)` are read from the tag's own header: the commit it names and what kind
 * of object that is. An asterisk field peels one level at git 2.25 and the whole
 * chain at 2.56, so a tag of a tag would answer differently on the two.
 *
 * **The message.** `%(contents)` is the tag's whole message with the signature
 * block at its end, which `%(contents:signature)` is, so the signature is cut off
 * the end of the first by this module, and the message's own final line feed is
 * dropped.
 *
 * **Which record.** `for-each-ref` takes a pattern, and a pattern matches a
 * reference by a prefix up to a slash, so `refs/tags/a` also lists `refs/tags/a/b`.
 * Only the record whose reference name equals the name asked for counts.
 */
export const TAG_DETAILS_FORMAT =
  '%(refname)%00%(objecttype)%00%(objectname)%00%(object)%00%(type)%00%(taggername)%00%(taggeremail)%00%(taggerdate:raw)%00%(contents)%00%(contents:signature)%00';

/** Fields {@link TAG_DETAILS_FORMAT} asks for. */
const FIELD_COUNT = 10;

/** The fields of one record, in the order the format asks for them. */
type TagRecord = readonly [
  refname: Uint8Array,
  objectType: Uint8Array,
  objectName: Uint8Array,
  target: Uint8Array,
  targetType: Uint8Array,
  taggerName: Uint8Array,
  taggerEmail: Uint8Array,
  taggerDate: Uint8Array,
  contents: Uint8Array,
  signature: Uint8Array,
];

/** The line feed `for-each-ref` ends every record with. */
const LINE_FEED = 0x0a;

/** What `%(objecttype)` says for an annotated tag. */
const TAG_OBJECT = 'tag';

/** What `%(type)` says for a commit. */
const COMMIT_OBJECT = 'commit';

/** The prefix every name asked for has, and the details do not keep. */
const TAG_PREFIX = 'refs/tags/';

/** The parser's whole state. */
export interface TagDetailsParser {
  /** The reference name asked for, in full. */
  readonly asked: string;
  readonly records: NulRecordReader;
  /** The fields of the record in progress. */
  fields: Uint8Array[];
  /** The verdict on the record whose name is the one asked for, once it has been read. */
  verdict: Result<TagDetails> | null;
}

/** A parser for the output of one `for-each-ref` asked for `asked`, a full name under `refs/tags/`. */
export function createTagDetailsParser(asked: string): TagDetailsParser {
  return { asked, records: createNulRecordReader(), fields: [], verdict: null };
}

/** The text of `field`. */
function textOf(field: Uint8Array): string {
  return decodeUtf8(field, 0, field.length);
}

/** A refusal of this application's own, about the tag asked for. */
function refused(message: string): Result<never> {
  return { ok: false, kind: FailureKind.BadRequest, message };
}

/** The address without the angle brackets git writes around it. */
function withoutBrackets(email: string): string {
  const open = email.startsWith('<') ? 1 : 0;
  return email.slice(open, email.endsWith('>') ? email.length - 1 : email.length);
}

/** The message: the contents less the signature block at their end, less the final line feed. */
function messageOf(contents: string, signature: string): string {
  const unsigned = contents.endsWith(signature)
    ? contents.slice(0, contents.length - signature.length)
    : contents;
  return unsigned.endsWith('\n') ? unsigned.slice(0, unsigned.length - 1) : unsigned;
}

/**
 * The verdict on the record of the name asked for.
 *
 * @throws SyntaxError when the tagger's date is not a raw date
 */
function verdictOf(name: string, record: TagRecord): Result<TagDetails> {
  const [, objectType, objectName, target, targetType, taggerName, taggerEmail, date] = record;
  if (textOf(objectType) !== TAG_OBJECT) {
    return refused(`${name} is a lightweight tag: only an annotated tag has details.`);
  }
  const pointsAt = textOf(targetType);
  if (pointsAt !== COMMIT_OBJECT) {
    return refused(`${name} points at a ${pointsAt}, not at a commit.`);
  }
  return {
    ok: true,
    value: {
      name: name.slice(TAG_PREFIX.length),
      tagger:
        date.length === 0
          ? null
          : {
              name: textOf(taggerName),
              email: withoutBrackets(textOf(taggerEmail)),
              date: rawDateSeconds(date, 0, date.length),
              offsetMinutes: rawDateOffsetMinutes(date, 0, date.length),
            },
      message: messageOf(textOf(record[8]), textOf(record[9])),
      objectHash: textOf(objectName),
      commitHash: textOf(target),
    },
  };
}

/** Read one field, and the record it completes. */
function takeField(parser: TagDetailsParser, field: Uint8Array): void {
  const first = parser.fields.length === 0;
  const bytes = first && field[0] === LINE_FEED ? field.subarray(1) : field;
  if (first && bytes.length === 0) {
    return;
  }
  parser.fields.push(bytes);
  if (parser.fields.length < FIELD_COUNT) {
    return;
  }
  const record = parser.fields as unknown as TagRecord;
  parser.fields = [];
  if (textOf(record[0]) === parser.asked) {
    parser.verdict = verdictOf(parser.asked, record);
  }
}

/**
 * Feed one chunk of the output.
 *
 * @throws SyntaxError when the record of the name asked for holds a tagger date
 *   that is not a raw date
 */
export function pushTagDetails(parser: TagDetailsParser, chunk: Uint8Array): void {
  pushNulRecords(parser.records, chunk, (field) => {
    takeField(parser, field);
  });
}

/**
 * The details read, once the output has ended: those of the tag asked for, or a
 * refusal when the output held no record of that name, when its record was not an
 * annotated tag's, or when the tag points at anything but a commit; or a failure
 * of git's, when the output ended inside a record.
 */
export function finishTagDetails(parser: TagDetailsParser): Result<TagDetails> {
  finishNulRecords(parser.records, (field) => {
    takeField(parser, field);
  });
  if (parser.fields.length > 0) {
    return {
      ok: false,
      kind: FailureKind.GitFailed,
      message: `git's output ended inside a record, after ${String(parser.fields.length)} of its ${String(FIELD_COUNT)} fields.`,
    };
  }
  return parser.verdict ?? refused(`${parser.asked} names no tag of this repository.`);
}
