import { createHash } from 'node:crypto';
import type { ChildProcess } from 'node:child_process';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { _electron as electron, expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { removeDirectory } from '../fixtures/shared-store';
import { ended } from './support/fixtures';

/**
 * A file's text in another encoding, kept for the repository (E04-M02-S07): the select in
 * the diff view's head, the file read again under the encoding chosen, the choice kept
 * across a restart for that repository alone, a record written before the encodings, and
 * a line that holds markup drawn as written. The repositories are scratch ones this suite
 * builds and removes, with the bytes of files in `windows-1252` and `shift_jis`.
 *
 * It is also the proof that the platform decodes the encodings in the utility process the
 * application reads in: the unit suites run them under Node, which is not that process.
 */

test.describe.configure({ timeout: 300_000 });

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const [OPEN, SELECT] = ['.diff:not([hidden])', '.diff__encoding'];
const [WEST, EAST, SUBJECT] = ['w.txt', 'm.txt', 'encodings'];
const MARKUP = "<img src=x onerror=document.title='x'>";
const homes: string[] = [];
const children: ChildProcess[] = [];

test.afterAll(async () => {
  for (const child of children.splice(0)) await ended(child);
  for (const directory of homes.splice(0)) removeDirectory(directory);
});

/** A directory of this suite's own, removed after it. */
function scratch(): string {
  homes.push(mkdtempSync(join(tmpdir(), 'git-graphical-standalone-encoding-')));
  return homes.at(-1) ?? '';
}

/** Bytes: `windows-1252` for `café` and `€ ü`, and the shift_jis of `あい`. */
const [CAFE, EURO, N_TILDE, A_I] = [
  [0x63, 0x61, 0x66, 0xe9, 0x0a],
  [0x80, 0x20, 0xfc, 0x0a],
  [0xf1, 0x0a],
  [0x82, 0xa0, 0x82, 0xa2],
];

/** A repository whose last commit adds a `windows-1252` file, one more, and a `shift_jis` one. */
function build(): string {
  const directory = join(scratch(), 'repository');
  const git = (...args: string[]): void => {
    const identity = ['-c', 'user.name=Scratch', '-c', 'user.email=scratch@fixture.invalid'];
    const options = ['-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false'];
    execFileSync('git', ['-C', directory, ...identity, ...options, ...args]);
  };
  execFileSync('git', ['init', '--quiet', '--initial-branch=main', directory]);
  writeFileSync(join(directory, 'README'), 'first\n');
  git('add', '--', '.');
  git('commit', '--quiet', '-m', 'first');
  writeFileSync(join(directory, WEST), Uint8Array.from([...CAFE, ...EURO]));
  writeFileSync(join(directory, 'w2.txt'), Uint8Array.from(N_TILDE));
  writeFileSync(
    join(directory, EAST),
    Uint8Array.from([...A_I, 0x0a, ...Buffer.from(MARKUP), 0x0a]),
  );
  git('add', '--', '.');
  git('commit', '--quiet', '-m', SUBJECT);
  // The working copy of the first file has one more line, for the diff with the working file.
  writeFileSync(join(directory, WEST), Uint8Array.from([...CAFE, ...EURO, ...N_TILDE]));
  return directory;
}

const recordOf = (home: string, repository: string): string =>
  join(home, 'details-layouts', createHash('sha256').update(resolve(repository)).digest('hex'));

/** Launch on the profile `home` with `repository`, run `body`, close and require the process gone. */
async function withWindow(
  home: string,
  repository: string,
  body: (page: Page) => Promise<void>,
): Promise<void> {
  const application = await electron.launch({
    args: ['.', repository, `--user-data-dir=${home}`],
    cwd: repositoryRoot,
  });
  const child = application.process();
  children.push(child);
  try {
    const page = await application.firstWindow();
    await expect(page.locator('.row:not([hidden])').first()).toBeVisible({ timeout: 90_000 });
    await body(page);
  } finally {
    await application.close();
    expect(child.exitCode === null && !child.killed).toBe(false);
  }
}

/** The visible rows of the view, top to bottom, each as `old|new|sign|text`. */
function rowsOf(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const scope = globalThis as unknown as {
      document: { querySelectorAll: (at: string) => Iterable<unknown> };
    };
    type Row = {
      children: Iterable<{ textContent: string }>;
      getBoundingClientRect: () => { top: number };
    };
    const rows = [...scope.document.querySelectorAll('.diff__row:not([hidden])')] as Row[];
    return rows
      .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
      .map((row) => [...row.children].map((cell) => cell.textContent).join('|'));
  });
}

/** Open the commit's files as a list, and click `file`: the view opens on it, drawn. */
async function openFile(page: Page, file: string, subject = SUBJECT): Promise<void> {
  const row = page.locator('.row', { hasText: subject });
  if ((await page.locator('.row--open').count()) === 0) {
    await row.locator('.row__subject').click();
    await expect(page.locator('.details__info')).not.toHaveText('Loading…');
    await page.locator('.details:not([hidden]) button[title="File List View"]').click();
  }
  await clickFile(page, file);
}

