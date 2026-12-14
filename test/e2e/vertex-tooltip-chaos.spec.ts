import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { laneCentreX, ROW_HEIGHT, VERTEX_RADIUS } from '../../src/ui/geometry';

import { fixture } from './support/fixtures';
import {
  at,
  boxOf,
  fromGit,
  hasMergeAbove,
  hover,
  pageInfo,
  shownBox,
  withWindow,
} from './vertex-tooltip-support';
import type { PageInfo } from './vertex-tooltip-support';

/**
 * The vertex tooltip on `chaos` (E01-M02-S08): 64 local branches, remote-tracking
 * branches, 18 tags, two stashes and merges of every kind. Over the first 300 rows the
 * vertex of every tenth commit is hovered, and its box is compared with git's answer
 * (`vertex-tooltip-support.ts`), which is the only place an expected name comes from.
 * Where the tenth commit's vertex lies past the Graph column's edge, the canvas clips it
 * and it cannot be hovered, so the next commit whose vertex is drawn stands in for it.
 */

/** What the vertices compared turned out to hold. */
interface Tally {
  compared: number;
  merged: number;
  sections: Map<string, number>;
}

/** Hover `commit` of the repository's page and compare its box with git's, adding it to `tally`. */
async function compare(
  page: Page,
  repository: string,
  info: PageInfo,
  commit: number,
  tally: Tally,
): Promise<void> {
  const hash = info.hashes[commit] ?? '';
  await expect(page.locator('.row__hash', { hasText: hash.slice(0, 8) })).toBeVisible();
  await hover(page, info, commit);
  const expected = fromGit(repository, hash);
  expect(await shownBox(page), `commit ${String(commit)} ${hash}`).toEqual(expected);
  for (const [heading] of expected.sections) {
    tally.sections.set(heading, (tally.sections.get(heading) ?? 0) + 1);
  }
  tally.merged += hasMergeAbove(repository, hash) ? 1 : 0;
  tally.compared += 1;
}

test('on chaos the box of every tenth vertex of the first 300 rows is what git says', async () => {
  test.setTimeout(240_000);
  const repository = fixture('chaos', 'chaos', 3000);
  await withWindow(repository, async (page) => {
    const info = await pageInfo(page);
    const { height: screen, width } = await boxOf(page, '.graph__canvas');
    const tally: Tally = { compared: 0, merged: 0, sections: new Map() };
    const drawn = (commit: number): boolean =>
      laneCentreX(at(info.lanes, commit + info.offset)) + VERTEX_RADIUS < width;
    // One screen at a time: the table is scrolled by the canvas's height less two rows, so
    // that no row falls between two screens, and each vertex is hovered on the first screen
    // that holds its row wholly.
    const done = new Set<number>();
    for (let top = 0; top < 300 * ROW_HEIGHT; top += screen - 2 * ROW_HEIGHT) {
      await page.evaluate(`document.querySelector('.graph__scroll').scrollTop = ${String(top)}`);
      for (let tenth = 0; tenth + info.offset < 300; tenth += 10) {
        let commit = tenth;
        while (!drawn(commit)) commit += 1;
        const y = (commit + info.offset) * ROW_HEIGHT;
        const inside = y >= top + ROW_HEIGHT && y <= top + screen - ROW_HEIGHT;
        if (inside && !done.has(tenth)) {
          done.add(tenth);
          await compare(page, repository, info, commit, tally);
        }
      }
    }
    expect(tally.compared).toBe(30);
    test.info().annotations.push({
      type: 'compared, with a merge above them, and with each section',
      description: `${String(tally.compared)}, ${String(tally.merged)}, ${JSON.stringify([...tally.sections])}`,
    });
  });
});
