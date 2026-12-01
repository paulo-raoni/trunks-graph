import { describe, expect, it } from 'vitest';

import { gateModule } from './report';

/**
 * The verdict of one figure of the paired budgets comparison, held:
 * `pairedVerdict` in `scripts/gates/budgets-paired-figures.js` and the second
 * series of `tableOf` in `scripts/gates/budgets-paired.js` (`AGENTS.md` §11,
 * *Paired readings*). The lane scope, the Base and the case ids are held in
 * `budgets-paired.test.ts`; the two files are split only because `max-lines`
 * holds a file to 300 lines.
 *
 * **The lines this hinges on** are the comparison of the head's median with the
 * Base's median, spread and 5 % margin in `pairedVerdict`, which the first cases
 * hold from both sides (worse by exactly spread plus 5 % is green, by more is
 * red), and the combination of the two series in `figureLines`.
 */

type Reading = number | undefined;
type Verdict = { verdict: 'green' | 'red' | 'unmeasured'; why?: string; margin?: number };
type Series = Record<'base' | 'head', object[]>;

interface Paired {
  readonly READINGS: number;
  readonly pairedVerdict: (b: readonly Reading[], h: readonly Reading[], s?: boolean) => Verdict;
  readonly tableOf: (id: string, first: Series, second?: Series) => { text: string; red: boolean };
  readonly anyRed: (id: string, readings: Series) => boolean;
}

const paired = await gateModule<Paired>('budgets-paired.js');

/** The verdict of the Base's readings against as many identical readings of the head. */
const against = (base: readonly number[], head: number, smaller = false): Verdict['verdict'] =>
  paired.pairedVerdict(base, Array<number>(base.length).fill(head), smaller).verdict;

describe('the paired verdict of one figure', () => {
  // median 105, spread 110 - 100 = 10, margin 5 % of 105 = 5.25: the limit is 15.25 worse.
  const base = [100, 105, 110, 102, 108];

  it('is green when the head is worse by exactly the spread plus 5 % of the Base median, red above', () => {
    expect(against(base, 120.25)).toBe('green');
    expect(against(base, 120.3)).toBe('red');
    expect(paired.pairedVerdict(base, base).margin).toBe(5.25);
  });

  it('is green when the head is better, and red above 5 % when the Base never varied', () => {
    expect(against(base, 1)).toBe('green');
    expect(against([100, 100, 100], 105)).toBe('green');
    expect(against([100, 100, 100], 105.5)).toBe('red');
  });

  it('reads fewer as worse for a figure that asks it, by the same limit of 25 fewer', () => {
    const fewer = [90, 100, 110, 95, 105];
    expect([against(fewer, 75, true), against(fewer, 74, true)]).toEqual(['green', 'red']);
  });

  it('is fixed at five readings of each tree', () => {
    expect(paired.READINGS).toBe(5);
  });
});

describe('the paired verdict of a figure that is missing', () => {
  it('is red for a figure every Base reading printed and some head reading did not', () => {
    const fromHead = paired.pairedVerdict([1, 1, 1], [1, undefined, 1]);
    expect([fromHead.verdict, fromHead.why]).toEqual([
      'red',
      'the figure is missing from the head in 1 of 3, and the Base printed it in every reading',
    ]);
  });

  it('is unmeasured, and not red, for a figure missing from any Base reading', () => {
    expect(paired.pairedVerdict([1, undefined, 1], [1, 1, 1]).verdict).toBe('unmeasured');
    expect(paired.pairedVerdict([undefined, 1], [undefined, undefined]).verdict).toBe('unmeasured');
  });
});

describe('the second series', () => {
  const [id, name] = ['start-load', 'the confirmed figure, ms'];
  const one = (value: number) => ({
    figures: new Map([[name, { value, absolute: 'ok' }]]),
    code: 0,
    seconds: 1,
    references: [],
  });
  /** Five readings of each tree, every one of the case's one figure. */
  const read = (base: number, head: number): Series => ({
    base: Array.from({ length: paired.READINGS }, () => one(base)),
    head: Array.from({ length: paired.READINGS }, () => one(head)),
  });

  it.each([
    ['red then green is green', read(100, 200), read(100, 100), false],
    ['red in both is red', read(100, 200), read(100, 300), true],
    ['green with no second series is green', read(100, 100), undefined, false],
  ])('%s', (_, first, second, red) => {
    expect(paired.anyRed(id, first)).toBe(second !== undefined);
    expect(paired.tableOf(id, first, second).red).toBe(red);
  });

  it('prints the margin used beside the spread', () => {
    expect(paired.tableOf(id, read(100, 200), read(100, 200)).text).toContain(
      'spread 0, margin 5)',
    );
  });

  it('keeps a figure unmeasured on the runner green, and carried', () => {
    const none = read(100, 100);
    for (const each of none.base) (each as ReturnType<typeof one>).figures.clear();
    const table = paired.tableOf(id, none);
    expect([table.red, table.text]).toEqual([
      false,
      expect.stringMatching(new RegExp(`carried finding: unmeasured on the runner: .*${name}`)),
    ]);
  });
});
