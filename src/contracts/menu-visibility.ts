/**
 * Which entries of the graph's context menus are hidden (E05-M01-S05): the keys a
 * choice is kept by, how a stored list is read, how one checkbox changes it, and
 * which entries a menu then lists.
 *
 * **Why this ring.** Which entry is the one a person hid, and whether a menu is
 * left with nothing to list, are decisions that can be wrong with every other gate
 * green, and `docs/ADR-0002-architecture-and-performance.md` decision 1 keeps every
 * such decision out of `src/ui/`. This module imports only its siblings, and from
 * nothing of `./context-menus`, not even a type: `./graph-options` imports this module and
 * is itself reached from `./context-menus` by way of `./branch-menu`, `./shown-references` and
 * `./ipc`, so a type import would close a cycle (`no-circular` of `gates:boundaries`, measured
 * on this module's first version), and the main process's bundle would take in the menus' code.
 * What it reads of a menu is the shape of a target's `kind` and of an entry's `action`.
 *
 * **Adding an action to a menu.** Its key goes into {@link MenuActionKey} and into
 * {@link MENU_ACTION_KEYS}, in the place the menu lists it; the test of this module
 * compares the list with what `menuGroupsOf` gives and goes red when they differ.
 * The Graph Options panel then holds a checkbox for the key.
 */

/** The five targets that have a menu, which are the `kind` of a `MenuTarget`. */
export type MenuName = 'commit' | 'branch' | 'remote-branch' | 'tag' | 'stash';

/** One entry of one menu: the menu, `:`, then the entry's action. */
export type MenuActionKey =
  | 'commit:copy-commit-hash'
  | 'commit:copy-commit-subject'
  | 'branch:select-branch'
  | 'branch:create-archive'
  | 'branch:copy-branch-name'
  | 'remote-branch:select-branch'
  | 'remote-branch:create-archive'
  | 'remote-branch:copy-branch-name'
  | 'tag:view-tag-details'
  | 'tag:create-archive'
  | 'tag:copy-tag-name'
  | 'stash:copy-stash-name'
  | 'stash:copy-stash-hash';

/** Every entry a person can hide, in each menu's own order. */
export const MENU_ACTION_KEYS: readonly MenuActionKey[] = /* @__PURE__ */ Object.freeze([
  'commit:copy-commit-hash',
  'commit:copy-commit-subject',
  'branch:select-branch',
  'branch:create-archive',
  'branch:copy-branch-name',
  'remote-branch:select-branch',
  'remote-branch:create-archive',
  'remote-branch:copy-branch-name',
  'tag:view-tag-details',
  'tag:create-archive',
  'tag:copy-tag-name',
  'stash:copy-stash-name',
  'stash:copy-stash-hash',
]);

/**
 * The hidden entries `value` holds, or `null` when it is not a list of strings. The
 * answer is a new list of the keys of {@link MENU_ACTION_KEYS} that `value` holds, in
 * that order and each once; any other string is dropped, because a later build adds
 * keys and the record is shared by every build on one user-data directory.
 */
export function hiddenMenuActionsOf(value: unknown): readonly MenuActionKey[] | null {
  if (!Array.isArray(value) || !value.every((entry) => typeof entry === 'string')) {
    return null;
  }
  return MENU_ACTION_KEYS.filter((key) => value.includes(key));
}

/** The hidden entries after the checkbox of `key` changed: hidden unless `shown`, in {@link MENU_ACTION_KEYS}' order. */
export function withMenuAction(
  hidden: readonly MenuActionKey[],
  key: MenuActionKey,
  shown: boolean,
): readonly MenuActionKey[] {
  return MENU_ACTION_KEYS.filter((each) => (each === key ? !shown : hidden.includes(each)));
}

/**
 * `groups` without the entries hidden for `target`'s menu, and without the groups
 * that leaves empty, so no divider stands at an end or beside another. An entry is
 * named by the target's `kind`, `:` and the entry's action.
 */
export function visibleGroupsOf<Item extends { readonly action: string }>(
  target: { readonly kind: string },
  groups: readonly (readonly Item[])[],
  hidden: readonly MenuActionKey[],
): readonly (readonly Item[])[] {
  return groups
    .map((group) =>
      group.filter(({ action }) => !hidden.some((key) => key === `${target.kind}:${action}`)),
    )
    .filter((group) => group.length > 0);
}
