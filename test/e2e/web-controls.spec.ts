import { expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';

import { ROWS, served, withDemo } from './support/web-demo';

/**
 * What a snapshot cannot answer is not in the browser build, by mouse or by
 * keyboard: it is absent, not shown and refused (E08-M01-S03).
 */

test.describe.configure({ timeout: 240_000 });

const demo = served();

/** Every control of the desktop's page a snapshot cannot answer. */
const ABSENT = [
  '.bar__open',
  '.bar__refresh',
  '#bar-branches-label',
  '.branches',
  '.graph-options__read',
  "label[for='bar-graph-uncommitted-changes']",
  '#bar-graph-uncommitted-changes',
  '.graph-options__menu',
  '.details__files',
  '.details__divider',
  '.details__tool',
] as const;

/** What the Graph Options panel still says. */
const PANEL = '.graph-options__panel';

async function shown(page: Page, selector: string): Promise<number> {
  return page.locator(`${selector}:visible`).count();
}

/** Press Tab `times` times and name each hidden control the focus reached. */
async function reached(page: Page, times: number): Promise<string[]> {
  const found: string[] = [];
  for (let at = 0; at < times; at += 1) {
    await page.keyboard.press('Tab');
    const match = await page.evaluate((selectors) => {
      const scope = globalThis as unknown as {
        document: { activeElement: { closest: (selector: string) => unknown } | null };
      };
      const active = scope.document.activeElement;
      return selectors.find((selector) => active !== null && active.closest(selector) !== null);
    }, ABSENT);
    if (match !== undefined) found.push(match);
  }
  return found;
}

test('the bar, the panel and the details hold none of the controls', async () => {
  await withDemo(demo(), async ({ page }) => {
    await page.goto(demo().address());
    await page.locator(ROWS).first().click();
    await expect(page.locator('.details__info')).toBeVisible();
    await page.locator('.graph-options__button').click();
    await expect(page.locator(PANEL)).toBeVisible();
    for (const selector of ABSENT) {
      expect(await shown(page, selector), selector).toBe(0);
    }
    const words = await page.locator(PANEL).innerText();
    expect(words).not.toMatch(
      /Show Remote Branches|Show Tags|Referenced by Tags|Show Stashes|Commit Order|First Parent|Reflogs|Mailmap|Uncommitted Changes|Branch Menu|Tag Menu|Commit Menu|Stash Menu/,
    );
    expect(await reached(page, 60)).toEqual([]);
  });
});

/** The entries of the menu that is open. */
async function entries(page: Page, menu: string): Promise<string[]> {
  return page.locator(`${menu} [role="menuitem"]:visible`).allInnerTexts();
}

test('the menus hold only what a snapshot answers', async () => {
  await withDemo(demo(), async ({ page }) => {
    await page.goto(demo().address());
    await expect(page.locator(ROWS)).toHaveCount(6);

    await page.locator('.graph__head').click({ button: 'right' });
    const head = '.graph__menu';
    await expect(page.locator(head)).toBeVisible();
    const columns = await entries(page, head);
    expect(columns).toHaveLength(4);
    await expect(page.locator(`${head} .files__menu-heading:visible`)).toHaveCount(0);
    // The arrows stop at the last entry shown.
    for (let at = 0; at < 8; at += 1) await page.keyboard.press('ArrowDown');
    await expect(page.locator(`${head} [role="menuitem"]:focus`)).toHaveText(
      /Automatic Graph Width$/,
    );
    await page.keyboard.press('Escape');

    for (const name of ['side', 'origin/main', 'v1', 'main']) {
      const label = page.locator(`${ROWS} .ref`, { hasText: name }).first();
      await label.click({ button: 'right' });
      const listed = await entries(page, '.context-menu');
      expect(listed.length, name).toBeGreaterThan(0);
      expect(listed.join('\n'), name).not.toMatch(/Branches Dropdown|Archive|View Details/);
      await page.keyboard.press('Escape');
    }
  });
});

/** Open the page in a window whose content is `width` wide, so that it loads at that width. */
async function loadedAt(
  application: ElectronApplication,
  page: Page,
  width: number,
): Promise<void> {
  await application.evaluate(({ BrowserWindow }, wide) => {
    BrowserWindow.getAllWindows()[0]?.setContentSize(wide, 844);
  }, width);
  await page.goto('about:blank');
  await page.goto(demo().address());
  await expect.poll(() => page.evaluate('window.innerWidth')).toBe(width);
  await expect(page.locator(ROWS)).toHaveCount(6);
}

/** What of the open panel is off a page `width` wide, or out of the panel. */
async function misplaced(page: Page, width: number): Promise<string[]> {
  return page.locator(PANEL).evaluate((panel, wide) => {
    interface Box {
      readonly left: number;
      readonly right: number;
    }
    interface Element {
      readonly textContent: string;
      readonly scrollWidth: number;
      readonly clientWidth: number;
      readonly getBoundingClientRect: () => Box;
      readonly checkVisibility: () => boolean;
      readonly querySelectorAll: (selector: string) => Iterable<Element>;
    }
    const element = panel as unknown as Element;
    const box = element.getBoundingClientRect();
    const found: string[] = [];
    if (box.left < 8 || box.right > wide - 8) {
      found.push(`the panel, from ${String(box.left)} to ${String(box.right)}`);
    }
    if (element.scrollWidth > element.clientWidth) found.push('the panel scrolls sideways');
    const held = element.querySelectorAll('label, input, select, button, .graph-options__label');
    for (const control of held) {
      if (!control.checkVisibility()) continue;
      const { left, right } = control.getBoundingClientRect();
      if (left < box.left || right > box.right) found.push(control.textContent);
    }
    return found;
  }, width);
}

test("the options panel stays inside a phone's width", async () => {
  await withDemo(demo(), async ({ application, page }) => {
    for (const width of [320, 390]) {
      await loadedAt(application, page, width);
      await page.locator('.graph-options__button').click();
      await expect(page.locator(PANEL)).toBeVisible();
      expect(await misplaced(page, width), `at ${String(width)}`).toEqual([]);
    }
  });
});

/** The dates of the rows drawn whose text, with its padding, is wider than its cell. */
async function cutDates(page: Page): Promise<string[]> {
  return page.locator(`${ROWS} .row__date`).evaluateAll((elements) => {
    interface Cell {
      readonly textContent: string;
      readonly getBoundingClientRect: () => { readonly width: number };
    }
    interface Range {
      readonly selectNodeContents: (node: Cell) => void;
      readonly getBoundingClientRect: () => { readonly width: number };
    }
    const scope = globalThis as unknown as {
      readonly document: { readonly createRange: () => Range };
      readonly getComputedStyle: (element: Cell) => {
        readonly paddingLeft: string;
        readonly paddingRight: string;
      };
    };
    const cells = elements as unknown as Cell[];
    const cut: string[] = [];
    for (const cell of cells) {
      const range = scope.document.createRange();
      range.selectNodeContents(cell);
      const style = scope.getComputedStyle(cell);
      const needed =
        range.getBoundingClientRect().width +
        Number.parseFloat(style.paddingLeft) +
        Number.parseFloat(style.paddingRight);
      if (needed > cell.getBoundingClientRect().width) cut.push(cell.textContent);
    }
    return cut;
  });
}

test("no date is cut at a phone's width", async () => {
  await withDemo(demo(), async ({ application, page }) => {
    for (const width of [360, 390]) {
      await loadedAt(application, page, width);
      expect(await cutDates(page), `at ${String(width)}`).toEqual([]);
    }
  });
});
