import type { ShownReferences } from '../contracts/index';

/**
 * The three per-repository checkboxes of the Graph Options panel (E01-M02-S04):
 * Show Tags, Show Commits Only Referenced by Tags and Show Stashes.
 *
 * **They decide nothing.** What each switch does to the page read is
 * `src/contracts/shown-references.ts`'s; this module draws the boxes, shows the
 * switches a repository's page was read under, and reports a box that a person
 * changed. Each is a `label.bar__label` around an `input[type=checkbox]`, as the
 * Show Remote Branches checkbox is (`./branch-control.ts`), and the shell hands
 * the labels to the panel, which holds them after that one.
 *
 * Like it, each is in neither state, and disabled, until the first page says what
 * the repository keeps (`show`).
 */

/** The switches these boxes hold, in the order the panel shows them, with the words each says. */
const BOXES = [
  ['showTags', 'Show Tags'],
  ['showCommitsOnlyReferencedByTags', 'Show Commits Only Referenced by Tags'],
  ['showStashes', 'Show Stashes'],
] as const;

/** What the shell places in the panel and `./renderer.ts` drives. */
export interface ShownReferencesControl {
  /** The three labels, each around its checkbox, in the order the panel shows them. */
  readonly labels: readonly HTMLElement[];
  /** Check each box as `shown` says, and make them usable. */
  readonly show: (shown: ShownReferences) => void;
  /** Register what is called with the one switch a person changed, by name. */
  readonly onChange: (listener: (change: Partial<ShownReferences>) => void) => void;
}

/** Build the three checkboxes, indeterminate and disabled. */
export function mountShownReferences(): ShownReferencesControl {
  let listener: (change: Partial<ShownReferences>) => void = () => undefined;
  const inputs = BOXES.map(([name, words]) => {
    const label = document.createElement('label');
    label.className = 'bar__label graph-options__read';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.indeterminate = true;
    input.disabled = true;
    input.addEventListener('change', () => {
      listener({ [name]: input.checked });
    });
    label.append(input, words);
    return { label, input, name };
  });
  return {
    labels: inputs.map(({ label }) => label),
    show: (shown: ShownReferences): void => {
      for (const { input, name } of inputs) {
        input.indeterminate = false;
        input.checked = shown[name];
        input.disabled = false;
      }
    },
    onChange: (next: (change: Partial<ShownReferences>) => void): void => {
      listener = next;
    },
  };
}
