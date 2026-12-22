import { describe, expect, it } from 'vitest';

import {
  automaticGraphWidth,
  DEFAULT_GRAPH_OPTIONS,
  graphDragCeiling,
  MAX_GRAPH_COLUMN_WIDTH,
  READABLE_DESCRIPTION_WIDTH,
  isWidth,
  keptGraphOptions,
  MAX_COLUMN_WIDTH,
  draggedWidth,
  drawnWidths,
  MIN_COLUMN_WIDTH,
  MIN_DESCRIPTION_WIDTH,
  MIN_GRAPH_COLUMN_WIDTH,
} from './index';

const WIDE = 1200;
const none = { dateColumn: false, authorColumn: false, commitColumn: false };

describe('drawnWidths, with room', () => {
  it('draws the defaults at 132, 148 and 84, the page graph width and Description the rest', () => {
    expect(drawnWidths(WIDE, 100, DEFAULT_GRAPH_OPTIONS)).toEqual({
      graph: 100,
      description: WIDE - 100 - 132 - 148 - 84,
      date: 132,
      author: 148,
      commit: 84,
    });
  });

  it('draws the widths wanted', () => {
    const options = { ...DEFAULT_GRAPH_OPTIONS, dateWidth: 200, authorWidth: 90, commitWidth: 50 };
    expect(drawnWidths(WIDE, 320, options)).toEqual({
      graph: 320,
      description: WIDE - 320 - 340,
      date: 200,
      author: 90,
      commit: 50,
    });
  });
});

describe('drawnWidths, with a column hidden', () => {
  it.each([
    ['dateColumn', { date: 0, author: 148, commit: 84 }],
    ['authorColumn', { date: 132, author: 0, commit: 84 }],
    ['commitColumn', { date: 132, author: 148, commit: 0 }],
  ])('draws %s hidden at 0 and gives its room to Description', (field, text) => {
    const options = { ...DEFAULT_GRAPH_OPTIONS, [field]: false };
    const sum = text.date + text.author + text.commit;
    expect(drawnWidths(WIDE, 100, options)).toEqual({
      graph: 100,
      description: WIDE - 100 - sum,
      ...text,
    });
  });

  it('draws all three hidden at 0', () => {
    expect(drawnWidths(WIDE, 100, { ...DEFAULT_GRAPH_OPTIONS, ...none })).toEqual({
      graph: 100,
      description: WIDE - 100,
      date: 0,
      author: 0,
      commit: 0,
    });
  });
});

describe('drawnWidths, at the boundary', () => {
  it('keeps every wanted width when Description has exactly its floor', () => {
    const available = 100 + 364 + MIN_DESCRIPTION_WIDTH;
    expect(drawnWidths(available, 100, DEFAULT_GRAPH_OPTIONS)).toEqual({
      graph: 100,
      description: MIN_DESCRIPTION_WIDTH,
      date: 132,
      author: 148,
      commit: 84,
    });
  });
});

describe('drawnWidths, narrow', () => {
  it('gives up text width by one factor one pixel under the boundary', () => {
    const available = 100 + 364 + MIN_DESCRIPTION_WIDTH - 1;
    const drawn = drawnWidths(available, 100, DEFAULT_GRAPH_OPTIONS);
    const factor = (available - 100 - MIN_DESCRIPTION_WIDTH) / 364;
    expect(drawn.date).toBe(Math.floor(132 * factor));
    expect(drawn.author).toBe(Math.floor(148 * factor));
    expect(drawn.commit).toBe(Math.floor(84 * factor));
    expect(drawn.graph).toBe(100);
    expect(drawn.description).toBe(available - 100 - drawn.date - drawn.author - drawn.commit);
    expect(drawn.description).toBeGreaterThanOrEqual(MIN_DESCRIPTION_WIDTH);
  });

  it('shrinks two shown columns of different wanted widths in proportion', () => {
    const options = {
      ...DEFAULT_GRAPH_OPTIONS,
      dateColumn: false,
      authorWidth: 300,
      commitWidth: 100,
    };
    const drawn = drawnWidths(100 + 200 + MIN_DESCRIPTION_WIDTH, 100, options);
    expect(drawn).toEqual({ graph: 100, description: 160, date: 0, author: 150, commit: 50 });
  });
});

describe('drawnWidths, whole numbers', () => {
  it('takes whole numbers, flooring a fractional share', () => {
    const options = {
      ...DEFAULT_GRAPH_OPTIONS,
      authorColumn: false,
      dateWidth: 100,
      commitWidth: 70,
    };
    const drawn = drawnWidths(100 + 100 + MIN_DESCRIPTION_WIDTH, 100, options);
    expect(Number.isInteger(drawn.date)).toBe(true);
    expect(drawn.date).toBe(58);
    expect(drawn.commit).toBe(41);
    expect(drawn.description).toBe(260 - 58 - 41);
  });
});

