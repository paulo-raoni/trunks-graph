import { describe, expect, it } from 'vitest';

import { FailureKind } from '../../contracts/index';
import type { Result } from '../../contracts/index';
import type { TagDetails } from '../../contracts/tag-details';

import {
  createTagDetailsParser,
  finishTagDetails,
  pushTagDetails,
  TAG_DETAILS_FORMAT,
} from './tag-details';

/**
 * The output is written as `git for-each-ref --format=<TAG_DETAILS_FORMAT>` writes
 * it (measured with git 2.56.0, one scratch repository, read with `od -c`): every
 * field followed by a NUL, every record followed by a line feed.
 */

const NUL = '\u0000';
const RS = '\u001e';
const US = '\u001f';

const OBJECT = '1111111111111111111111111111111111111111';
const COMMIT = '2222222222222222222222222222222222222222';

/** The UTF-8 bytes of `text`. */
function utf8Of(text: string): number[] {
  const bytes: number[] = [];
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return bytes;
}

/** The fields of one record, each defaulting to an annotated tag of a commit. */
interface Fields {
  readonly refname?: string;
  readonly objectType?: string;
  readonly target?: string;
  readonly targetType?: string;
  readonly taggerName?: string;
  readonly taggerEmail?: string;
  readonly taggerDate?: string;
  readonly contents?: string;
  readonly signature?: string;
}

/** An annotated tag of a commit, with the message of {@link recordOf}'s default. */
const ANNOTATED: Required<Fields> = {
  refname: '',
  objectType: 'tag',
  target: COMMIT,
  targetType: 'commit',
  taggerName: 'Tag Er',
  taggerEmail: '<tagger@example.invalid>',
  taggerDate: '1700000000 +0530',
  contents: 'the subject\n\nthe body\n',
  signature: '',
};

/** One record as git writes it, without the line feed that ends it. */
function recordOf(refname: string, fields: Fields = {}): string {
  const one = { ...ANNOTATED, ...fields };
  return [
    fields.refname ?? refname,
    one.objectType,
    OBJECT,
    one.target,
    one.targetType,
    one.taggerName,
    one.taggerEmail,
    one.taggerDate,
    one.contents,
    one.signature,
    '',
  ].join(NUL);
}

/** The output of records, as `for-each-ref` ends each with a line feed. */
function outputOf(...records: string[]): string {
  return records.map((record) => `${record}\n`).join('');
}

/** The result read from `text`, cut into chunks of `size` bytes, for `asked`. */
function detailsOf(text: string, asked = 'refs/tags/v1.0', size = 4096): Result<TagDetails> {
  const bytes = utf8Of(text);
  const parser = createTagDetailsParser(asked);
  for (let at = 0; at < bytes.length; at += size) {
    pushTagDetails(parser, Uint8Array.from(bytes.slice(at, at + size)));
  }
  return finishTagDetails(parser);
}

/** The value of a success, or a thrown failure. */
function valueOf(result: Result<TagDetails>): TagDetails {
  if (!result.ok) {
    throw new Error(result.message);
  }
  return result.value;
}

/** The refusal of a failure, or a thrown success. */
function refusalOf(result: Result<TagDetails>): { kind: string; message: string } {
  if (result.ok) {
    throw new Error('the details were read');
  }
  return result;
}

describe('the format', () => {
  it('asks for ten fields, each ended by a NUL, and no field that peels with an asterisk', () => {
    expect(TAG_DETAILS_FORMAT.split('%00')).toHaveLength(11);
    expect(TAG_DETAILS_FORMAT).not.toContain('%(*');
    expect(TAG_DETAILS_FORMAT.endsWith('%00')).toBe(true);
  });
});

