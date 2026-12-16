import { chmodSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { choose, git, hashOf, labelOf, prepared, withWindow } from './context-menus-support';
import { removeOwnFixtures } from './support/fixtures';

/**
 * The annotated tag's details in the built application (E05-M01-S03): the dialog's
 * title, lines and message, each compared with what git says of the tag, and a failure
 * shown whole. How the dialog closes and its keys are `tag-details-keys.spec.ts`'s.
 */

const SLOW_TEST_MS = 240_000;
const DIALOG = '.dialog';
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

test.afterEach(removeOwnFixtures);

/** `prepared()` and a second annotated tag, on another commit, whose message has a body. */
function withBodiedTag(): string {
  const repository = prepared();
  git(
    repository,
    'tag',
    '-a',
    'v2-detailed',
    '-m',
    'Subject line',
    '-m',
    'Body one\nBody two',
    'main~1',
  );
  return repository;
}

/** Open the dialog of the annotated tag `name` from its menu. */
async function openDetails(page: Page, name: string): Promise<void> {
  await labelOf(page, name).locator('.ref__name').click({ button: 'right' });
  await choose(page, 'View Details...');
  await expect(page.locator(DIALOG)).toBeVisible();
}

/** The date a tagger line spells in the Commit Details View's form, from its seconds and offset. */
function dateOf(seconds: number, offset: string): string {
  const sign = offset.startsWith('-') ? -1 : 1;
  const minutes = sign * (Number(offset.slice(1, 3)) * 60 + Number(offset.slice(3, 5)));
  const at = new Date((seconds + minutes * 60) * 1000);
  const two = (value: number): string => String(value).padStart(2, '0');
  const clock = `${two(at.getUTCHours())}:${two(at.getUTCMinutes())}:${two(at.getUTCSeconds())}`;
  const day = `${DAYS[at.getUTCDay()] ?? ''} ${MONTHS[at.getUTCMonth()] ?? ''} ${two(at.getUTCDate())}`;
  return `${day} ${String(at.getUTCFullYear())} ${clock} GMT${offset}`;
}

/** What git says of the annotated tag `name`: the lines the dialog shows, and its message. */
function expectedOf(repository: string, name: string): { lines: string[]; message: string } {
  const object = git(repository, 'cat-file', '-p', name);
  const [head = '', ...rest] = object.split('\n\n');
  const tagger = /^tagger (.*) <(.*)> (\d+) ([+-]\d{4})$/m.exec(head);
  return {
    lines: [
      `Tag: ${name}`,
      `Object: ${hashOf(repository, name)}`,
      `Commit: ${hashOf(repository, `${name}^{commit}`)}`,
      `Tagger: ${tagger?.[1] ?? ''} <${tagger?.[2] ?? ''}>`,
      `Date: ${dateOf(Number(tagger?.[3]), tagger?.[4] ?? '')}`,
    ],
    message: rest.join('\n\n'),
  };
}

test('the dialog shows the tag name, object, commit, tagger, date and message of the tag asked for', async () => {
  test.setTimeout(SLOW_TEST_MS);
  const repository = withBodiedTag();
  await withWindow(repository, async (page) => {
    for (const name of ['v1-annotated', 'v2-detailed']) {
      await openDetails(page, name);
      const expected = expectedOf(repository, name);
      await expect(page.locator(`${DIALOG} h2`)).toHaveText('Tag Details');
      expect(await page.locator(`${DIALOG} .dialog__line`).allInnerTexts(), name).toEqual(
        expected.lines,
      );
      await expect(page.locator(`${DIALOG} .dialog__text`), name).toHaveText(expected.message);
      expect(await page.locator(`${DIALOG} .dialog__text`).textContent(), name).toBe(
        expected.message,
      );
      await page.keyboard.press('Escape');
      await expect(page.locator(DIALOG)).toBeHidden();
    }
    expect(expectedOf(repository, 'v2-detailed').message).toBe(
      'Subject line\n\nBody one\nBody two',
    );
    expect(hashOf(repository, 'v1-annotated')).not.toBe(hashOf(repository, 'v2-detailed'));
  });
});

test('a failure of git is shown whole in the error dialog', async () => {
  test.setTimeout(SLOW_TEST_MS);
  const repository = withBodiedTag();
  const object = hashOf(repository, 'v2-detailed');
  await withWindow(repository, async (page) => {
    // After the window has read the page, so that git itself fails on the missing object.
    const file = resolve(
      repository,
      git(
        repository,
        'rev-parse',
        '--git-path',
        `objects/${object.slice(0, 2)}/${object.slice(2)}`,
      ),
    );
    chmodSync(file, 0o666);
    rmSync(file);
    await labelOf(page, 'v2-detailed').locator('.ref__name').click({ button: 'right' });
    await choose(page, 'View Details...');
    await expect(page.locator(`${DIALOG} h2`)).toHaveText('Unable to View Tag Details');
    await expect(page.locator(`${DIALOG} .dialog__line`)).toHaveCount(0);
    const message = (await page.locator(`${DIALOG} .dialog__text`).textContent()) ?? '';
    expect(message).toContain(object);
    expect(message).toContain('refs/tags/v2-detailed');
    await page.locator('.dialog__close').click();
    await expect(page.locator(DIALOG)).toBeHidden();
  });
});
