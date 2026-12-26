import type { ChildProcess } from 'node:child_process';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, utimesSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { _electron as electron, expect } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';

import { ownFixture } from './fixtures';
import { ended, launchedOn, madeProfile, removeProfile } from './profile';

/**
 * What the cases of a repository that is asked about share (`../safe-opening.spec.ts`):
 * the repository whose clean filter writes a marker file, and the launch in which
 * no message box can reach a screen.
 *
 * **The dialog is replaced before the application's code is loaded.** A repository
 * named on the command line is asked about while the application starts, before a
 * case could replace anything in it. So each launch starts a small application
 * written here, which replaces `dialog.showMessageBox` with a recorder and only then
 * loads the built main process. A box is held until the case answers it.
 */

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

/** The application each launch starts: the recorder, then the built main process. */
const RECORDING_APPLICATION = `
const { app, dialog, session } = require('electron');
const { join } = require('node:path');
const root = process.env.SAFE_OPENING_APPLICATION;
const seen = { boxes: [], spelling: [] };
globalThis.safeOpening = seen;
dialog.showMessageBox = (...args) =>
  new Promise((settle) => {
    const options = args[args.length - 1];
    seen.boxes.push({
      owned: args.length === 2 && args[0] !== null,
      options,
      answer: (response) => settle({ response, checkboxChecked: false }),
      answered: false,
    });
  });
dialog.showMessageBoxSync = () => 0;
dialog.showErrorBox = () => {};
app.on('browser-window-created', () => {
  seen.spelling.push(session.defaultSession.getSpellCheckerLanguages());
});
app.setAppPath(root);
require(join(root, 'dist', 'main.cjs'));
`;

/** What one box asked. */
export interface Asked {
  readonly owned: boolean;
  readonly message: string;
  readonly detail: string;
  readonly buttons: readonly string[];
  readonly defaultId: number;
  readonly cancelId: number;
}

interface Box {
  owned: boolean;
  options: Omit<Asked, 'owned'>;
  answer: (response: number) => void;
  answered: boolean;
}

interface Seen {
  boxes: Box[];
  spelling: string[][];
}

/** The main button and the other, by their place in the box. */
export const DO_NOT_OPEN = 0;
export const TRUST = 1;

/** What a case keeps between its launches, all under one folder it removes. */
export interface Scratch {
  readonly folder: string;
  readonly profile: string;
  readonly env: Record<string, string>;
  /** The command a repository's setting names: it writes the marker and passes its input on. */
  readonly command: string;
  readonly ran: () => boolean;
  readonly clear: () => void;
  readonly remove: () => Promise<void>;
}

/** Make a case's folders, with the person's and the machine's git configuration hidden. */
export function scratchOf(): Scratch {
  const folder = mkdtempSync(join(tmpdir(), 'git-graphical-standalone-safe-opening-'));
  const profile = madeProfile(join(folder, 'profile'));
  const application = join(folder, 'application');
  mkdirSync(profile);
  mkdirSync(application);
  writeFileSync(join(application, 'main.js'), RECORDING_APPLICATION);
  writeFileSync(join(application, 'package.json'), '{"name":"trunks-graph","main":"main.js"}');
  const global = join(folder, 'global.gitconfig');
  writeFileSync(global, '');
  const marker = join(folder, 'ran');
  return {
    folder,
    profile,
    env: {
      ...(process.env as Record<string, string>),
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: global,
      SAFE_OPENING_APPLICATION: repositoryRoot,
      SAFE_OPENING_MARKER: marker.replaceAll('\\', '/'),
    },
    // Short whatever the temporary folder is called, so that the box shows it whole.
    command: 'echo ran >> "$SAFE_OPENING_MARKER"; cat',
    ran: () => existsSync(marker),
    clear: () => {
      rmSync(marker, { force: true });
    },
    remove: async () => {
      await removeProfile(profile);
      rmSync(folder, { recursive: true, force: true });
    },
  };
}

/**
 * Run git in `repository`, writing files with the line endings they were committed
 * with: the application reads with the machine's configuration hidden, so a checkout
 * that converted them under it would read as changed.
 */
export function git(repository: string, ...args: string[]): void {
  execFileSync('git', ['-C', repository, '-c', 'core.autocrlf=false', ...args], { stdio: 'pipe' });
}