describe('the details of an annotated tag', () => {
  it('reads the name, the tagger, the message and the two object names', () => {
    const details = valueOf(detailsOf(outputOf(recordOf('refs/tags/v1.0'))));
    expect(details).toEqual({
      name: 'v1.0',
      tagger: {
        name: 'Tag Er',
        email: 'tagger@example.invalid',
        date: 1_700_000_000,
        offsetMinutes: 330,
      },
      message: 'the subject\n\nthe body',
      objectHash: OBJECT,
      commitHash: COMMIT,
    });
  });

  it('reads the same details whatever the size of the chunks, a byte at a time included', () => {
    const output = outputOf(recordOf('refs/tags/a/b'), recordOf('refs/tags/v1.0'));
    const whole = detailsOf(output);
    for (const size of [1, 2, 7, 64]) {
      expect(detailsOf(output, 'refs/tags/v1.0', size), String(size)).toEqual(whole);
    }
  });

  it('reads a negative offset and a date before 1970', () => {
    const details = valueOf(
      detailsOf(outputOf(recordOf('refs/tags/v1.0', { taggerDate: '-86400 -0745' }))),
    );
    expect(details.tagger).toMatchObject({ date: -86_400, offsetMinutes: -465 });
  });

  it('reads names and a message that are not ASCII', () => {
    const details = valueOf(
      detailsOf(
        outputOf(
          recordOf('refs/tags/v1.0', { taggerName: 'Añ Ç', contents: 'Réunion\n\nçà et là\n' }),
        ),
      ),
    );
    expect(details.tagger?.name).toBe('Añ Ç');
    expect(details.message).toBe('Réunion\n\nçà et là');
  });

  it('reads a message that holds the record and unit separators whole', () => {
    const contents = `a${RS}b${US}c\n\n${US}${US}${RS}d\n`;
    const details = valueOf(detailsOf(outputOf(recordOf('refs/tags/v1.0', { contents }))));
    expect(details.message).toBe(`a${RS}b${US}c\n\n${US}${US}${RS}d`);
  });
});

describe('the message of an annotated tag', () => {
  it('keeps every line break of the message, blank lines and carriage returns included, and drops only the final line feed', () => {
    const contents = 'one\r\n\n\n  two\n\n\n';
    const details = valueOf(detailsOf(outputOf(recordOf('refs/tags/v1.0', { contents }))));
    expect(details.message).toBe('one\r\n\n\n  two\n\n');
  });

  it('reads a message with no final line feed as it is, and an empty one as empty', () => {
    expect(
      valueOf(detailsOf(outputOf(recordOf('refs/tags/v1.0', { contents: 'no end' })))).message,
    ).toBe('no end');
    expect(valueOf(detailsOf(outputOf(recordOf('refs/tags/v1.0', { contents: '' })))).message).toBe(
      '',
    );
    expect(
      valueOf(detailsOf(outputOf(recordOf('refs/tags/v1.0', { contents: '\n' })))).message,
    ).toBe('');
  });

  it('cuts the signature block off the end of the message', () => {
    const signature = '-----BEGIN PGP SIGNATURE-----\n\niQEzBAAB\n-----END PGP SIGNATURE-----\n';
    const details = valueOf(
      detailsOf(
        outputOf(
          recordOf('refs/tags/v1.0', {
            contents: `signed subject\n\nbody\n${signature}`,
            signature,
          }),
        ),
      ),
    );
    expect(details.message).toBe('signed subject\n\nbody');
  });

  it('keeps the contents whole when the signature it was told of is not at their end', () => {
    const details = valueOf(
      detailsOf(
        outputOf(
          recordOf('refs/tags/v1.0', { contents: 'subject\n\nbody\n', signature: 'other\n' }),
        ),
      ),
    );
    expect(details.message).toBe('subject\n\nbody');
  });
});

describe('the tagger of an annotated tag', () => {
  it('has no tagger for a tag object with no tagger line', () => {
    const details = valueOf(
      detailsOf(
        outputOf(recordOf('refs/tags/v1.0', { taggerName: '', taggerEmail: '', taggerDate: '' })),
      ),
    );
    expect(details.tagger).toBeNull();
    expect(details.message).toBe('the subject\n\nthe body');
  });

  it('keeps an empty name of a tagger who has an address and a date', () => {
    const details = valueOf(detailsOf(outputOf(recordOf('refs/tags/v1.0', { taggerName: '' }))));
    expect(details.tagger?.name).toBe('');
  });

  it('takes the angle brackets off the address, each only where it is', () => {
    const emailOf = (taggerEmail: string): string | undefined =>
      valueOf(detailsOf(outputOf(recordOf('refs/tags/v1.0', { taggerEmail })))).tagger?.email;
    expect(emailOf('<a@b.invalid>')).toBe('a@b.invalid');
    expect(emailOf('<a@b.invalid')).toBe('a@b.invalid');
    expect(emailOf('a@b.invalid>')).toBe('a@b.invalid');
    expect(emailOf('a@b.invalid')).toBe('a@b.invalid');
    expect(emailOf('<>')).toBe('');
    expect(emailOf('<<a>>')).toBe('<a>');
  });

  it('refuses a tagger date that is not a raw date, as an error of the read', () => {
    expect(() =>
      detailsOf(outputOf(recordOf('refs/tags/v1.0', { taggerDate: 'yesterday' }))),
    ).toThrow(SyntaxError);
  });
});

