import { describe, expect, it } from 'vitest';

import { HASH_BYTE_LENGTH, menuGroupsOf, menuTargetAt, RefFlag, RefKind } from './index';
import type { MenuItem, MenuPage, MenuTarget, PointedLabel } from './index';

/**
 * A page of two commits written by hand whose references test the lookup of a tag's
 * flag (E05-M01-S03): row 0 holds a branch named `v1` listed before the tags, a
 * branch named `light` that carries the annotated bit, a lightweight tag `light` and an annotated tag `v1`, and row 1 a lightweight tag
 * that is also named `v1`. Only the annotated `v1` of row 0 is annotated.
 */
const REFS: readonly (readonly [RefKind, string, number, number])[] = [
  [RefKind.LocalHead, 'v1', 0, RefFlag.AnnotatedTag],
  [RefKind.LocalHead, 'light', 0, RefFlag.AnnotatedTag],
  [RefKind.Tag, 'light', 0, 0],
  [RefKind.Tag, 'v1', 0, RefFlag.AnnotatedTag],
  [RefKind.Tag, 'v1', 1, 0],
  [RefKind.Tag, 'only-on-row-one', 1, RefFlag.AnnotatedTag],
];

function page(): MenuPage {
  const nameOffsets = [0];
  for (const [, name] of REFS) {
    nameOffsets.push((nameOffsets.at(-1) ?? 0) + name.length);
  }
  return {
    commits: {
      count: 2,
      hashes: new Uint8Array(2 * HASH_BYTE_LENGTH),
      parentOffsets: new Uint32Array(3),
      parentIndices: new Uint32Array(0),
      authorId: new Uint32Array(2),
      committerId: new Uint32Array(2),
      authorTime: new Float64Array(2),
      commitTime: new Float64Array(2),
      authorTzMinutes: new Int16Array(2),
      commitTzMinutes: new Int16Array(2),
      subjectOffsets: new Uint32Array(3),
      subjects: '',
      people: { names: ['Ada'], emails: ['ada@example.invalid'] },
    },
    refs: {
      count: REFS.length,
      kind: Uint8Array.from(REFS, ([kind]) => kind),
      commitIndex: Uint32Array.from(REFS, ([, , commit]) => commit),
      nameOffsets: Uint32Array.from(nameOffsets),
      names: REFS.map(([, name]) => name).join(''),
      flags: Uint8Array.from(REFS, ([, , , flags]) => flags),
    },
    workingTree: {
      hasChanges: false,
      changedFileCount: 0,
      untrackedFileCount: 0,
      headCommitIndex: 0,
      headRefName: 'v1',
      isDetached: false,
    },
  };
}

const tag = (name: string): PointedLabel => ({ kind: RefKind.Tag, name, remote: null });

describe('menuTargetAt on a tag', () => {
  it.each<readonly [string, number, string, boolean]>([
    ['an annotated tag, found past a branch of its name', 0, 'v1', true],
    ['a lightweight tag on the same row', 0, 'light', false],
    ['a lightweight tag of the annotated tag’s name on another row', 1, 'v1', false],
    ['an annotated tag of another row, asked for on this one', 0, 'only-on-row-one', false],
    ['an annotated tag on its own row', 1, 'only-on-row-one', true],
  ])('names %s', (_what, row, name, annotated) => {
    expect(menuTargetAt(page(), row, tag(name))).toEqual({ kind: 'tag', name, annotated });
  });

  it('names a tag that is not on the page lightweight', () => {
    expect(menuTargetAt(page(), 0, tag('absent'))).toEqual({
      kind: 'tag',
      name: 'absent',
      annotated: false,
    });
  });
});

const item = (action: MenuItem['action'], label: string, opensDialog: boolean): MenuItem => ({
  action,
  label,
  opensDialog,
});
const COPY = item('copy-tag-name', 'Copy Tag Name to Clipboard', false);
const ARCHIVE = item('create-archive', 'Create Archive...', true);

describe('menuGroupsOf for a tag', () => {
  const groups = (target: MenuTarget): ReturnType<typeof menuGroupsOf> =>
    menuGroupsOf(target, () => false);

  it('lists View Details and Create Archive, a divider and the copy for an annotated tag', () => {
    expect(groups({ kind: 'tag', name: 'v1', annotated: true })).toEqual([
      [item('view-tag-details', 'View Details...', true), ARCHIVE],
      [COPY],
    ]);
  });

  it('lists Create Archive, a divider and the copy for a lightweight tag', () => {
    expect(groups({ kind: 'tag', name: 'v1', annotated: false })).toEqual([[ARCHIVE], [COPY]]);
  });
});
