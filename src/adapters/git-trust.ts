import { createHash } from 'node:crypto';

import { FailureKind } from '../contracts/index';
import type { Failure, Result } from '../contracts/index';
import type { ListedSetting } from '../core/trust/asked-settings';
import type { RepositoryReader } from '../ports/index';

import { repositoryProbeArgs } from './git-commands';
import { runGit } from './git-process';
import { readAskedSettings } from './git-settings';

/**
 * A reader that reads a repository only when the person has answered for the
 * settings it holds (E02-M04-S01).
 *
 * {@link checkedReader} stands around the reader, so that every read of a
 * repository is checked just before it runs: the object it returns is a
 * `RepositoryReader` written out member by member, so a read added to the port
 * does not compile until it is written here too. A check is not remembered between
 * reads, so a setting added while a repository is open refuses the next read.
 *
 * **What is accepted is exactly what was reported.** A refusal's message lists the
 * settings, one a line, and the answer is kept as the SHA-256 of that whole
 * message. The text is one-to-one with the list: two lists never read the same.
 */

/** A character that would change how the text around it is shown, or end its line. */
const HIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;

/** A key made of these alone is printed as it is; any other is quoted. */
const PLAIN_KEY = /^[A-Za-z0-9._/:-]*$/;

/** How many bytes the UTF-8 sequence that begins with `lead` takes. */
function sequenceLength(lead: number): number {
  if (lead < 0xc0) {
    return 1;
  }
  if (lead < 0xe0) {
    return 2;
  }
  return lead < 0xf0 ? 3 : 4;
}

const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/** The character the bytes of `sequence` are, or `null` when they are not UTF-8. */
function characterOf(sequence: Uint8Array): string | null {
  try {
    return decoder.decode(sequence);
  } catch {
    return null;
  }
}

/** One character as it is printed: a backslash and a hidden one escaped. */
function printedCharacter(character: string, quoted: boolean): string {
  if (character === '\\' || (quoted && character === '"')) {
    return `\\${character}`;
  }
  return HIDDEN.test(character)
    ? `\\u{${(character.codePointAt(0) ?? 0).toString(16)}}`
    : character;
}

/**
 * The text of `raw`, whose every character is one byte, read as UTF-8: a byte that
 * is not is written `\xHH`, never replaced.
 */
function printedText(raw: string, quoted = false): string {
  const bytes = Buffer.from(raw, 'latin1');
  let text = '';
  for (let at = 0; at < bytes.length;) {
    const length = sequenceLength(bytes[at] ?? 0);
    const character = characterOf(bytes.subarray(at, at + length));
    if (character === null) {
      text += `\\x${(bytes[at] ?? 0).toString(16).padStart(2, '0')}`;
      at += 1;
    } else {
      text += printedCharacter(character, quoted);
      at += length;
    }
  }
  return text;
}

/** One setting on one line: `key = value`, or the key alone when it has no value. */
function lineOf({ key, value }: ListedSetting): string {
  const name = PLAIN_KEY.test(key) ? key : `"${printedText(key, true)}"`;
  return value === null ? name : `${name} = ${printedText(value)}`;
}

/** The message a refusal carries: the settings, one a line. */
export function settingsText(settings: readonly ListedSetting[]): string {
  return settings.map(lineOf).join('\n');
}

/** What an accepted answer is kept as: the digest of the message that was reported. */
export function digestOf(message: string): string {
  return createHash('sha256').update(message).digest('hex');
}

/**
 * Why `repositoryPath` is not to be read, or `null` when it is. `notOpened` is the
 * kind a failure of the probe is given, as the read asked for would give it.
 */
async function refusalOf(
  reader: RepositoryReader,
  repositoryPath: string,
  accepted: string | undefined,
  notOpened: FailureKind,
): Promise<Failure | null> {
  const found = await reader.describe();
  if (!found.ok) {
    return found;
  }
  const executable = found.value.program;
  const asked = await readAskedSettings(executable, repositoryPath);
  if (!asked.ok) {
    // The settings could not be read, so the read never runs. The probe alone says
    // why, because `config` hides git's advice about a folder of another owner.
    const probe = await runGit({ executable, args: repositoryProbeArgs(repositoryPath) });
    if (probe.ok) {
      return asked;
    }
    return probe.kind === FailureKind.GitFailed ? { ...probe, kind: notOpened } : probe;
  }
  if (asked.value.length === 0) {
    return null;
  }
  const message = settingsText(asked.value);
  return digestOf(message) === accepted
    ? null
    : { ok: false, kind: FailureKind.NeedsTrust, message };
}

/**
 * `reader`, with every read of a repository refused unless its settings are none
 * that are asked about, or the ones `acceptedFor` its path answers the digest of.
 */
export function checkedReader(
  reader: RepositoryReader,
  acceptedFor: (repositoryPath: string) => string | undefined,
): RepositoryReader {
  const checked = async <T>(
    repositoryPath: string,
    read: () => Promise<Result<T>>,
    notOpened: FailureKind = FailureKind.GitFailed,
  ): Promise<Result<T>> => {
    const accepted = acceptedFor(repositoryPath);
    return (await refusalOf(reader, repositoryPath, accepted, notOpened)) ?? read();
  };

  return {
    describe: () => reader.describe(),
    readPage: (request) =>
      checked(request.repositoryPath, () => reader.readPage(request), FailureKind.NotARepository),
    readDetails: (query) => checked(query.repositoryPath, () => reader.readDetails(query)),
    readFilePlace: (query) => checked(query.repositoryPath, () => reader.readFilePlace(query)),
    readFileDiff: (query) => checked(query.repositoryPath, () => reader.readFileDiff(query)),
    openDirectoryDiff: (query) =>
      checked(query.repositoryPath, () => reader.openDirectoryDiff(query)),
    readTagDetails: (query) => checked(query.repositoryPath, () => reader.readTagDetails(query)),
    writeArchive: (query) => checked(query.repositoryPath, () => reader.writeArchive(query)),
  };
}
