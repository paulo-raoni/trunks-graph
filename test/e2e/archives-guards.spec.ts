import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';

import { FailureKind } from '../../src/contracts/index';

import { prepared, withWindow } from './context-menus-support';
import { removeOwnFixtures, withOwnProfile } from './support/fixtures';

/**
 * What the page may not do with the archive channels (E05-M01-S04), called from the page
 * itself as a page that was not the application's own would call them, and the window with
 * no repository open. The save dialog is replaced in the main process, as in `archives.spec.ts`.
 */

const SLOW_TEST_MS = 240_000;
const TOPIC = 'refs/heads/topic';

let folder = '';
test.beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'archives-guards-'));
});
test.afterEach(() => {
  removeOwnFixtures();
  rmSync(folder, { recursive: true, force: true });
});

/** The save dialog answers with `filePath`. */
async function answerSave(application: ElectronApplication, filePath: string): Promise<void> {
  await application.evaluate(({ dialog }, answer) => {
    (dialog as unknown as { showSaveDialog: () => Promise<unknown> }).showSaveDialog = () =>
      Promise.resolve({ canceled: false, filePath: answer });
  }, filePath);
}

interface Reply {
  readonly ok: boolean;
  readonly kind?: string;
  readonly message?: string;
}

/** Call a member of the bridge from the page, whatever the request. */
function call(
  page: Page,
  method: 'chooseArchiveFile' | 'writeArchive',
  request: unknown,
): Promise<Reply> {
  return page.evaluate(
    ([name, argument]) =>
      (
        globalThis as unknown as {
          gitGraphical: Record<string, (request: unknown) => Promise<Reply>>;
        }
      ).gitGraphical[name as string]?.(argument) as Promise<Reply>,
    [method, request] as const,
  );
}

test('the page writes only the one archive the person chose, and each choice once', async () => {
  test.setTimeout(SLOW_TEST_MS);
  const [chosen, other] = [join(folder, 'chosen.tar'), join(folder, 'other.tar')];
  await withWindow(prepared(), async (page, application) => {
    expect(await call(page, 'writeArchive', { reference: TOPIC, output: chosen })).toMatchObject({
      ok: false,
      kind: FailureKind.BadRequest,
    });
    await answerSave(application, chosen);
    expect(await call(page, 'chooseArchiveFile', { reference: TOPIC })).toEqual({
      ok: true,
      value: { output: chosen },
    });
    for (const request of [
      { reference: TOPIC, output: other },
      { reference: 'refs/tags/light', output: chosen },
      { reference: 'refs/notes/x', output: chosen },
      { reference: TOPIC },
    ]) {
      expect(await call(page, 'writeArchive', request)).toMatchObject({
        ok: false,
        kind: FailureKind.BadRequest,
      });
    }
    expect(await call(page, 'chooseArchiveFile', { reference: 'HEAD' })).toMatchObject({
      ok: false,
      kind: FailureKind.BadRequest,
    });
    expect([existsSync(chosen), existsSync(other)]).toEqual([false, false]);
    expect(await call(page, 'writeArchive', { reference: TOPIC, output: chosen })).toEqual({
      ok: true,
      value: { output: chosen },
    });
    expect(existsSync(chosen)).toBe(true);
    expect(await call(page, 'writeArchive', { reference: TOPIC, output: chosen })).toMatchObject({
      ok: false,
      kind: FailureKind.BadRequest,
    });
  });
});

test('with no repository open an archive is refused, and says so', async () => {
  test.setTimeout(SLOW_TEST_MS);
  const output = join(folder, 'topic.tar');
  await withOwnProfile({}, async (application) => {
    const page = await application.firstWindow();
    await page.waitForFunction(() => 'gitGraphical' in globalThis);
    await answerSave(application, output);
    expect(await call(page, 'chooseArchiveFile', { reference: TOPIC })).toMatchObject({ ok: true });
    const reply = await call(page, 'writeArchive', { reference: TOPIC, output });
    expect(reply).toMatchObject({ ok: false, kind: FailureKind.BadRequest });
    expect(reply.message).toMatch(/no repository is open/i);
    expect(existsSync(output)).toBe(false);
  });
});