describe('which record counts', () => {
  it('takes the record whose name equals the one asked for, before and after one below it', () => {
    const below = recordOf('refs/tags/v1.0/x', { contents: 'below\n', target: 'b'.repeat(40) });
    const own = recordOf('refs/tags/v1.0', { contents: 'own\n' });
    expect(valueOf(detailsOf(outputOf(below, own))).message).toBe('own');
    expect(valueOf(detailsOf(outputOf(own, below))).message).toBe('own');
    expect(valueOf(detailsOf(outputOf(below, own, below))).commitHash).toBe(COMMIT);
  });

  it('answers that no tag has the name when only a tag below it is listed, or nothing is', () => {
    const below = outputOf(recordOf('refs/tags/a/b'));
    const refused = refusalOf(detailsOf(below, 'refs/tags/a'));
    expect(refused.kind).toBe(FailureKind.BadRequest);
    expect(refused.message).toContain('refs/tags/a');
    expect(refused.message).toContain('no tag');
    expect(refusalOf(detailsOf('', 'refs/tags/a')).kind).toBe(FailureKind.BadRequest);
  });

  it('refuses a tag that is not a tag object, as a lightweight tag', () => {
    const refused = refusalOf(
      detailsOf(
        outputOf(
          recordOf('refs/tags/v1.0', {
            objectType: 'commit',
            target: '',
            targetType: '',
            taggerName: '',
            taggerEmail: '',
            taggerDate: '',
          }),
        ),
      ),
    );
    expect(refused.kind).toBe(FailureKind.BadRequest);
    expect(refused.message).toContain('refs/tags/v1.0');
    expect(refused.message).toContain('lightweight');
  });

  it('refuses a tag object that points at a tree, a blob or another tag, naming which', () => {
    for (const targetType of ['tree', 'blob', 'tag']) {
      const refused = refusalOf(detailsOf(outputOf(recordOf('refs/tags/v1.0', { targetType }))));
      expect(refused.kind, targetType).toBe(FailureKind.BadRequest);
      expect(refused.message, targetType).toContain(`points at a ${targetType}`);
      expect(refused.message, targetType).toContain('refs/tags/v1.0');
    }
  });

  it('reads the record of the name when a refused one comes first', () => {
    const lightweight = recordOf('refs/tags/v0', { objectType: 'commit' });
    const own = recordOf('refs/tags/v1.0');
    expect(valueOf(detailsOf(outputOf(lightweight, own))).name).toBe('v1.0');
  });
});

describe('the output', () => {
  it('ends inside a record: a failure of git, not a tag', () => {
    const whole = outputOf(recordOf('refs/tags/v1.0'));
    const cut = whole.slice(0, whole.indexOf(`${NUL}the subject`) + 1);
    const failed = refusalOf(detailsOf(cut));
    expect(failed.kind).toBe(FailureKind.GitFailed);
    expect(failed.message).toContain('8 of its 10 fields');
  });

  it('ends without its last NUL: a failure of git too, not a tag', () => {
    const whole = recordOf('refs/tags/v1.0');
    expect(refusalOf(detailsOf(whole.slice(0, whole.length - 1))).kind).toBe(FailureKind.GitFailed);
  });

  it('reads a last field that arrives without its NUL, as the record it completes', () => {
    const signature = '-----BEGIN PGP SIGNATURE-----\n-----END PGP SIGNATURE-----\n';
    const whole = recordOf('refs/tags/v1.0', { contents: `subject\n${signature}`, signature });
    const details = valueOf(detailsOf(whole.slice(0, whole.length - 1)));
    expect(details.message).toBe('subject');
  });

  it('reads a record that is the first of the output with no line feed before it', () => {
    expect(valueOf(detailsOf(`${recordOf('refs/tags/v1.0')}\n`)).name).toBe('v1.0');
  });
});
