import { describe, expect, it } from 'vitest';

import { dateText } from './date-text';
import type { DateFormat } from './graph-options';

/** The instant of a UTC wall-clock time, in seconds since the epoch. */
function at(year: number, month: number, day: number, hour = 0, minute = 0): number {
  return Date.UTC(year, month - 1, day, hour, minute) / 1000;
}

/** Four spellings of one instant, in the order the formats are listed. */
function spellings(seconds: number, offset: number): readonly string[] {
  const formats: readonly DateFormat[] = ['date-time', 'date', 'iso-date-time', 'iso-date'];
  return formats.map((format) => dateText(seconds, offset, format, 0));
}

describe('the four spellings of a date', () => {
  it('spell 14 Jan 2024 10:00 as the reference extension was seen to', () => {
    expect(spellings(at(2024, 1, 14, 10), 0)).toEqual([
      '14 Jan 2024 10:00',
      '14 Jan 2024',
      '2024-01-14 10:00',
      '2024-01-14',
    ]);
  });

  it('write a single-digit day without a zero and a single-digit hour and minute with one', () => {
    expect(spellings(at(2024, 3, 5, 9, 5), 0)).toEqual([
      '5 Mar 2024 09:05',
      '5 Mar 2024',
      '2024-03-05 09:05',
      '2024-03-05',
    ]);
  });

  it('write a minute and an hour of two digits as they are', () => {
    expect(spellings(at(2024, 10, 31, 23, 59), 0)).toEqual([
      '31 Oct 2024 23:59',
      '31 Oct 2024',
      '2024-10-31 23:59',
      '2024-10-31',
    ]);
  });

  it('name each month in English, three letters', () => {
    const names = [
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
    names.forEach((name, index) => {
      expect(dateText(at(2024, index + 1, 15, 12), 0, 'date', 0)).toBe(`15 ${name} 2024`);
    });
  });

  it('number each month with two digits in the ISO spellings', () => {
    expect(dateText(at(2024, 9, 15, 12), 0, 'iso-date', 0)).toBe('2024-09-15');
    expect(dateText(at(2024, 12, 15, 12), 0, 'iso-date', 0)).toBe('2024-12-15');
  });
});

describe('a date in the offset recorded with it', () => {
  it('carries a positive offset into the next year', () => {
    // 31 Dec 2023 23:59 UTC, an hour east of it: 1 Jan 2024 00:59.
    expect(spellings(at(2023, 12, 31, 23, 59), 60)).toEqual([
      '1 Jan 2024 00:59',
      '1 Jan 2024',
      '2024-01-01 00:59',
      '2024-01-01',
    ]);
  });

  it('carries a negative offset into the year before', () => {
    // 1 Jan 2024 00:30 UTC, an hour west of it: 31 Dec 2023 23:30.
    expect(spellings(at(2024, 1, 1, 0, 30), -60)).toEqual([
      '31 Dec 2023 23:30',
      '31 Dec 2023',
      '2023-12-31 23:30',
      '2023-12-31',
    ]);
  });

  it('spells a negative offset', () => {
    // 14 Nov 2023 19:13 UTC, five hours west of it: 14:13.
    expect(dateText(at(2023, 11, 14, 19, 13), -300, 'iso-date-time', 0)).toBe('2023-11-14 14:13');
  });

  it('spells a half-hour offset', () => {
    expect(dateText(at(2024, 1, 14, 10), 330, 'date-time', 0)).toBe('14 Jan 2024 15:30');
    expect(dateText(at(2024, 1, 14, 10), -570, 'date-time', 0)).toBe('14 Jan 2024 00:30');
  });

  it('does not read the current time', () => {
    expect(dateText(at(2024, 1, 14, 10), 0, 'iso-date-time', 1e12)).toBe('2024-01-14 10:00');
  });
});

describe('the relative spelling', () => {
  const NOW = at(2024, 6, 1);

  /** How a date `elapsed` seconds before `NOW` reads, whatever offset was recorded with it. */
  function ago(elapsed: number): string {
    return dateText(NOW - elapsed, 330, 'relative', NOW);
  }

  it.each([
    [0, '0 seconds ago'],
    [1, '1 second ago'],
    [2, '2 seconds ago'],
    [59, '59 seconds ago'],
    [60, '1 minute ago'],
    [119, '1 minute ago'],
    [120, '2 minutes ago'],
    [3599, '59 minutes ago'],
    [3600, '1 hour ago'],
    [7199, '1 hour ago'],
    [7200, '2 hours ago'],
    [86_399, '23 hours ago'],
    [86_400, '1 day ago'],
    [172_800, '2 days ago'],
    [604_799, '6 days ago'],
    [604_800, '1 week ago'],
    [1_209_600, '2 weeks ago'],
    [2_591_999, '4 weeks ago'],
    [2_592_000, '1 month ago'],
    [5_184_000, '2 months ago'],
    [31_535_999, '12 months ago'],
    [31_536_000, '1 year ago'],
    [63_071_999, '1 year ago'],
    [63_072_000, '2 years ago'],
  ])('reads %i seconds before now as %s', (elapsed, text) => {
    expect(ago(elapsed)).toBe(text);
  });

  it('reads a date in the future as no time ago', () => {
    expect(ago(-1)).toBe('0 seconds ago');
    expect(ago(-1e9)).toBe('0 seconds ago');
  });

  it('counts whole seconds when the current time has a fraction', () => {
    expect(dateText(NOW - 0.5, 0, 'relative', NOW)).toBe('0 seconds ago');
    expect(dateText(NOW - 1.5, 0, 'relative', NOW)).toBe('1 second ago');
    expect(dateText(NOW - 119.9, 0, 'relative', NOW)).toBe('1 minute ago');
  });
});
