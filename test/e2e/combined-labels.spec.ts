import { execFileSync } from 'node:child_process';

import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

import { ROW_HEIGHT } from '../../src/ui/geometry';
import { laneColour } from '../../src/ui/palette';

import { fixture, ownFixture, removeOwnFixtures, withOwnProfile } from './support/fixtures';

/**
 * Combined branch labels in the built application (E01-M02-S03): a local branch
 * and the remote-tracking branches of its name on the same commit as one label of
 * several sections, the option that separates them, the look every label has, and
 * the pointer over a row and over a label.
 *
 * **One copy of `details`, made for the case.** Its `side` has `origin/side` and
 * `upstream/side` on the same commit, `main` has `upstream/main` beside it and
 * `origin/main` one commit down, and a tag stands on a commit nothing else
 * labels. The application reads remote-tracking references with no remote
 * configured. Every case has its own profile, because the option is kept per
 * person and a shared one would carry `Separate` into the next case.
 *
 * What the row model decides from a page is held without a window by
 * `graph-table.spec.ts` and `src/contracts/branch-labels.test.ts`; this holds
 * what only the window shows.
 */

const SLOW_TEST_MS = 240_000;
const ROWS = '.row:not([hidden])';
const MARK = '.row__head-mark:not([hidden])';
const TAG = 'pointer-tag';

const git = (repository: string, ...args: string[]): string =>
  execFileSync('git', ['-C', repository, ...args], { encoding: 'utf8' }).trim();

/** `#rrggbb` as the `rgb(r, g, b)` the browser reports a colour in. */
function cssRgb(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((at) => String(Number.parseInt(hex.slice(at, at + 2), 16)));
  return `rgb(${r ?? ''}, ${g ?? ''}, ${b ?? ''})`;
}

/** Every lane colour, as the browser reports it, as one pattern. */
const PALETTE = new RegExp(
  `^(${Array.from({ length: 8 }, (_, lane) => cssRgb(laneColour(lane)))
    .map((colour) => colour.replaceAll('(', '\\(').replaceAll(')', '\\)'))
    .join('|')})$`,
);

/** A copy of `details` with the remote-tracking references and the tag this file's cases read. */
function prepared(): string {
  const repository = ownFixture('details', 'script', 6);
  const refs: readonly (readonly [string, string])[] = [
    ['origin/side', 'side'],
    ['origin/main', 'main~1'],
    ['upstream/side', 'side'],
    ['upstream/main', 'main'],
  ];
  for (const [name, at] of refs) {
    git(repository, 'update-ref', `refs/remotes/${name}`, git(repository, 'rev-parse', at));
  }
  const labelled = git(repository, 'for-each-ref', '--format=%(objectname)').split('\n');
  const bare = git(repository, 'rev-list', 'main')
    .split('\n')
    .find((hash) => !labelled.includes(hash));
  git(repository, 'tag', TAG, bare ?? 'main');
  return repository;
}

/** Launch on `repository`, wait for a row, run `body`, close. */
async function withWindow(repository: string, body: (page: Page) => Promise<void>): Promise<void> {
  await withOwnProfile({ open: repository }, async (application) => {
    const page = await application.firstWindow();
    await expect(page.locator(ROWS).first()).toBeVisible({ timeout: 60_000 });
    await body(page);
  });
}

/** The row holding a label whose name part is exactly `name`. */
const rowOf = (page: Page, name: string): Locator =>
  page.locator(ROWS, { has: page.locator('.ref__name', { hasText: new RegExp(`^${name}$`) }) });

/** Choose `value` in the Branch Labels list of the Graph Options panel. */
async function chooseLabels(page: Page, value: string): Promise<void> {
  const list = page.getByRole('combobox', { name: 'Branch Labels' });
  if (!(await list.isVisible())) {
    await page.getByRole('button', { name: 'Graph Options' }).click();
  }
  await list.selectOption({ label: value });
}

/** Set the table's scroll offset, as `checked-out-branch.spec.ts` does, without a DOM library. */
async function scrollTo(page: Page, offset: number): Promise<void> {
  await page.locator('.graph__scroll').evaluate((each, top) => {
    (each as unknown as { scrollTop: number }).scrollTop = top;
  }, offset);
}

test.afterEach(removeOwnFixtures);

test('by default a local branch and the remotes level with it are one label of sections', async () => {
  await withWindow(prepared(), async (page) => {
    const row = rowOf(page, 'side');
    await expect(row.locator('.ref')).toHaveCount(1);
    await expect(row.locator('.ref .ref__name')).toHaveText('side');
    await expect(row.locator('.ref .ref__icon svg')).toHaveCount(1);
    await expect(row.locator('.ref__remote')).toHaveText(['origin', 'upstream']);
    for (const section of await row.locator('.ref__remote').all()) {
      await expect(section).toHaveCSS('font-style', 'italic');
    }
    await expect(row.locator('.ref__divider')).toHaveCount(2);
    await expect(page.locator('.ref__name', { hasText: 'origin/side' })).toHaveCount(0);
    await expect(page.locator('.ref__name', { hasText: 'upstream/side' })).toHaveCount(0);
  });
});

test('a remote branch on another commit is its own label, in regular text and a solid outline', async () => {
  const repository = prepared();
  await withWindow(repository, async (page) => {
    const row = rowOf(page, 'origin/main');
    const hash = git(repository, 'rev-parse', 'main~1').slice(0, 8);
    await expect(row.locator('.row__hash')).toHaveText(hash);
    await expect(row.locator('.ref')).toHaveCount(1);
    await expect(row.locator('.ref__name')).toHaveCSS('font-style', 'normal');
    await expect(row.locator('.ref')).toHaveCSS('border-top-style', 'solid');
    await expect(row.locator('.ref__icon svg')).toHaveCount(1);
  });
});

