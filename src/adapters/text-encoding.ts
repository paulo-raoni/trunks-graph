/**
 * Bytes of one encoding turned into UTF-8 bytes, a chunk at a time (E04-M02-S07).
 *
 * The parser of `src/core/parse/file-diff.ts` reads UTF-8 and may not reach the
 * platform's `TextDecoder` (`src/core/parse/bytes.ts`), so a file in another
 * encoding is converted here, before it is pushed. The platform decodes the eight
 * `FileEncoding`s with the bytes 0x0A and 0x00 never part of a character, so git's
 * lines, the parser's prefixes and its NUL rule read the same after the conversion.
 *
 * **`utf-8` is passed through untouched**, the very chunk it was given, so a read
 * under the default is byte for byte what it was before the encodings: a conversion
 * through `TextDecoder('utf-8')` would strip a leading byte-order mark, which
 * `decodeUtf8` keeps. Any other encoding is decoded with `{ stream: true }`, so a
 * character split across two chunks is whole, and `end` flushes one left half.
 */
import type { FileEncoding } from '../contracts/index';

/** A conversion in progress: `push` each chunk read, then `end` once the read is over. */
export interface TextConverter {
  /** The UTF-8 bytes of the characters `chunk` completed. */
  push(chunk: Uint8Array): Uint8Array;
  /** The UTF-8 bytes of what was held back: U+FFFD for a character left half. */
  end(): Uint8Array;
}

const NOTHING = new Uint8Array(0);

/** A conversion from `encoding`, with nothing held yet. */
export function createTextConverter(encoding: FileEncoding): TextConverter {
  if (encoding === 'utf-8') {
    return { push: (chunk) => chunk, end: () => NOTHING };
  }
  const decoder = new TextDecoder(encoding);
  const encoder = new TextEncoder();
  return {
    push: (chunk) => encoder.encode(decoder.decode(chunk, { stream: true })),
    end: () => encoder.encode(decoder.decode()),
  };
}
