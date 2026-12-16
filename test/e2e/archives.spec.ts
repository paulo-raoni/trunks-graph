import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';

import { choose, git, labelOf, prepared, withWindow } from './context-menus-support';
import { removeOwnFixtures } from './support/fixtures';

/**
 * Saving an archive from a branch's, a remote branch's and a tag's menu in the built
 * application (E05-M01-S04). The system's save dialog is replaced in the main process: the
 * handler looks `showSaveDialog` up on Electron's `dialog` at each call, and passes the
 * window first when it has one, so the replacement records its last argument, the options.
 * What the page may not do and the empty window are `archives-guards.spec.ts`'s; the
 * running dialog's keys are `archives-running.spec.ts`'s.
 */

const SLOW_TEST_MS = 240_000;
const DIALOG = '.dialog';
const ENTRY = 'Create Archive...';
const FAILURE = 'Unable to Create Archive';

let folder = '';
test.beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'archives-spec-'));
});
test.afterEach(() => {
  removeOwnFixtures();
  rmSync(folder, { recursive: true, force: true });
});

/** The save dialog answers with `filePath`, and `canceled` as given; every call's options are recorded. */
async function answerSave(
  application: ElectronApplication,
  filePath: string,
  canceled = false,
): Promise<void> {
  await application.evaluate(
    ({ dialog }, answer) => {
      const scope = globalThis as unknown as { saved?: unknown[] };
      scope.saved ??= [];
      const saved = scope.saved;
      (
        dialog as unknown as { showSaveDialog: (...args: unknown[]) => Promise<unknown> }
      ).showSaveDialog = (...args) => {
        saved.push(args.at(-1));
        return Promise.resolve(answer);
      };
    },
    { canceled, filePath },
  );
}

/** The options every save dialog was opened with, in order. */
function savedOf(application: ElectronApplication): Promise<unknown[]> {
  return application.evaluate(() => (globalThis as unknown as { saved?: unknown[] }).saved ?? []);
}

/** What `git archive` writes to standard output for `reference`, run from `top`. */
function archiveOf(top: string, format: string, reference: string): Buffer {
  return execFileSync('git', ['-C', top, 'archive', `--format=${format}`, reference], {
    maxBuffer: 64 * 1024 * 1024,
  });
}

/** Choose Create Archive... in the menu of the label named `name`. */
async function createArchive(page: Page, name: string): Promise<void> {
  await labelOf(page, name).locator('.ref__name').click({ button: 'right' });
  await choose(page, ENTRY);
}

/** Wait for the archive to be in place, which is the rename that ends the write, and for the dialog to be gone. */
async function expectWritten(page: Page, output: string): Promise<void> {
  await expect.poll(() => existsSync(output)).toBe(true);
  await expect(page.locator(DIALOG)).toBeHidden();
}

test('the archive of a branch, a remote branch and a tag is that reference tree, not HEAD', async () => {
  test.setTimeout(SLOW_TEST_MS);
  const repository = prepared();
  const head = git(repository, 'rev-parse', 'HEAD^{tree}');
  for (const reference of [
    'refs/heads/topic',
    'refs/remotes/origin/main',
    'refs/tags/v1-annotated',
  ]) {
    expect(git(repository, 'rev-parse', `${reference}^{tree}`), reference).not.toBe(head);
  }
  const cases = [
    ['topic', 'tar', 'refs/heads/topic'],
    ['v1-annotated', 'zip', 'refs/tags/v1-annotated'],
    ['origin/main', 'tar', 'refs/remotes/origin/main'],
  ] as const;
  await withWindow(repository, async (page, application) => {
    for (const [name, format, reference] of cases) {
      const output = join(folder, `${name.replace('/', '-')}.${format}`);
      await answerSave(application, output);
      await createArchive(page, name);
      await expectWritten(page, output);
      expect(readFileSync(output).equals(archiveOf(repository, format, reference)), name).toBe(
        true,
      );
    }
    expect(readdirSync(folder)).toHaveLength(3);
  });
});

test('a repository opened at a folder of its working tree is archived whole', async () => {
  test.setTimeout(SLOW_TEST_MS);
  const repository = prepared();
  const top = git(repository, 'rev-parse', '--show-toplevel');
  const output = join(folder, 'topic.tar');
  await withWindow(join(repository, 'deep'), async (page, application) => {
    await answerSave(application, output);
    await createArchive(page, 'topic');
    await expectWritten(page, output);
    expect(readFileSync(output).equals(archiveOf(top, 'tar', 'refs/heads/topic'))).toBe(true);
  });
});

