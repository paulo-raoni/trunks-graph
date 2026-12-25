import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { dialog } from 'electron';
import type { BrowserWindow, MessageBoxOptions } from 'electron';

import { FailureKind } from '../contracts/index';
import type { Result } from '../contracts/index';

import { writeRecord } from './selections';

/**
 * The question a repository's own settings raise, and the answers kept
 * (E02-M04-S01).
 *
 * **The main process asks, with a message box of the system**, so that the page
 * cannot answer for the person. *Don't open* is the default, and what Escape and
 * closing the box answer.
 *
 * **An answer of *Trust and open* is kept** by the path the repository was opened
 * by and the digest of the settings reported, one file a path in the folder
 * {@link FOLDER}, written as the branch selections are (`./selections.ts`). A
 * record that cannot be read is no answer, and one that cannot be written does not
 * stop the open: the question comes again next time.
 */

/** The folder the records are in, inside the user-data directory. */
const FOLDER = 'trusted-repositories';

/** A SHA-256 as it is written. */
const DIGEST = /^[0-9a-f]{64}$/;

/** The answers kept, by the path each repository was opened by. */
export interface TrustStore {
  /** The digest of the settings trusted at `path`, or `null`. */
  readonly read: (path: string) => string | null;
  /** Keep `digest` for `path`, and settle once it is on the disk or could not be. */
  readonly keep: (path: string, digest: string) => Promise<void>;
}

/** @param directory the application's user-data directory */
export function openTrustStore(directory: string): TrustStore {
  const folder = join(directory, FOLDER);
  const fileOf = (path: string): string =>
    join(folder, createHash('sha256').update(path).digest('hex'));
  return {
    read: (path): string | null => {
      try {
        const kept: unknown = JSON.parse(readFileSync(fileOf(path), 'utf8'));
        return typeof kept === 'string' && DIGEST.test(kept) ? kept : null;
      } catch {
        return null;
      }
    },
    keep: (path, digest): Promise<void> =>
      writeRecord(folder, fileOf(path), digest, 'trusted repository'),
  };
}

/** The digest of the message a refusal carries, as `../adapters/git-trust.ts` makes it. */
function digestOfSettings(message: string): string {
  return createHash('sha256').update(message).digest('hex');
}

/** The most settings the box lists, and the most characters of a line it shows. */
const LINES_SHOWN = 8;
const CHARACTERS_SHOWN = 120;
const FOLDER_SHOWN = 200;

/** `line`, cut to `limit` characters, saying how many more it had. */
function cut(line: string, limit: number): string {
  const characters = Array.from(line);
  return characters.length <= limit
    ? line
    : `${characters.slice(0, limit).join('')}… (cut: ${String(characters.length - limit)} more characters)`;
}

/** The settings as the box shows them, saying what it left out. */
function shown(settings: string): string {
  const lines = settings.split('\n');
  const listed = lines.slice(0, LINES_SHOWN).map((line) => cut(line, CHARACTERS_SHOWN));
  const left = lines.length - listed.length;
  return [
    ...listed,
    ...(left === 0 ? [] : [`… and ${String(left)} more settings, not shown.`]),
  ].join('\n');
}

/** The box that asks whether `path`, whose settings `settings` lists, is to be trusted. */
function question(path: string, settings: string): MessageBoxOptions {
  // A folder's name may hold a line break, which would write lines of its own into the box.
  const folder = cut(path.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '�'), FOLDER_SHOWN);
  return {
    type: 'warning',
    message: 'This repository can run programs on your computer',
    detail: [
      folder,
      'Its own settings name programs that git would run, or files outside the folder that git ' +
        'would use, while Trunks Graph reads it:',
      shown(settings),
      'Trust it only if you know where this folder came from.',
    ].join('\n\n'),
    buttons: ["Don't open", 'Trust and open'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  };
}

/** Ask the person, on `window`: whether they chose *Trust and open*. */
async function askToTrust(
  window: BrowserWindow | null,
  path: string,
  settings: string,
): Promise<boolean> {
  const options = question(path, settings);
  const answer =
    window === null
      ? await dialog.showMessageBox(options)
      : await dialog.showMessageBox(window, options);
  return answer.response === 1;
}

/** What an open answers when the person chose not to trust the repository. */
const NOT_TRUSTED = 'The repository was not opened.';

/** What an open answers when it was cancelled, or followed by another, over the question. */
const OVER = 'This open was cancelled, so its reply was dropped.';

/** What is needed to ask the person about an open. */
export interface Asker {
  readonly trust: TrustStore;
  /** The window the box belongs to, looked up when one is shown. */
  readonly windowOf: () => BrowserWindow | null;
}

/** The opens asked for and cancelled so far, each open numbered as it arrives. */
export interface Counted {
  readonly asked: number;
  readonly cancelled: number;
}

/**
 * Ask for the open numbered `number` with `ask`, and, when the repository's
 * settings need the person's trust, ask them, keep a yes and ask for the open again
 * (E02-M04-S01). The record is read at each open. An open cancelled, or followed by
 * another, while the box was up opens nothing; *Don't open* asks for nothing more,
 * so what was open stays as it was.
 */
export async function openTrusted<T>(
  { trust, windowOf }: Asker,
  opens: Counted,
  { path, number }: { readonly path: string; readonly number: number },
  ask: (digest: string | null) => Promise<Result<T>>,
): Promise<Result<T>> {
  const dropped = (message: string): Result<T> => ({
    ok: false,
    kind: FailureKind.Cancelled,
    message,
  });
  const over = (): boolean => number <= opens.cancelled || number !== opens.asked;
  const reply = await ask(trust.read(path));
  if (reply.ok || reply.kind !== FailureKind.NeedsTrust || number <= opens.cancelled) {
    return reply;
  }
  if (over()) {
    return dropped(OVER);
  }
  const trusted = await askToTrust(windowOf(), path, reply.message);
  if (over()) {
    return dropped(OVER);
  }
  if (!trusted) {
    return dropped(NOT_TRUSTED);
  }
  const digest = digestOfSettings(reply.message);
  await trust.keep(path, digest);
  return over() ? dropped(OVER) : ask(digest);
}
