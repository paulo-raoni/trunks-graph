import { describe, expect, it } from 'vitest';

import { DEFAULT_GRAPH_OPTIONS, DEFAULT_LANE_COLOURS, keptGraphOptions } from './index';

const DATE_TYPES = ['author', 'commit'];
const DATE_FORMATS = ['date-time', 'date', 'iso-date-time', 'iso-date', 'relative'];
const BRANCH_LABELS = ['combined', 'separate'];
/** The defaults of every field after the first four: the look's and the uncommitted row's and muting's. */
const LOOK = {
  uncommittedChanges: 'uncommitted-row',
  muteMergeCommits: true,
  muteNotAncestorsOfHead: false,
  graphStyle: 'rounded',
  labelAlignment: 'normal',
  ...{ dateColumn: true, authorColumn: true, commitColumn: true, dateWidth: 132, authorWidth: 148 },
  ...{ commitWidth: 84, graphWidth: null, hiddenMenuActions: [] },
  laneColours: [
    '#3d7fd6',
    '#d9534f',
    '#3fa34d',
    '#a86fd0',
    '#e08b2f',
    '#2aa9a0',
    '#c2569a',
    '#8a8f3a',
  ],
};
const COLOURS = [
  ...['#000000', '#111111', '#222222', '#333333'],
  ...['#444444', '#555555', '#666666', '#abcdef'],
];

describe('the defaults', () => {
  it('are the author date, as date and time, local and remote branches combined, remote HEADs shown', () => {
    expect(DEFAULT_GRAPH_OPTIONS).toEqual({
      dateType: 'author',
      dateFormat: 'date-time',
      branchLabels: 'combined',
      showRemoteHeads: true,
      ...LOOK,
    });
  });

  it('are frozen', () => {
    expect(Object.isFrozen(DEFAULT_GRAPH_OPTIONS)).toBe(true);
  });
});

describe('keptGraphOptions', () => {
  it.each(DATE_TYPES)('keeps the date type %s', (dateType) => {
    expect(keptGraphOptions({ dateType, dateFormat: 'date' })).toEqual({
      dateType,
      dateFormat: 'date',
      branchLabels: 'combined',
      showRemoteHeads: true,
      ...LOOK,
    });
  });

  it.each(DATE_FORMATS)('keeps the date format %s', (dateFormat) => {
    expect(keptGraphOptions({ dateType: 'commit', dateFormat })).toEqual({
      dateType: 'commit',
      dateFormat,
      branchLabels: 'combined',
      showRemoteHeads: true,
      ...LOOK,
    });
  });
});

describe('keptGraphOptions, with branch labels', () => {
  it.each(BRANCH_LABELS)('keeps the branch labels %s', (branchLabels) => {
    expect(keptGraphOptions({ dateType: 'commit', dateFormat: 'date', branchLabels })).toEqual({
      dateType: 'commit',
      dateFormat: 'date',
      branchLabels,
      showRemoteHeads: true,
      ...LOOK,
    });
  });

  it('answers a new object holding the known fields alone', () => {
    const given = {
      dateType: 'commit',
      dateFormat: 'iso-date',
      branchLabels: 'separate',
      extra: 1,
    };
    const answer = keptGraphOptions(given);
    expect(answer).toEqual({
      dateType: 'commit',
      dateFormat: 'iso-date',
      branchLabels: 'separate',
      showRemoteHeads: true,
      ...LOOK,
    });
    expect(answer).not.toHaveProperty('extra');
    expect(answer).not.toBe(given);
    expect(keptGraphOptions(DEFAULT_GRAPH_OPTIONS)).toEqual(DEFAULT_GRAPH_OPTIONS);
  });
});

describe('keptGraphOptions, with an absent field', () => {
  it('reads a field that is absent as its default and keeps the other', () => {
    expect(keptGraphOptions({ dateType: 'commit' })).toEqual({
      dateType: 'commit',
      dateFormat: 'date-time',
      branchLabels: 'combined',
      showRemoteHeads: true,
      ...LOOK,
    });
    expect(keptGraphOptions({ dateFormat: 'relative' })).toEqual({
      dateType: 'author',
      dateFormat: 'relative',
      branchLabels: 'combined',
      showRemoteHeads: true,
      ...LOOK,
    });
    expect(keptGraphOptions({ branchLabels: 'separate' })).toEqual({
      dateType: 'author',
      dateFormat: 'date-time',
      branchLabels: 'separate',
      showRemoteHeads: true,
      ...LOOK,
    });
    expect(keptGraphOptions({})).toEqual(DEFAULT_GRAPH_OPTIONS);
  });
});

