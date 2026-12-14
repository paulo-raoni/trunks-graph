import { describe, expect, it } from 'vitest';

import type { LayoutRows } from '../../contracts/index';

import { createLayoutState, layoutPage, openUncommittedLine } from './lane-layout';
import {
  columnsOf,
  joinRows,
  layoutChecker,
  NO_HEAD,
  pagingViolations,
} from './layout-invariants.test';

/**
 * The layout, held to the rules of `layout-invariants.test.ts` over many
 * seeded histories of the kind real projects grow (E01-M02-S10): rows with no
 * child above them, long and short first-parent runs, merges, octopus merges and
 * roots, every parent **strictly below its child** (a parent at or above its row
 * is not drawn by design, `openDepartures` of `lane-layout.ts`, and would break
 * the paging rule). Each history is laid out in one page, and in pages of
 * random sizes with the checker run after every page, with the uncommitted
 * line open to a random row of the first page in half of them.
 *
 * No git: the histories are made here, from an integer-only generator, so this
 * file is the same on every machine and cheap enough for the mutation run to
 * run it once per mutant (about 3 200 of them). A failure names its seed and
 * its size, and \`violationsOf(seed, size)\` runs that one history again.
 */

/** Mulberry32 again, written here as `test/fixtures/chaos.ts` writes it. */
function generator(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
}

/** `size` rows, each with parents strictly below it: mostly one, some two, a few many, a few none. */
function historyOf(draw: () => number, size: number): number[][] {
  return Array.from({ length: size }, (_, row) => {
    const kind = draw() % 100;
    const count =
      kind < 3
        ? 0
        : kind < 65
          ? 1
          : kind < 90
            ? 2
            : kind < 96
              ? 3 + (draw() % 2)
              : 5 + (draw() % 5);
    const parents = new Set<number>();
    for (let one = 0; one < count && row + 1 < size; one += 1) {
      const reach = draw() % 8 === 0 ? size - row - 1 : 3;
      parents.add(Math.min(size - 1, row + 1 + (draw() % reach)));
    }
    return [...parents];
  });
}

/** What breaks, for the history of this seed and size, laid out whole and in pages. */
export function violationsOf(seed: number, size: number): string[] {
  const draw = generator(seed);
  const parents = historyOf(draw, size);
  const ends: number[] = [];
  for (let end = 0; end < size;) {
    end = Math.min(size, end + 10 + (draw() % 50));
    ends.push(end);
  }
  const head = draw() % 2 === 0 ? draw() % (ends[0] ?? 1) : NO_HEAD;
  const states = [createLayoutState(), createLayoutState()];
  for (const state of states) if (head !== NO_HEAD) openUncommittedLine(state, head);
  const check = layoutChecker(head);
  const pages: LayoutRows[] = [];
  let found: string[] = [];
  for (const end of ends) {
    const columns = columnsOf(parents, end);
    const [state, laid] = [
      states[0] ?? createLayoutState(),
      pages.reduce((n, page) => n + page.rowCount, 0),
    ];
    pages.push(layoutPage(state, columns, laid));
    found = check(columns, pages.at(-1) ?? joinRows([]));
  }
  const whole = layoutPage(states[1] ?? createLayoutState(), columnsOf(parents, size), 0);
  return [...found, ...pagingViolations(whole, pages)].map(
    (line) => `seed ${String(seed)} size ${String(size)}: ${line}`,
  );
}

/** How many histories are laid out: sized so that this file runs in a fraction of a second. */
const HISTORIES = 60;

describe('the layout of seeded chaotic histories', () => {
  it('breaks no rule, laid out whole or in pages of random sizes', () => {
    const found = Array.from({ length: HISTORIES }, (_, n) =>
      violationsOf(1000 + n, 60 + (n % 7) * 10),
    );
    expect(found.flat().slice(0, 5)).toEqual([]);
  });
});