async function clickFile(page: Page, file: string): Promise<void> {
  const name = page.locator('.files__row:not([hidden]) .files__name', { hasText: file }).first();
  await name.click();
  await drawn(page);
}

async function drawn(page: Page): Promise<void> {
  await expect(page.locator(OPEN)).toHaveCount(1);
  await expect(page.locator('.diff__message')).toBeHidden();
}

/** Choose the view `entry` of `file`'s menu. */
async function viewOf(page: Page, file: string, entry: string): Promise<void> {
  const name = page.locator('.files__row:not([hidden]) .files__name', { hasText: file }).first();
  await name.click({ button: 'right' });
  await page
    .locator('.files__menu:not([hidden]) > *', { hasText: new RegExp(`^${entry}$`) })
    .click();
  await drawn(page);
}

/** The record the main process kept for `repository`, as JSON, once it has one holding `encoding`. */
async function kept(home: string, repository: string, encoding: string): Promise<unknown> {
  let record: unknown = null;
  await expect
    .poll(() => {
      try {
        record = JSON.parse(readFileSync(recordOf(home, repository), 'utf8')) as unknown;
      } catch {
        record = null;
      }
      return (record as { encoding?: string } | null)?.encoding;
    })
    .toBe(encoding);
  return record;
}

const WEST_ROWS = ['|||@@ -0,0 +1,2 @@', '|1|+|café', '|2|+|€ ü'];

test('the select starts on UTF-8, rereads the same file under another encoding, and keeps it for the repository', async () => {
  const repository = build();
  const home = scratch();
  await withWindow(home, repository, async (page) => {
    await openFile(page, WEST);
    const select = page.getByRole('combobox', { name: 'Encoding' });
    await expect(select).toHaveValue('utf-8');
    await expect(select).toHaveAttribute('title', 'Encoding');
    expect(await select.locator('option').allTextContents()).toEqual([
      'UTF-8',
      'Western (Windows 1252)',
      'Central European (Windows 1250)',
      'Cyrillic (Windows 1251)',
      'Japanese (Shift JIS)',
      'Chinese Simplified (GB 18030)',
      'Chinese Traditional (Big5)',
      'Korean (EUC-KR)',
    ]);
    await expect.poll(async () => (await rowsOf(page)).join('\n')).toContain('�');
    await select.selectOption('windows-1252');
    await expect.poll(() => rowsOf(page)).toEqual(WEST_ROWS);
    // A key on the focused select is the select's: Escape does not close the view.
    await select.focus();
    await page.keyboard.press('Escape');
    await expect(page.locator(OPEN)).toHaveCount(1);
    // Another file, and each entry of a file's menu, are read under the same encoding.
    await clickFile(page, 'w2.txt');
    await expect(select).toHaveValue('windows-1252');
    await expect.poll(() => rowsOf(page)).toEqual(['|||@@ -0,0 +1,1 @@', '|1|+|ñ']);
    await viewOf(page, WEST, 'View File at This Revision');
    await expect.poll(() => rowsOf(page)).toEqual(['|1||café', '|2||€ ü']);
    await viewOf(page, WEST, 'View Diff with Working File');
    await expect
      .poll(() => rowsOf(page))
      .toEqual(['|||@@ -1,2 +1,3 @@', '1|1||café', '2|2||€ ü', '|3|+|ñ']);
  });
  expect(await kept(home, repository, 'windows-1252')).toMatchObject({ encoding: 'windows-1252' });
  // A second launch opens the repository under the encoding kept for it.
  await withWindow(home, repository, async (page) => {
    await openFile(page, WEST);
    await expect(page.locator(SELECT)).toHaveValue('windows-1252');
    await expect.poll(() => rowsOf(page)).toEqual(WEST_ROWS);
  });
  // A second repository, on the same profile, opens under UTF-8.
  const other = build();
  await withWindow(home, other, async (page) => {
    await openFile(page, WEST);
    await expect(page.locator(SELECT)).toHaveValue('utf-8');
    await expect.poll(async () => (await rowsOf(page)).join('\n')).toContain('�');
  });
});

test('a record written before the encodings keeps its height and opens under UTF-8', async () => {
  const repository = build();
  const home = scratch();
  mkdirSync(join(home, 'details-layouts'), { recursive: true });
  writeFileSync(recordOf(home, repository), '{ "height": 310, "divider": 0.4, "fileView": null }');
  await withWindow(home, repository, async (page) => {
    await openFile(page, WEST);
    await expect(page.locator(SELECT)).toHaveValue('utf-8');
    const area = await page.locator('.details:not([hidden])').boundingBox();
    expect(area?.height).toBe(310);
  });
});

test('a line that holds markup is drawn as written under a legacy encoding', async () => {
  const repository = build();
  await withWindow(scratch(), repository, async (page) => {
    await openFile(page, EAST);
    await page.locator(SELECT).selectOption('shift_jis');
    await expect
      .poll(() => rowsOf(page))
      .toEqual(['|||@@ -0,0 +1,2 @@', '|1|+|あい', `|2|+|${MARKUP}`]);
    expect(await page.locator('.diff img, .diff [onerror]').count()).toBe(0);
    expect(await page.locator('img').count()).toBe(0);
  });
});