describe('keptGraphOptions, with remote HEADs', () => {
  it.each([true, false])('keeps remote HEADs %j', (showRemoteHeads) => {
    expect(keptGraphOptions({ showRemoteHeads })).toEqual({
      ...DEFAULT_GRAPH_OPTIONS,
      showRemoteHeads,
      ...LOOK,
    });
  });

  it('reads remote HEADs that are absent as shown, and keeps the other fields', () => {
    expect(keptGraphOptions({ dateType: 'commit' })).toEqual({
      ...DEFAULT_GRAPH_OPTIONS,
      dateType: 'commit',
      showRemoteHeads: true,
      ...LOOK,
    });
  });

  it('keeps remote HEADs beside every other field', () => {
    expect(
      keptGraphOptions({
        dateType: 'commit',
        dateFormat: 'relative',
        branchLabels: 'separate',
        showRemoteHeads: false,
      }),
    ).toEqual({
      dateType: 'commit',
      dateFormat: 'relative',
      branchLabels: 'separate',
      showRemoteHeads: false,
      ...LOOK,
    });
  });
});

describe('keptGraphOptions, refusing', () => {
  it.each([
    ['a date type that is not one of the two', { dateType: 'both', dateFormat: 'date' }],
    ['a date type of the wrong type', { dateType: 1, dateFormat: 'date' }],
    ['a null date type', { dateType: null, dateFormat: 'date' }],
    ['a date format that is not one of the five', { dateType: 'author', dateFormat: 'long' }],
    ['a date format of the wrong type', { dateType: 'author', dateFormat: 5 }],
    ['a null date format', { dateType: 'author', dateFormat: null }],
    ['an unknown date format beside an absent date type', { dateFormat: 'bogus' }],
    ['an unknown date type beside an absent date format', { dateType: 'bogus' }],
    ['a date type spelt in capitals', { dateType: 'Author', dateFormat: 'date' }],
    ['branch labels that are not one of the two', { branchLabels: 'merged' }],
    ['branch labels of the wrong type', { branchLabels: true }],
    ['null branch labels', { branchLabels: null }],
    ['remote HEADs of the wrong type', { showRemoteHeads: 'true' }],
    ['remote HEADs as the string false', { showRemoteHeads: 'false' }],
    ['remote HEADs as a number', { showRemoteHeads: 1 }],
    ['remote HEADs as zero', { showRemoteHeads: 0 }],
    ['null remote HEADs', { showRemoteHeads: null }],
    [
      'good options beside remote HEADs of the wrong type',
      { dateType: 'commit', showRemoteHeads: [] },
    ],
    ['branch labels spelt in capitals', { branchLabels: 'Combined' }],
    [
      'good dates beside unknown branch labels',
      { dateType: 'commit', dateFormat: 'date', branchLabels: 'x' },
    ],
  ])('refuses a record with %s', (_name, record) => {
    expect(keptGraphOptions(record)).toBeNull();
  });

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['a string', 'author'],
    ['a number', 1],
    ['a boolean', true],
    ['an array', ['author', 'date-time']],
    ['an empty array', []],
  ])('refuses %s', (_name, value) => {
    expect(keptGraphOptions(value)).toBeNull();
  });
});

describe('keptGraphOptions, with how the graph looks', () => {
  it.each(['rounded', 'angular'])('keeps the graph style %s', (graphStyle) => {
    expect(keptGraphOptions({ graphStyle })).toEqual({ ...DEFAULT_GRAPH_OPTIONS, graphStyle });
  });

  it.each(['normal', 'branches-left-tags-right', 'branches-graph-tags-right'])(
    'keeps the label alignment %s',
    (labelAlignment) => {
      expect(keptGraphOptions({ labelAlignment })).toEqual({
        ...DEFAULT_GRAPH_OPTIONS,
        labelAlignment,
      });
    },
  );

  it('keeps eight colours, as a new list, and every other field beside them', () => {
    const answer = keptGraphOptions({ dateType: 'commit', laneColours: COLOURS });
    expect(answer).toEqual({ ...DEFAULT_GRAPH_OPTIONS, dateType: 'commit', laneColours: COLOURS });
    expect(answer?.laneColours).not.toBe(COLOURS);
  });

  it('reads the three fields that are absent as their defaults', () => {
    expect(keptGraphOptions({ dateType: 'commit' })).toEqual({
      ...LOOK,
      dateType: 'commit',
      dateFormat: 'date-time',
      branchLabels: 'combined',
      showRemoteHeads: true,
    });
  });
});