describe('drawnWidths, the order of giving up', () => {
  it('keeps a text column at its floor and takes the rest from Graph', () => {
    const drawn = drawnWidths(
      320 + 3 * MIN_COLUMN_WIDTH + MIN_DESCRIPTION_WIDTH - 50,
      320,
      DEFAULT_GRAPH_OPTIONS,
    );
    expect(drawn).toEqual({
      graph: 270,
      description: MIN_DESCRIPTION_WIDTH,
      date: MIN_COLUMN_WIDTH,
      author: MIN_COLUMN_WIDTH,
      commit: MIN_COLUMN_WIDTH,
    });
  });

  it('does not touch Graph while the text columns can still give up width', () => {
    const drawn = drawnWidths(
      320 + 3 * MIN_COLUMN_WIDTH + MIN_DESCRIPTION_WIDTH + 100,
      320,
      DEFAULT_GRAPH_OPTIONS,
    );
    expect(drawn.graph).toBe(320);
    expect(drawn.date + drawn.author + drawn.commit).toBeLessThan(364);
    expect(drawn.description).toBeGreaterThanOrEqual(MIN_DESCRIPTION_WIDTH);
  });

  it('takes from Graph alone when no text column is shown', () => {
    const drawn = drawnWidths(MIN_GRAPH_COLUMN_WIDTH + 200, 400, {
      ...DEFAULT_GRAPH_OPTIONS,
      ...none,
    });
    expect(drawn).toEqual({ graph: 104, description: 160, date: 0, author: 0, commit: 0 });
  });

  it('keeps Graph at its floor and shrinks Description below its own when nothing else can give', () => {
    const drawn = drawnWidths(250, 320, DEFAULT_GRAPH_OPTIONS);
    expect(drawn).toEqual({
      graph: MIN_GRAPH_COLUMN_WIDTH,
      description: 250 - MIN_GRAPH_COLUMN_WIDTH - 3 * MIN_COLUMN_WIDTH,
      date: MIN_COLUMN_WIDTH,
      author: MIN_COLUMN_WIDTH,
      commit: MIN_COLUMN_WIDTH,
    });
  });
});

describe('drawnWidths, below every floor', () => {
  it('draws Description at 0 in a table narrower than every floor', () => {
    const drawn = drawnWidths(100, 320, DEFAULT_GRAPH_OPTIONS);
    expect(drawn.graph).toBe(MIN_GRAPH_COLUMN_WIDTH);
    expect(drawn.description).toBe(0);
  });

  it('does not change the options it is given', () => {
    const options = { ...DEFAULT_GRAPH_OPTIONS };
    drawnWidths(300, 320, options);
    expect(options).toEqual(DEFAULT_GRAPH_OPTIONS);
  });
});

describe('draggedWidth', () => {
  it('adds the delta', () => {
    expect(draggedWidth(100, 40, 40, 600)).toBe(140);
    expect(draggedWidth(100, -40, 40, 600)).toBe(60);
  });

  it('stops at the floor, whether on it or past it', () => {
    expect(draggedWidth(100, -60, 40, 600)).toBe(40);
    expect(draggedWidth(100, -61, 40, 600)).toBe(40);
    expect(draggedWidth(100, -1000, 40, 600)).toBe(40);
  });

  it('stops at the ceiling, whether on it or past it', () => {
    expect(draggedWidth(100, 500, 40, 600)).toBe(600);
    expect(draggedWidth(100, 501, 40, 600)).toBe(600);
    expect(draggedWidth(100, 5000, 40, 600)).toBe(600);
  });

  it('is a whole number for a fractional delta', () => {
    expect(draggedWidth(100, 10.4, 40, 600)).toBe(110);
    expect(draggedWidth(100, 10.6, 40, 600)).toBe(111);
    expect(draggedWidth(100, -10.6, 40, 600)).toBe(89);
  });
});

describe('the limits of a width', () => {
  it('are 40 for a text column, 64 for Graph and 600 for a text column', () => {
    expect([MIN_COLUMN_WIDTH, MIN_GRAPH_COLUMN_WIDTH, MAX_COLUMN_WIDTH]).toEqual([40, 64, 600]);
  });

  it.each([
    [39, 40, false],
    [40, 40, true],
    [600, 40, true],
    [601, 40, false],
    [63, 64, false],
    [64, 64, true],
    [100.5, 40, false],
    [Number.NaN, 40, false],
    ['100', 40, false],
    [null, 40, false],
  ])('isWidth(%j, %i) is %s', (value, floor, expected) => {
    expect(isWidth(value, floor)).toBe(expected);
  });
});

