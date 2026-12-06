/**
 * The encodings a file's text can be read in (E04-M02-S07): the one set, in the
 * order the diff view's select lists it, and the check a value from outside passes.
 *
 * Each is a WHATWG label the platform's `TextDecoder` accepts, and each keeps the
 * bytes 0x0A and 0x00 out of every multi-byte character, so a line feed or a NUL
 * decodes as itself and git's line structure, the parser's prefixes and its binary
 * rule read the same after decoding (`src/adapters/text-encoding.spec.ts` holds it).
 * UTF-16 is not offered, because git calls such a file binary; `iso-8859-1` is not,
 * because the platform decodes it as `windows-1252`. A further encoding is one line
 * here once that property is checked. `S07-file-encoding.md` has the reasons.
 */

/** An encoding a file's text can be decoded with: a WHATWG label. */
export type FileEncoding =
  | 'utf-8'
  | 'windows-1252'
  | 'windows-1250'
  | 'windows-1251'
  | 'shift_jis'
  | 'gb18030'
  | 'big5'
  | 'euc-kr';

/** The eight encodings, in the order the select lists them. */
export const FILE_ENCODINGS: readonly FileEncoding[] = /* @__PURE__ */ Object.freeze([
  'utf-8',
  'windows-1252',
  'windows-1250',
  'windows-1251',
  'shift_jis',
  'gb18030',
  'big5',
  'euc-kr',
]);

/** The encoding of a repository that chose none. */
export const DEFAULT_FILE_ENCODING: FileEncoding = 'utf-8';

/** `value` when it is exactly one of the eight labels, else `null`. */
export function fileEncodingOf(value: unknown): FileEncoding | null {
  return FILE_ENCODINGS.find((encoding) => encoding === value) ?? null;
}