describe('the default lane colours', () => {
  it('are the eight, frozen, as the default record holds them', () => {
    expect(DEFAULT_LANE_COLOURS).toEqual(LOOK.laneColours);
    expect(Object.isFrozen(DEFAULT_LANE_COLOURS)).toBe(true);
    expect(DEFAULT_GRAPH_OPTIONS.laneColours).toBe(DEFAULT_LANE_COLOURS);
  });
});

describe('keptGraphOptions, refusing a look', () => {
  it.each([
    ['a graph style that is not one of the two', { graphStyle: 'round' }],
    ['a graph style of the wrong type', { graphStyle: 1 }],
    ['a null graph style', { graphStyle: null }],
    ['a label alignment that is not one of the three', { labelAlignment: 'left' }],
    ['a label alignment of the wrong type', { labelAlignment: true }],
    ['a null label alignment', { labelAlignment: null }],
    ['seven colours', { laneColours: COLOURS.slice(0, 7) }],
    ['nine colours', { laneColours: [...COLOURS, '#000000'] }],
    ['an upper-case digit', { laneColours: [...COLOURS.slice(0, 7), '#ABCDEF'] }],
    ['a three-digit colour', { laneColours: [...COLOURS.slice(0, 7), '#abc'] }],
    ['a colour name', { laneColours: [...COLOURS.slice(0, 7), 'red'] }],
    ['a colour that is not a string', { laneColours: [...COLOURS.slice(0, 7), 7] }],
    [
      'a colour that is a list of one colour',
      { laneColours: [...COLOURS.slice(0, 7), ['#aabbcc']] },
    ],
    ['a colour with a seventh digit', { laneColours: [...COLOURS.slice(0, 7), '#aabbcc0'] }],
    ['a colour with an eighth digit', { laneColours: [...COLOURS.slice(0, 7), '#aabbccdd'] }],
    ['a colour with text before it', { laneColours: [...COLOURS.slice(0, 7), 'x#aabbcc'] }],
    ['colours that are not a list', { laneColours: '#3d7fd6' }],
    ['null colours', { laneColours: null }],
    ['an object for colours', { laneColours: { length: 8 } }],
    ['good options beside a bad look', { dateType: 'commit', graphStyle: 'x' }],
  ])('refuses a record with %s', (_name, record) => {
    expect(keptGraphOptions(record)).toBeNull();
  });
});

describe('keptGraphOptions, with the uncommitted row and muting', () => {
  it.each([
    ['uncommittedChanges', 'uncommitted-row'],
    ['uncommittedChanges', 'checked-out-commit'],
    ['muteMergeCommits', true],
    ['muteMergeCommits', false],
    ['muteNotAncestorsOfHead', true],
    ['muteNotAncestorsOfHead', false],
  ])('keeps %s as %j, and the other two as they are', (field, value) => {
    expect(keptGraphOptions({ [field]: value })).toEqual({
      ...DEFAULT_GRAPH_OPTIONS,
      [field]: value,
    });
    const record = { ...DEFAULT_GRAPH_OPTIONS, dateType: 'commit', graphStyle: 'angular' };
    expect(keptGraphOptions({ ...record, [field]: value })).toEqual({ ...record, [field]: value });
  });

  it('reads a record kept before the three existed with their defaults, keeping its other fields', () => {
    const before = { dateType: 'commit', graphStyle: 'angular', laneColours: COLOURS };
    expect(keptGraphOptions(before)).toEqual({ ...DEFAULT_GRAPH_OPTIONS, ...before });
  });
});

describe('keptGraphOptions, refusing the uncommitted row and muting', () => {
  it.each([
    ['a drawing that is not one of the two', { uncommittedChanges: 'open-circle' }],
    ['a drawing of the wrong type', { uncommittedChanges: true }],
    ['a null drawing', { uncommittedChanges: null }],
    ['merge muting as the string true', { muteMergeCommits: 'true' }],
    ['null merge muting', { muteMergeCommits: null }],
    ['non-ancestor muting as the string false', { muteNotAncestorsOfHead: 'false' }],
    ['non-ancestor muting as zero', { muteNotAncestorsOfHead: 0 }],
    ['null non-ancestor muting', { muteNotAncestorsOfHead: null }],
    ['good options beside a bad drawing', { dateType: 'commit', uncommittedChanges: 'x' }],
    ['a good look beside bad merge muting', { graphStyle: 'angular', muteMergeCommits: [] }],
  ])('refuses a record with %s', (_name, record) => {
    expect(keptGraphOptions(record)).toBeNull();
  });
});