describe('keptGraphOptions, keeping the columns', () => {
  it.each([
    ['dateColumn', false],
    ['authorColumn', false],
    ['commitColumn', false],
    ['dateWidth', 40],
    ['dateWidth', 600],
    ['authorWidth', 41],
    ['commitWidth', 599],
    ['graphWidth', 64],
    ['graphWidth', 600],
    ['graphWidth', 601],
    ['graphWidth', 10_000],
    ['graphWidth', null],
  ])('keeps %s as %j beside the other fields', (field, value) => {
    expect(keptGraphOptions({ [field]: value })).toEqual({
      ...DEFAULT_GRAPH_OPTIONS,
      [field]: value,
    });
    const record = { ...DEFAULT_GRAPH_OPTIONS, dateType: 'commit', dateColumn: false };
    expect(keptGraphOptions({ ...record, [field]: value })).toEqual({ ...record, [field]: value });
  });

  it('reads a record kept before the columns existed with their defaults, keeping its other fields', () => {
    const before = { dateType: 'commit', graphStyle: 'angular' };
    expect(keptGraphOptions(before)).toEqual({ ...DEFAULT_GRAPH_OPTIONS, ...before });
  });
});

describe('keptGraphOptions, refusing the columns', () => {
  it.each([
    ['dateColumn', 'true'],
    ['dateColumn', null],
    ['dateColumn', 1],
    ['authorColumn', 'false'],
    ['authorColumn', 0],
    ['commitColumn', []],
    ['dateWidth', 39],
    ['dateWidth', 601],
    ['dateWidth', 100.5],
    ['dateWidth', '132'],
    ['dateWidth', null],
    ['authorWidth', 39],
    ['authorWidth', 601],
    ['authorWidth', 148.1],
    ['authorWidth', null],
    ['commitWidth', 39],
    ['commitWidth', 601],
    ['commitWidth', 84.5],
    ['commitWidth', null],
    ['graphWidth', 63],
    ['graphWidth', 10_001],
    ['graphWidth', 100.5],
    ['graphWidth', '100'],
    ['graphWidth', Number.NaN],
  ])('refuses %s as %j', (field, value) => {
    expect(keptGraphOptions({ [field]: value })).toBeNull();
  });
});

describe('automaticGraphWidth', () => {
  const text = 132 + 148 + 84;
  const aligned = {
    ...DEFAULT_GRAPH_OPTIONS,
    labelAlignment: 'branches-graph-tags-right' as const,
  };
  const noDate = { ...DEFAULT_GRAPH_OPTIONS, dateColumn: false };
  const room = 1060 + text + READABLE_DESCRIPTION_WIDTH;

  it.each([
    ['the need when the room holds it', room, 1060, DEFAULT_GRAPH_OPTIONS, 1060],
    ['a pixel less for a pixel short', room - 1, 1060, DEFAULT_GRAPH_OPTIONS, 1059],
    ['the floor of 320 in a narrow table', 700, 1060, DEFAULT_GRAPH_OPTIONS, 320],
    ['the need when it is under the floor', 100, 200, DEFAULT_GRAPH_OPTIONS, 200],
    ['the floor of 480 when aligned', 700, 1060, aligned, 480],
    ['the need in a table not measured', 0, 1060, DEFAULT_GRAPH_OPTIONS, 1060],
    ['room of the shown columns only', 1000, 1060, noDate, 1000 - 232 - 320],
    ['all the room with none shown', 1000, 1060, { ...DEFAULT_GRAPH_OPTIONS, ...none }, 680],
  ])('is %s', (_name, available, needed, options, expected) => {
    expect(automaticGraphWidth(available, needed, options)).toBe(expected);
  });
});

describe('graphDragCeiling', () => {
  const two = { ...DEFAULT_GRAPH_OPTIONS, authorColumn: false };
  it.each([
    [1265, DEFAULT_GRAPH_OPTIONS, 1265 - MIN_DESCRIPTION_WIDTH - 3 * MIN_COLUMN_WIDTH],
    [1265, two, 1265 - MIN_DESCRIPTION_WIDTH - 2 * MIN_COLUMN_WIDTH],
    [100, DEFAULT_GRAPH_OPTIONS, MIN_GRAPH_COLUMN_WIDTH],
    [50_000, DEFAULT_GRAPH_OPTIONS, MAX_GRAPH_COLUMN_WIDTH],
    [0, DEFAULT_GRAPH_OPTIONS, MAX_GRAPH_COLUMN_WIDTH],
  ])('for a table of %i is %j', (available, options, expected) => {
    expect(graphDragCeiling(available, options)).toBe(expected);
  });
});
