import type { DateFormat } from './graph-options';

/**
 * How the Date column spells one date (E01-M02-S01).
 *
 * **Locale-free on purpose.** No `Intl`, no `toLocale*`: the text is the same on
 * every machine, so the column is reproducible in a test and in a screenshot. The
 * English month names are the one constant {@link MONTHS}.
 *
 * **The date is spelt in the offset recorded with it**, the author's for the
 * author date and the committer's for the commit date, not in this machine's
 * zone. That is the orchestrator's choice, which the slice document labels.
 *
 * **It runs for every row written while scrolling**, so it creates what
 * the fixed spelling it replaced created and no more: one `Date` and the strings
 * of the text. No array, no object of parts and no table is built per call; the
 * month names and the relative units are constants of the module. *Relative*
 * builds no `Date` at all.
 */

const MONTHS: readonly string[] = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/**
 * The units of *Relative*, the largest first, with their length in seconds. A
 * month counts as 30 days and a year as 365, which is this project's choice.
 */
const UNITS: readonly (readonly [string, number])[] = [
  ['year', 31_536_000],
  ['month', 2_592_000],
  ['week', 604_800],
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
  ['second', 1],
];

/** A number of at least two digits: `5` is `05`. */
function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * How long before `now` a date was, in the largest whole unit that fits:
 * `1 hour ago`, `3 days ago`. A date that is not in the past, or is under a
 * second back, reads `0 seconds ago`.
 */
function relativeText(elapsed: number): string {
  for (const unit of UNITS) {
    if (elapsed >= unit[1]) {
      const count = Math.floor(elapsed / unit[1]);
      return `${String(count)} ${unit[0]}${count === 1 ? '' : 's'} ago`;
    }
  }
  return '0 seconds ago';
}

/**
 * The text of one date.
 *
 * @param seconds the instant, in seconds since the epoch
 * @param offsetMinutes the offset from UTC recorded with it, in minutes
 * @param format which of the five spellings
 * @param now the current time in seconds since the epoch; read only by `relative`
 */
export function dateText(
  seconds: number,
  offsetMinutes: number,
  format: DateFormat,
  now: number,
): string {
  if (format === 'relative') {
    return relativeText(now - seconds);
  }
  const at = new Date((seconds + offsetMinutes * 60) * 1000);
  const month = at.getUTCMonth();
  const day =
    format === 'iso-date-time' || format === 'iso-date'
      ? `${String(at.getUTCFullYear())}-${pad(month + 1)}-${pad(at.getUTCDate())}`
      : `${String(at.getUTCDate())} ${MONTHS[month] as string} ${String(at.getUTCFullYear())}`;
  return format === 'date-time' || format === 'iso-date-time'
    ? `${day} ${pad(at.getUTCHours())}:${pad(at.getUTCMinutes())}`
    : day;
}
