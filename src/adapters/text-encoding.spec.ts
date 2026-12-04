import { describe, expect, it } from 'vitest';

import { FILE_ENCODINGS } from '../contracts/index';
import type { FileEncoding } from '../contracts/index';

import { createTextConverter } from './text-encoding';

/**
 * The conversion of a file's bytes to UTF-8 (E04-M02-S07), on its own: what the
 * default passes through, a character split across two chunks, the flush at the
 * end, and the property the eight encodings are offered for, held under this
 * project's own Electron utility process by `test/e2e/diff-view-encoding.spec.ts`.
 */

const decoder = new TextDecoder('utf-8');

/** What the converter of `encoding` answers for `chunks` pushed in turn and then ended, as text. */
function converted(encoding: FileEncoding, ...chunks: number[][]): string {
  const converter = createTextConverter(encoding);
  const parts = chunks.map((chunk) => converter.push(Uint8Array.from(chunk)));
  return [...parts, converter.end()].map((part) => decoder.decode(part)).join('');
}

/** Every way to cut `bytes` into two chunks, the cut included at either end. */
function cuts(bytes: number[]): [number[], number[]][] {
  return bytes.map((_, at) => [bytes.slice(0, at), bytes.slice(at)]);
}

describe('createTextConverter under utf-8', () => {
  it('hands back the very chunk it was given, and holds nothing at the end', () => {
    const converter = createTextConverter('utf-8');
    const chunk = Uint8Array.from([0xef, 0xbb, 0xbf, 0x61, 0xe3]);
    expect(converter.push(chunk)).toBe(chunk);
    expect(converter.end()).toHaveLength(0);
  });
});

describe('createTextConverter, across chunks', () => {
  it('reads a shift_jis two-byte character whole wherever the chunks are cut', () => {
    for (const [first, second] of cuts([0x61, 0x82, 0xa0, 0x0a])) {
      expect(converted('shift_jis', first, second), String(first.length)).toBe('aあ\n');
    }
  });

  it('reads a gb18030 four-byte character whole wherever the chunks are cut', () => {
    for (const [first, second] of cuts([0x61, 0x81, 0x30, 0x81, 0x30, 0x0a])) {
      expect(converted('gb18030', first, second), String(first.length)).toBe('a\u0080\n');
    }
  });

  it('reads a single-byte encoding the same whatever the cut', () => {
    expect(converted('windows-1252', [0x80, 0xe9], [0x0a])).toBe('€é\n');
    expect(converted('windows-1251', [0xcf, 0xf0], [0xe8, 0x0a])).toBe('При\n');
  });

  it('emits what it held at the end: a lead byte left alone is U+FFFD, and no line is lost', () => {
    expect(converted('shift_jis', [0x61, 0x0a, 0x62, 0x82])).toBe('a\nb�');
    const converter = createTextConverter('shift_jis');
    expect(decoder.decode(converter.push(Uint8Array.from([0x82])))).toBe('');
    expect(decoder.decode(converter.end())).toBe('�');
  });

  it('emits nothing at the end when nothing is held', () => {
    const converter = createTextConverter('big5');
    converter.push(Uint8Array.from([0x61, 0x0a]));
    expect(converter.end()).toHaveLength(0);
  });
});

/** The two-byte sequences, lead 0x80 and over then 0x0A or 0x00, of every encoding but gb18030's own. */
function twoBytes(): number[][] {
  return Array.from({ length: 128 }, (_, lead) =>
    [0x0a, 0x00].map((end) => [lead + 0x80, end]),
  ).flat();
}

/** gb18030's: a lead, a digit, then the end; and a lead, a digit, a lead, then the end. */
function fourBytes(): number[][] {
  const [leads, digits] = [
    Array.from({ length: 126 }, (_, at) => at + 0x81),
    Array.from({ length: 10 }, (_, at) => at + 0x30),
  ];
  return leads.flatMap((lead) =>
    digits.flatMap((digit) =>
      [0x0a, 0x00].flatMap((end) => [
        [lead, digit, end],
        ...leads.map((second) => [lead, digit, second, end]),
      ]),
    ),
  );
}

/** The encodings the property below is held for: the offered ones, read from the contract. */
const OFFERED: readonly string[] = FILE_ENCODINGS;

describe('the property the eight encodings are offered for', () => {
  it.each(OFFERED)('%s decodes a line feed or a NUL after any lead byte as itself', (encoding) => {
    const kind = encoding as FileEncoding;
    const sequences = [...twoBytes(), ...(kind === 'gb18030' ? fourBytes() : [])];
    for (const bytes of sequences) {
      const converter = createTextConverter(kind);
      const out = [converter.push(Uint8Array.from(bytes)), converter.end()];
      const last = out.flatMap((part) => [...part]).at(-1);
      if (last !== bytes.at(-1)) {
        throw new Error(`${encoding} ${bytes.map((byte) => byte.toString(16)).join(' ')}`);
      }
    }
  });
});
