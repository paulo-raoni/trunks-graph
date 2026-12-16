import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';

import { CHANNELS } from '../../src/contracts/index';

import { choose, labelOf, ORDINARY, prepared, rowOf, withWindow } from './context-menus-support';
import { removeOwnFixtures } from './support/fixtures';

/**
 * The dialog that names a running archive (E05-M01-S04): held open by replacing the write
 * channel's handler in the main process with a reply this case releases. Its title and
 * lines, what Escape and Enter do to it, and that it closes once the write answers. What the
 * archive holds is `archives.spec.ts`'s.
 */

const SLOW_TEST_MS = 240_000;
const DIALOG = '.dialog';
const DETAILS = '.details';

let folder = '';
test.beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'archives-running-'));
});
test.afterEach(() => {
  removeOwnFixtures();
  rmSync(folder, { recursive: true, force: true });
});

/** The save dialog answers with `filePath`, and the write waits until `release` is called. */
async function holdWrite(application: ElectronApplication, filePath: string): Promise<void> {
  await application.evaluate(
    ({ dialog, ipcMain }, held) => {
      const scope = globalThis as unknown as { release?: () => void };
      (dialog as unknown as { showSaveDialog: () => Promise<unknown> }).showSaveDialog = () =>
        Promise.resolve({ canceled: false, filePath: held.filePath });
      ipcMain.removeHandler(held.channel);
      ipcMain.handle(
        held.channel,
        () =>
          new Promise((resolve) => {
            scope.release = (): void => {
              resolve({ ok: true, value: { output: held.filePath } });
            };
          }),
      );
    },
    { filePath, channel: CHANNELS.writeArchive },
  );
}

/** Let the held write answer. */
async function release(application: ElectronApplication): Promise<void> {
  await application.evaluate(() => {
    (globalThis as unknown as { release: () => void }).release();
  });
}

/** Open the Commit Details View of `ORDINARY` and wait until it has its files. */
async function openDetails(page: Page): Promise<void> {
  await rowOf(page, ORDINARY).locator('.row__subject').click();
  await expect(page.locator('.details__info')).not.toHaveText('Loading…');
}

test('the running dialog names the action, has no button, ignores Escape and Enter, and closes when released', async () => {
  test.setTimeout(SLOW_TEST_MS);
  const output = join(folder, 'topic.tar');
  await withWindow(prepared(), async (page, application) => {
    await openDetails(page);
    await holdWrite(application, output);
    await labelOf(page, 'topic').locator('.ref__name').click({ button: 'right' });
    await choose(page, 'Create Archive...');
    await expect(page.locator(DIALOG)).toBeVisible();
    await expect(page.locator('.dialog__title')).toHaveText('Creating Archive');
    await expect(page.locator('.dialog__line')).toHaveText(['Reference: topic', `File: ${output}`]);
    await expect(page.locator('.dialog__close')).toBeHidden();
    await expect(page.locator('.dialog__buttons')).toBeHidden();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Enter');
    await expect(page.locator(DIALOG)).toBeVisible();
    await expect(page.locator(DETAILS)).toBeVisible();
    await release(application);
    await expect(page.locator(DIALOG)).toBeHidden();
    await expect(page.locator(DETAILS)).toBeVisible();
  });
});

test('a dialog shown after the running one has its button again', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(prepared(), async (page, application) => {
    await holdWrite(application, join(folder, 'topic.tar'));
    await labelOf(page, 'topic').locator('.ref__name').click({ button: 'right' });
    await choose(page, 'Create Archive...');
    await expect(page.locator('.dialog__title')).toHaveText('Creating Archive');
    await release(application);
    await expect(page.locator(DIALOG)).toBeHidden();
    await labelOf(page, 'v1-annotated').locator('.ref__name').click({ button: 'right' });
    await choose(page, 'View Details...');
    await expect(page.locator('.dialog__close')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator(DIALOG)).toBeHidden();
  });
});
