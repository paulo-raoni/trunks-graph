import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { FURTHER_PAGE_COMMITS } from '../../src/core/page/index';
import { ROW_HEIGHT } from '../../src/ui/geometry';
import { readSpecification } from '../fixtures/generate';
import { fixture, withOwnProfile } from './support/fixtures';

/**
 * The chaos repository (`test/fixtures/chaos.ts`), opened in the built
 * application, loaded to its last commit with Load More, scrolled to the end and
 * back (E01-M02-S10).
 *
 * What this holds is that the application takes the history real projects grow:
 * dozens of branches alive at once, octopus merges, roots, dates running
 * backwards. No failure, refusal or message box is shown at any point, every
 * press of Load More adds rows, and the table ends with a row for every commit
 * of the specification and the uncommitted row above them. It draws nothing of
 * its own to compare: the rules of the drawing are held over the same repository
 * by `src/adapters/git-chaos.spec.ts`, and a person looks at it.
 *
 * It opens the repository the specification builds, by the specification's own
 * commit count, so every suite shares one copy (`fixture` of
 * `./support/fixtures.ts`). Building it, and ten presses of Load More over three
 * thousand commits, are why the case sets its own time limit as its siblings do.
 */

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Long enough for the repository to be built and every page of it read. */
const SLOW_TEST_MS = 240_000;

const MORE = '.graph__more';

/* --- What runs inside the page. `tsconfig.node.json` has no DOM library, so
   every element this touches is described here rather than borrowed. --- */

interface ElementLike {
  readonly clientHeight: number;
  scrollTop: number;
}

interface RowLike {
  readonly style: { readonly transform: string };
  readonly textContent: string | null;
  readonly hidden: boolean;
}

interface PageScope {
  readonly document: {
    readonly querySelector: (selector: string) => ElementLike | null;
    readonly querySelectorAll: (selector: string) => Iterable<RowLike>;
  };
}

/** How many rows the table's spacer is sized for, which is the page's own row count. */
function tableRows(rowHeight: number): number {
  const spacer = (globalThis as unknown as PageScope).document.querySelector('.graph__spacer');
  return spacer === null ? -1 : Math.round(spacer.clientHeight / rowHeight);
}

function setScroll(offset: number): number {
  const scroll = (globalThis as unknown as PageScope).document.querySelector('.graph__scroll');
  if (scroll === null) {
    return -1;
  }
  scroll.scrollTop = offset;
  return scroll.scrollTop;
}

/** What the row standing at `top` inside the scrolled area says, or nothing. */
function rowTextAt(top: number): string {
  const scope = globalThis as unknown as PageScope;
  for (const row of scope.document.querySelectorAll('.row')) {
    if (!row.hidden && row.style.transform === `translateY(${String(top)}px)`) {
      return row.textContent ?? '';
    }
  }
  return '';
}

/** The rows the table holds, read in the page. */
async function rowsOf(page: Page): Promise<number> {
  return page.evaluate(tableRows, ROW_HEIGHT);
}

/** Press Load More until it is no longer offered, requiring each press to add rows. */
async function loadEverything(page: Page, commits: number): Promise<number> {
  await expect.poll(() => rowsOf(page)).toBeGreaterThan(0);
  let rows = await rowsOf(page);
  for (
    let presses = 0;
    (await page.locator(MORE).isVisible()) && presses <= commits;
    presses += 1
  ) {
    const before = rows;
    await page.locator(MORE).click();
    await expect.poll(() => rowsOf(page)).toBeGreaterThan(before);
    rows = await rowsOf(page);
    expect(rows - before).toBeLessThanOrEqual(FURTHER_PAGE_COMMITS);
  }
  return rows;
}

test.beforeAll(() => {
  if (!existsSync(join(repositoryRoot, 'dist', 'main.cjs'))) {
    throw new Error('run `npm run build` before the end-to-end gate');
  }
});

test('the chaos repository opens, loads every commit, and scrolls to its end and back', async () => {
  test.setTimeout(SLOW_TEST_MS);
  const commits =
    readSpecification().repositories.find((one) => one.name === 'chaos')?.commits ?? 0;
  expect(commits).toBeGreaterThan(0);
  const chaos = fixture('chaos', 'chaos', commits);
  await withOwnProfile({ open: chaos }, async (application) => {
    const page = await application.firstWindow();
    const rows = await loadEverything(page, commits);
    // A row for every commit, and the uncommitted row above them.
    expect(rows).toBe(commits + 1);
    await expect(page.locator(MORE)).toBeHidden();
    const last = (rows - 1) * ROW_HEIGHT;
    expect(await page.evaluate(setScroll, rows * ROW_HEIGHT)).toBeGreaterThan(0);
    await expect.poll(() => page.evaluate(rowTextAt, last)).toContain('change');
    expect(await page.evaluate(setScroll, 0)).toBe(0);
    await expect.poll(() => page.evaluate(rowTextAt, 0)).not.toBe('');
    await expect(page.locator('.failure')).toBeHidden();
    await expect(page.locator('.opening')).toBeHidden();
  });
});