test('the save dialog is titled, offers tar then zip and proposes the label name as a file name', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(prepared(), async (page, application) => {
    await answerSave(application, '', true);
    for (const [name, proposed] of [
      ['topic', 'topic.tar'],
      ['origin/main', 'origin-main.tar'],
      ['v1-annotated', 'v1-annotated.tar'],
    ] as const) {
      await createArchive(page, name);
      await expect.poll(async () => (await savedOf(application)).length).toBeGreaterThan(0);
      const options = (await savedOf(application)).at(-1) as { properties: string[] };
      expect(options).toMatchObject({
        title: 'Create Archive',
        defaultPath: proposed,
        filters: [
          { name: 'TAR Archive', extensions: ['tar'] },
          { name: 'ZIP Archive', extensions: ['zip'] },
        ],
      });
      expect(options.properties).toContain('showOverwriteConfirmation');
      await application.evaluate(() => {
        (globalThis as unknown as { saved: unknown[] }).saved.length = 0;
      });
    }
  });
});

test('a cancelled save dialog opens no dialog and writes no file', async () => {
  test.setTimeout(SLOW_TEST_MS);
  const kept = join(folder, 'kept.tar');
  await withWindow(prepared(), async (page, application) => {
    await answerSave(application, '', true);
    await createArchive(page, 'topic');
    await answerSave(application, join(folder, 'cancelled.tar'), true);
    await createArchive(page, 'topic');
    await expect.poll(async () => (await savedOf(application)).length).toBe(2);
    await answerSave(application, kept);
    await createArchive(page, 'topic');
    await expectWritten(page, kept);
    expect(readdirSync(folder)).toEqual(['kept.tar']);
  });
});

test('a file that is neither a .tar nor a .zip is refused in the dialog, and nothing is written', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(prepared(), async (page, application) => {
    await answerSave(application, join(folder, 'topic.txt'));
    await createArchive(page, 'topic');
    await expect(page.locator('.dialog__title')).toHaveText(FAILURE);
    await expect(page.locator('.dialog__text')).toHaveText(
      'An archive is saved as a .tar or a .zip file.',
    );
    expect(readdirSync(folder)).toEqual([]);
  });
});

test('the running action is named in the dialog while git writes, and the dialog is gone after', async () => {
  test.setTimeout(SLOW_TEST_MS);
  const output = join(folder, 'topic.zip');
  await withWindow(prepared(), async (page, application) => {
    await page.evaluate(() => {
      type Node = { textContent: string | null };
      const scope = globalThis as unknown as {
        titles: string[];
        document: { querySelector: (selector: string) => object | null };
        MutationObserver: new (listener: (records: { addedNodes: Node[] }[]) => void) => {
          observe: (target: object, options: object) => void;
        };
      };
      scope.titles = [];
      new scope.MutationObserver((records) => {
        for (const record of records) {
          for (const node of record.addedNodes) scope.titles.push(node.textContent ?? '');
        }
      }).observe(scope.document.querySelector('.dialog__title') ?? {}, { childList: true });
    });
    await answerSave(application, output);
    await createArchive(page, 'topic');
    await expectWritten(page, output);
    const titles = await page.evaluate(
      () => (globalThis as unknown as { titles: string[] }).titles,
    );
    expect(titles).toContain('Creating Archive');
    expect(titles).not.toContain(FAILURE);
  });
});

test('a failure of git is shown whole, and the output is left absent', async () => {
  test.setTimeout(SLOW_TEST_MS);
  const repository = prepared();
  git(repository, 'tag', 'gone', 'main~1');
  const output = join(folder, 'gone.tar');
  await withWindow(repository, async (page, application) => {
    await expect(labelOf(page, 'gone')).toBeVisible();
    git(repository, 'tag', '-d', 'gone');
    await answerSave(application, output);
    await createArchive(page, 'gone');
    await expect(page.locator('.dialog__title')).toHaveText(FAILURE);
    await expect(page.locator('.dialog__text')).toContainText('refs/tags/gone');
    expect(existsSync(output)).toBe(false);
    expect(readdirSync(folder)).toEqual([]);
  });
});
