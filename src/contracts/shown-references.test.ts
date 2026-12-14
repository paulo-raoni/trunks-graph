import { describe, expect, it } from 'vitest';

import { shownReferences, walksTags } from './index';
import type { BranchSelection } from './index';

const EVERY: BranchSelection = { branches: null, showRemoteBranches: true };

describe('the switches a selection carries', () => {
  it('are all shown when the three optional fields are absent', () => {
    expect(shownReferences(EVERY)).toEqual({
      showRemoteBranches: true,
      showTags: true,
      showCommitsOnlyReferencedByTags: true,
      showStashes: true,
    });
  });

  it('keep whether remote branches are shown, as it is', () => {
    expect(shownReferences({ branches: null, showRemoteBranches: false }).showRemoteBranches).toBe(
      false,
    );
    expect(shownReferences(EVERY).showRemoteBranches).toBe(true);
  });

  it.each(['showTags', 'showCommitsOnlyReferencedByTags', 'showStashes'] as const)(
    'read %s as true when true, as false when false and as true when absent',
    (name) => {
      const others = {
        showTags: true,
        showCommitsOnlyReferencedByTags: true,
        showStashes: true,
        showRemoteBranches: true,
      };
      expect(shownReferences({ ...EVERY, [name]: true })).toEqual(others);
      expect(shownReferences({ ...EVERY, [name]: false })).toEqual({ ...others, [name]: false });
      expect(shownReferences({ ...EVERY, [name]: undefined })).toEqual(others);
    },
  );

  it.each([null, 0, 1, 'false', 'true', [], {}])(
    'read the value %j that is not a boolean as shown',
    (value) => {
      const selection = {
        ...EVERY,
        showTags: value,
        showCommitsOnlyReferencedByTags: value,
        showStashes: value,
      } as unknown as BranchSelection;
      expect(shownReferences(selection)).toEqual({
        showRemoteBranches: true,
        showTags: true,
        showCommitsOnlyReferencedByTags: true,
        showStashes: true,
      });
    },
  );
});

describe('the switches a selection carries, read together', () => {
  it('are read from the three fields independently', () => {
    expect(
      shownReferences({ ...EVERY, showTags: false, showCommitsOnlyReferencedByTags: true }),
    ).toEqual({
      showRemoteBranches: true,
      showTags: false,
      showCommitsOnlyReferencedByTags: true,
      showStashes: true,
    });
    expect(
      shownReferences({ ...EVERY, showTags: true, showCommitsOnlyReferencedByTags: false }),
    ).toEqual({
      showRemoteBranches: true,
      showTags: true,
      showCommitsOnlyReferencedByTags: false,
      showStashes: true,
    });
  });
});

describe('whether the walk of every branch names --tags', () => {
  it.each([
    [true, true, true],
    [true, false, false],
    [false, true, false],
    [false, false, false],
  ])('with showTags %j and tag-only commits %j is %j', (showTags, only, expected) => {
    expect(walksTags({ ...EVERY, showTags, showCommitsOnlyReferencedByTags: only })).toBe(expected);
  });

  it('is true when both are absent, and when one is absent and the other is true', () => {
    expect(walksTags(EVERY)).toBe(true);
    expect(walksTags({ ...EVERY, showTags: true })).toBe(true);
    expect(walksTags({ ...EVERY, showCommitsOnlyReferencedByTags: true })).toBe(true);
  });

  it('is false when one is absent and the other is false', () => {
    expect(walksTags({ ...EVERY, showTags: false })).toBe(false);
    expect(walksTags({ ...EVERY, showCommitsOnlyReferencedByTags: false })).toBe(false);
  });

  it('does not depend on stashes or on remote branches', () => {
    expect(walksTags({ ...EVERY, showStashes: false })).toBe(true);
    expect(walksTags({ branches: null, showRemoteBranches: false })).toBe(true);
  });
});