test('no label in view has a dashed or dotted outline', async () => {
  await withWindow(prepared(), async (page) => {
    const labels = await page.locator('.ref').all();
    expect(labels.length).toBeGreaterThanOrEqual(4);
    for (const label of labels) {
      await expect(label).toHaveCSS('border-top-style', 'solid');
    }
    await expect(page.locator('.ref--tag .ref__name')).toHaveText(TAG);
    await expect(page.locator('.ref--tag .ref__icon svg')).toHaveCount(1);
  });
});

test('every label has its icon square in its row’s lane colour', async () => {
  await withWindow(prepared(), async (page) => {
    const main = rowOf(page, 'main').locator('.ref__icon');
    await expect(main).toHaveCSS('background-color', cssRgb(laneColour(0)));
    await expect(rowOf(page, 'side').locator('.ref__icon')).toHaveCSS(
      'background-color',
      cssRgb(laneColour(1)),
    );
    for (const square of await page.locator('.ref__icon').all()) {
      await expect(square).toHaveCSS('background-color', PALETTE);
    }
  });
});

test('the checked-out branch stays bold with the mark beside it, its remote section regular', async () => {
  await withWindow(prepared(), async (page) => {
    const row = rowOf(page, 'main');
    await expect(row.locator('.ref')).toHaveCount(1);
    await expect(row.locator('.ref')).toHaveCSS('font-weight', '700');
    await expect(row.locator('.ref__remote')).toHaveText('upstream');
    await expect(row.locator('.ref__remote')).toHaveCSS('font-weight', '400');
    await expect(row.locator(MARK)).toHaveCount(1);
    const mark = await row.locator(MARK).boundingBox();
    const label = await row.locator('.ref').boundingBox();
    expect((mark?.x ?? 1e9) + (mark?.width ?? 0)).toBeLessThanOrEqual(label?.x ?? 0);
  });
});

test('Separate rewrites the row at once into labels of their own, and Combine puts them back', async () => {
  await withWindow(prepared(), async (page) => {
    await chooseLabels(page, 'Separate');
    const row = rowOf(page, 'side');
    await expect(row.locator('.ref')).toHaveCount(3);
    await expect(row.locator('.ref__name')).toHaveText(['side', 'origin/side', 'upstream/side']);
    await expect(row.locator('.ref__remote')).toHaveCount(0);
    for (const label of await row.locator('.ref').all()) {
      await expect(label).toHaveCSS('border-top-style', 'solid');
      await expect(label.locator('.ref__name')).toHaveCSS('font-style', 'normal');
      await expect(label.locator('.ref__icon svg')).toHaveCount(1);
    }
    await chooseLabels(page, 'Combine Local and Remote');
    await expect(row.locator('.ref')).toHaveCount(1);
    await expect(row.locator('.ref__remote')).toHaveText(['origin', 'upstream']);
  });
});

test('a press on a combined label opens no details, and a press on the row does', async () => {
  await withWindow(prepared(), async (page) => {
    const row = rowOf(page, 'side');
    await row.locator('.ref__name').click();
    await row.locator('.ref__remote').first().click();
    await expect(page.locator('.details')).toBeHidden();
    await row.locator('.row__subject').click();
    await expect(page.locator('.details')).toBeVisible();
  });
});

test('the pointer is a hand over a row and the plain arrow over a label', async () => {
  await withWindow(prepared(), async (page) => {
    const row = rowOf(page, 'side');
    await expect(row.locator('.row__description')).toHaveCSS('cursor', 'pointer');
    await expect(row.locator('.row__date')).toHaveCSS('cursor', 'pointer');
    await expect(page.locator('.row--uncommitted')).toHaveCSS('cursor', 'pointer');
    await expect(row.locator('.ref')).toHaveCSS('cursor', 'default');
    await expect(row.locator('.ref__name')).toHaveCSS('cursor', 'default');
    await expect(row.locator('.ref__remote').first()).toHaveCSS('cursor', 'default');
    await expect(page.locator('.ref--tag')).toHaveCSS('cursor', 'default');
    await expect(page.locator('.graph__head')).toHaveCSS('cursor', 'auto');
  });
});

test('on chaos a local branch level with its remote reads as one label', async () => {
  test.setTimeout(SLOW_TEST_MS);
  await withWindow(fixture('chaos', 'chaos', 3000), async (page) => {
    const combined = page.locator('.ref:has(.ref__remote)').first();
    const screen = 20 * ROW_HEIGHT;
    for (let offset = 0; offset < 3000 * ROW_HEIGHT; offset += screen) {
      await scrollTo(page, offset);
      await page.waitForTimeout(150);
      if ((await combined.count()) > 0) break;
    }
    await expect(combined).toBeVisible();
    const name = (await combined.locator('.ref__name').textContent()) ?? '';
    const row = page.locator(ROWS, { has: combined });
    await expect(combined.locator('.ref__remote')).toHaveText('origin');
    await expect(combined.locator('.ref__remote')).toHaveCSS('font-style', 'italic');
    await expect(row.locator('.ref__name', { hasText: `origin/${name}` })).toHaveCount(0);
    await expect(combined.locator('.ref__icon svg')).toHaveCount(1);
  });
});
