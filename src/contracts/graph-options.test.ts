import { describe, expect, it } from 'vitest';

import { DEFAULT_GRAPH_OPTIONS, keptGraphOptions } from './index';

const DATE_TYPES = ['author', 'commit'];
const DATE_FORMATS = ['date-time', 'date', 'iso-date-time', 'iso-date', 'relative'];
const BRANCH_LABELS = ['combined', 'separate'];

describe('the defaults', () => {
  it('are the author date, as date and time, local and remote branches combined, remote HEADs shown', () => {
    expect(DEFAULT_GRAPH_OPTIONS).toEqual({
      dateType: 'author',
      dateFormat: 'date-time',
      branchLabels: 'combined',
      showRemoteHeads: true,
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
    });
  });

  it.each(DATE_FORMATS)('keeps the date format %s', (dateFormat) => {
    expect(keptGraphOptions({ dateType: 'commit', dateFormat })).toEqual({
      dateType: 'commit',
      dateFormat,
      branchLabels: 'combined',
      showRemoteHeads: true,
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
    });
    expect(answer).not.toHaveProperty('extra');
    expect(answer).not.toBe(given);
    expect(keptGraphOptions(DEFAULT_GRAPH_OPTIONS)).toEqual(DEFAULT_GRAPH_OPTIONS);
  });

  it('reads a field that is absent as its default and keeps the other', () => {
    expect(keptGraphOptions({ dateType: 'commit' })).toEqual({
      dateType: 'commit',
      dateFormat: 'date-time',
      branchLabels: 'combined',
      showRemoteHeads: true,
    });
    expect(keptGraphOptions({ dateFormat: 'relative' })).toEqual({
      dateType: 'author',
      dateFormat: 'relative',
      branchLabels: 'combined',
      showRemoteHeads: true,
    });
    expect(keptGraphOptions({ branchLabels: 'separate' })).toEqual({
      dateType: 'author',
      dateFormat: 'date-time',
      branchLabels: 'separate',
      showRemoteHeads: true,
    });
    expect(keptGraphOptions({})).toEqual(DEFAULT_GRAPH_OPTIONS);
  });
});

describe('keptGraphOptions, with remote HEADs', () => {
  it.each([true, false])('keeps remote HEADs %j', (showRemoteHeads) => {
    expect(keptGraphOptions({ showRemoteHeads })).toEqual({
      ...DEFAULT_GRAPH_OPTIONS,
      showRemoteHeads,
    });
  });

  it('reads remote HEADs that are absent as shown, and keeps the other fields', () => {
    expect(keptGraphOptions({ dateType: 'commit' })).toEqual({
      ...DEFAULT_GRAPH_OPTIONS,
      dateType: 'commit',
      showRemoteHeads: true,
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