/**
 * A repository whose own settings name a clean filter, `command`, for its one file,
 * which has another modification time than git recorded, so git would run it.
 */
export function filteredRepository(name: string, command: string): string {
  const repository = ownFixture(name, 'linear', 3);
  git(repository, 'config', 'filter.x.clean', command);
  mkdirSync(join(repository, '.git', 'info'), { recursive: true });
  writeFileSync(join(repository, '.git', 'info', 'attributes'), 'file.txt filter=x\n');
  changeTime(repository);
  return repository;
}

/** The seconds `changeTime` has handed out, so that no two of them are the same. */
let changes = 0;

/** Give the repository's file a modification time it has not had and the same bytes. */
export function changeTime(repository: string): void {
  changes += 1;
  const then = new Date(2001, 0, 1, 0, 0, changes);
  utimesSync(join(repository, 'file.txt'), then, then);
}

/**
 * Launch the application on the case's profile, naming `open` when given one, run
 * `body`, and require that every box it asked for was answered.
 */
export async function launched(
  made: Scratch,
  open: string | null,
  body: (application: ElectronApplication, page: Page) => Promise<void>,
): Promise<void> {
  const application = await electron.launch({
    args: [
      join(made.folder, 'application'),
      ...(open === null ? [] : [open]),
      `--user-data-dir=${made.profile}`,
    ],
    cwd: repositoryRoot,
    env: made.env,
  });
  const child: ChildProcess = application.process();
  launchedOn(made.profile, child);
  try {
    await body(application, await application.firstWindow());
    expect(await unanswered(application), 'a box nobody answered').toBe(0);
  } finally {
    await application.close();
    await ended(child);
  }
}

const unanswered = (application: ElectronApplication): Promise<number> =>
  application.evaluate(
    () =>
      (globalThis as unknown as { safeOpening: Seen }).safeOpening.boxes.filter(
        (box) => !box.answered,
      ).length,
  );

/** How many boxes the application has asked for since it started. */
export const boxesAsked = (application: ElectronApplication): Promise<number> =>
  application.evaluate(
    () => (globalThis as unknown as { safeOpening: Seen }).safeOpening.boxes.length,
  );

/** The spell-checker languages as each window was made. */
export const spellingAtEachWindow = (application: ElectronApplication): Promise<string[][]> =>
  application.evaluate(() => (globalThis as unknown as { safeOpening: Seen }).safeOpening.spelling);

/** Wait for a box that has not been answered, and say what it asks. */
export async function nextBox(application: ElectronApplication): Promise<Asked> {
  await expect.poll(() => unanswered(application), { message: 'no box was asked' }).toBe(1);
  return application.evaluate(() => {
    const box = (globalThis as unknown as { safeOpening: Seen }).safeOpening.boxes.find(
      (each) => !each.answered,
    );
    if (box === undefined) {
      throw new Error('no box to read');
    }
    const { message, detail, buttons, defaultId, cancelId } = box.options;
    return { owned: box.owned, message, detail, buttons, defaultId, cancelId };
  });
}

/** Press the button numbered `response` of the box that waits. */
export async function answer(application: ElectronApplication, response: number): Promise<void> {
  await application.evaluate((_electron, pressed) => {
    const box = (globalThis as unknown as { safeOpening: Seen }).safeOpening.boxes.find(
      (each) => !each.answered,
    );
    if (box === undefined) {
      throw new Error('no box to answer');
    }
    box.answered = true;
    box.answer(pressed);
  }, response);
}

/** Choose `folder` in the folder dialog, and press Open Repository. */
export async function choose(
  application: ElectronApplication,
  page: Page,
  folder: string,
): Promise<void> {
  await application.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [path] });
  }, folder);
  await page.locator('.bar__open').click();
}

/** The window shows `repository`'s newest commit, and no failure. */
export async function expectShown(page: Page, repository: string, newest: string): Promise<void> {
  await expect(page.locator('.bar__path')).toHaveText(repository);
  await expect(page.locator('.row:not([hidden])').first()).toContainText(newest);
  await expect(page.locator('.failure')).toBeHidden();
  await expect(page.locator('.opening')).toBeHidden();
}
