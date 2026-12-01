/**
 * What a case prints and how two trees' readings of it are compared, for
 * `budgets-paired.js` (`AGENTS.md` §11, *Paired readings*).
 *
 * **A verdict** is red when the head's median is worse than the Base's median by
 * more than the spread of the Base's readings (the largest less the smallest)
 * plus 5 % of the Base's median. Worse is larger for every figure but one
 * ({@link SMALLER_IS_WORSE}); every other figure a case prints is a time, a
 * share, a byte count or a count of work. A figure missing from any Base reading
 * is not a paired verdict, since there is no Base to compare with; a figure every
 * Base reading printed and some head reading did not is red. Whether a red
 * stands, after a second series, is decided in `budgets-paired.js`.
 */

/**
 * The verdict line every comparison prints: `ok  `, `FAIL` or `DISCARDED`, then
 * the message, which carries the regime unless the store's does not
 * (`perf/workloads.ts`, `report`).
 */
const VERDICT_LINE =
  /^\s*(ok|FAIL|DISCARDED)\s+(?:\[(?:strict|ci) regime\] )?(.+?) (?:is|regressed to|improved to) (-?\d+(?:\.\d+)?|NaN|Infinity)\b/;

/** The two lines `budgets-cancel-memory.spec.ts` prints for what it compares. */
const HELD_LINE =
  /^\s*(ten cancelled|ten completed): the utility process (\d+(?:\.\d+)?) MiB, every process (\d+(?:\.\d+)?) MiB/;

/** The line `open-repository.spec.ts` prints for the round trips it counts while a load runs. */
const LOAD_LINE =
  /^\s*a (\d+(?:\.\d+)?) ms load answered (\d+) main-process round trips, worst (\d+(?:\.\d+)?) ms/;

/** The scrolled case's account of its reference, kept or discarded. */
const REFERENCE_LINE = /^\s*(kept|DISCARDED) reading.*?95th percentile of (\d+(?:\.\d+)?) ms/;

/**
 * The figures read from lines a case prints itself and not through a comparison,
 * by name. `test/gates/budgets-paired.test.ts` holds every other name against the
 * case files' text.
 */
export const LINE_FIGURES = [
  'ten cancelled: the utility process, MiB',
  'ten cancelled: every process, MiB',
  'ten completed: the utility process, MiB',
  'ten completed: every process, MiB',
  'main-process round trips answered during a load',
  'worst main-process round trip during a load, ms',
];

/**
 * The figures for which fewer is worse: the round trips a load answered, which
 * the case asserts to be more than ten.
 */
export const SMALLER_IS_WORSE = ['main-process round trips answered during a load'];

function printed(value) {
  return { value: Number(value), absolute: 'printed' };
}

/** The figures a line holds that is not a comparison's, as `[name, figure]` pairs. */
function figuresOfLine(line) {
  const held = HELD_LINE.exec(line);
  if (held !== null) {
    return [
      [`${held[1]}: the utility process, MiB`, printed(held[2])],
      [`${held[1]}: every process, MiB`, printed(held[3])],
    ];
  }
  const load = LOAD_LINE.exec(line);
  if (load !== null) {
    return [
      ['main-process round trips answered during a load', printed(load[2])],
      ['worst main-process round trip during a load, ms', printed(load[3])],
    ];
  }
  return [];
}

/**
 * Every figure a reading's output prints, by name, with how the case itself
 * judged it, and the scrolled case's reference percentiles. A name printed
 * twice in one reading keeps the last. A value that is not a finite number is
 * not a measurement and is left out, so it reads as missing.
 */
export function figuresOf(output) {
  const figures = new Map();
  const references = [];
  for (const line of output.split(/\r?\n/)) {
    const verdict = VERDICT_LINE.exec(line);
    if (verdict !== null) {
      const value = Number(verdict[3]);
      if (Number.isFinite(value)) figures.set(verdict[2], { value, absolute: verdict[1] });
      continue;
    }
    for (const [name, figure] of figuresOfLine(line)) figures.set(name, figure);
    const reference = REFERENCE_LINE.exec(line);
    if (reference !== null) references.push(`${reference[1]} ${reference[2]} ms`);
  }
  return { figures, references };
}

/** The assertion, or the error, that ended a case which printed no figure. */
export function endedBy(output) {
  const lines = output.split(/\r?\n/).map((line) => line.trim());
  const error = lines.find((line) => /^(Error|AssertionError|TimeoutError)\b/.test(line));
  const code = lines.find((line) => /^>\s*\d+ \|/.test(line));
  const found = [error, code].filter((line) => line !== undefined);
  return found.length > 0 ? found.join(' / ') : 'no error line in the output';
}

function medianOf(values) {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? Number.NaN)
    : ((sorted[middle - 1] ?? Number.NaN) + (sorted[middle] ?? Number.NaN)) / 2;
}

function missingFrom(readings) {
  const missing = readings.filter((value) => value === undefined).length;
  return `${String(missing)} of ${String(readings.length)}`;
}

/** The margin added to the Base's spread: 5 % of the Base's median (`AGENTS.md` §11). */
export function marginOf(baseMedian) {
  return baseMedian / 20;
}

/**
 * One figure's paired verdict from the readings of each tree, in order; a
 * reading that did not print it is `undefined`. Red when the head's median is
 * worse (larger, or smaller when `smallerIsWorse`) than the Base's median by
 * more than the Base's spread plus {@link marginOf} the Base's median, or when
 * every Base reading printed the figure and some head reading did not. Missing
 * from any Base reading is `unmeasured`: there is no Base to compare with.
 */
export function pairedVerdict(baseReadings, headReadings, smallerIsWorse = false) {
  if (baseReadings.some((value) => value === undefined)) return { verdict: 'unmeasured' };
  if (headReadings.some((value) => value === undefined)) {
    return {
      verdict: 'red',
      why: `the figure is missing from the head in ${missingFrom(headReadings)}, and the Base printed it in every reading`,
    };
  }
  const baseMedian = medianOf(baseReadings);
  const headMedian = medianOf(headReadings);
  const spread = Math.max(...baseReadings) - Math.min(...baseReadings);
  const margin = marginOf(baseMedian);
  const worse = smallerIsWorse ? baseMedian - headMedian : headMedian - baseMedian;
  return {
    verdict: worse > spread + margin ? 'red' : 'green',
    baseMedian,
    headMedian,
    spread,
    margin,
  };
}
