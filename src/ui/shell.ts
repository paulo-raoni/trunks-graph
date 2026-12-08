import { ThemeChoice } from '../contracts/index';
import type { Failure, UnkeptChoice } from '../contracts/index';

import { mountBranchControl } from './branch-control';
import type { BranchControl } from './branch-control';
import { mountCommitWalk } from './commit-walk';
import type { CommitWalkControl } from './commit-walk';
import { mountGraphOptions } from './graph-options';
import type { GraphOptionsControl } from './graph-options';
import { mountOpeningNotice } from './opening';
import type { OpeningShell } from './opening';
import { mountShownReferences } from './shown-references';
import type { ShownReferencesControl } from './shown-references';
import { failureHeadline, repositoryLabel } from './status-text';

/**
 * Everything in the window that is not the table: the control bar, the place the
 * table is mounted, and the view shown when something went wrong.
 *
 * It is deliberately a separate module from `./graph-table`, which
 * `mountGraphTable` owns from the root down — it calls `replaceChildren` on what
 * it is given — so the shell hands it a stage of its own rather than sharing an
 * element with it.
 *
 * Nothing here decides anything. It holds no bridge and no state beyond which of
 * its two panes is showing, which colour scheme it was told to show and which
 * notices are open, which is why the wiring is in `./renderer.ts` and
 * `./opening.ts`, and the wording of everything but the controls and the notices
 * is in `./status-text.ts`. The Branches dropdown is built by
 * `./branch-control.ts`, and the notice of an open by `./opening.ts`; both are
 * only placed here, and the notice is shown and taken away here, with the content
 * behind it held still (`mountContent`).
 *
 * Everything is built from elements and `textContent`, never from a markup
 * string, so a repository path and a message from git cannot be interpreted as
 * markup — the same rule `./row-element.ts` follows for a commit subject.
 */

/**
 * What the two controls say when they are resting. Exported because
 * `./renderer.ts` puts them back after a request, and a label read off the
 * element there would be whatever the element happened to show.
 */
export const OPEN_LABEL = 'Open Repository';
export const REFRESH_LABEL = 'Refresh';

/**
 * The colour-scheme control's name, and what each of its three choices says,
 * in the order the list shows them.
 */
const THEME_LABEL = 'Theme';
const THEME_CHOICES: readonly (readonly [ThemeChoice, string])[] = [
  [ThemeChoice.Light, 'Light'],
  [ThemeChoice.Dark, 'Dark'],
  [ThemeChoice.System, 'System'],
];

/** The `id` the theme control's visible label names it by. */
const THEME_ID = 'bar-theme';

/** What the control that closes a notice says. */
const CLOSE_LABEL = 'Close';

/**
 * What the shell hands `./renderer.ts` to drive it with. The notice of an open
 * (`./opening.ts`) is shown and taken away through {@link OpeningShell}.
 */
export interface Shell extends OpeningShell {
  /** The element `mountGraphTable` owns. */
  readonly stage: HTMLElement;
  /** The control that asks for a folder chooser. */
  readonly open: HTMLButtonElement;
  /** The control that re-reads the open repository. */
  readonly refresh: HTMLButtonElement;
  /** The Branches dropdown, and the Show Remote Branches checkbox, which the panel holds. */
  readonly branches: BranchControl;
  /** The per-repository checkboxes of the Graph Options panel: tags, tag-only commits, stashes. */
  readonly references: ShownReferencesControl;
  /** The list and the checkboxes that say how the log is walked, which the panel holds last. */
  readonly commitWalk: CommitWalkControl;
  /** The Graph Options button and its panel (E01-M02-S01). */
  readonly graphOptions: GraphOptionsControl;
  /**
   * The control that chooses the colour scheme. Disabled until
   * {@link Shell.showTheme} has been told which one is in force, so that it never
   * shows a choice that is not the one applied.
   */
  readonly theme: HTMLSelectElement;
  /**
   * Show `choice` in the control and apply it to the whole document at once:
   * `data-theme` on the root element is what `renderer.css` pins a scheme by.
   */
  readonly showTheme: (choice: ThemeChoice) => void;
  /** Show which repository the window is looking at, or that there is none. */
  readonly showPath: (path: string | null) => void;
  /** Replace the table with the failure, in git's own words. */
  readonly showFailure: (failure: Failure) => void;
  /** Put the table back. */
  readonly clearFailure: () => void;
  /**
   * Say that a choice could not be kept for the next start, in a notice under the
   * bar that stays until its Close control is used.
   */
  readonly showUnkept: (unkept: UnkeptChoice) => void;
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  made.className = className;
  return made;
}

function control(className: string, label: string): HTMLButtonElement {
  const button = element('button', className);
  button.type = 'button';
  button.textContent = label;
  return button;
}

/**
 * The colour-scheme control: a list of exactly three choices with a visible
 * label that names it, so it has an accessible name and is reached and changed
 * from the keyboard as every native list is.
 */
function themeControl(): { label: HTMLLabelElement; select: HTMLSelectElement } {
  const label = element('label', 'bar__theme-label');
  label.htmlFor = THEME_ID;
  label.textContent = THEME_LABEL;
  const select = element('select', 'bar__theme');
  select.id = THEME_ID;
  for (const [value, text] of THEME_CHOICES) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = text;
    select.append(option);
  }
  select.disabled = true;
  return { label, select };
}

/**
 * One notice of a choice not kept: the three things a person needs, in plain
 * words (what was not kept, that it still applies until the application closes,
 * and the file that could not be written), and a Close control, a button, so the
 * keyboard reaches it as it reaches the bar's.
 */
function unkeptNotice({ what, file }: UnkeptChoice): HTMLElement {
  const notice = element('div', 'notice');
  const text = element('p', 'notice__text');
  text.textContent =
    `The ${what} could not be kept. It still applies until the application closes, ` +
    `but the next start will not have it. This file could not be written: ${file}`;
  const close = control('bar__button', CLOSE_LABEL);
  close.addEventListener('click', () => {
    notice.remove();
  });
  notice.append(text, close);
  return notice;
}

/**
 * Whether a key pressed on `target` is a bar control's own: a target inside the
 * Branches control while its list is open, or inside the Graph Options control
 * while its panel is, which each close on Escape.
 */
function keepsEscape(parts: readonly HTMLElement[], target: EventTarget | null): boolean {
  return parts.some(
    (part) =>
      target instanceof Node &&
      part.contains(target) &&
      part.querySelector('[aria-expanded="true"]') !== null,
  );
}

/**
 * Put the stage and the failure view in one positioned area, `.content`, with the
 * notice of an open over them (E07-M01-S06), so that the notice covers whichever
 * of the two is shown, and nothing else; and answer how the notice is shown.
 *
 * What is behind it stays as it was, dimmed by the veil and **inert**: the
 * repository shown before stays where a person left it, so a cancel puts back
 * exactly what they saw, but nothing in it can be clicked, focused or scrolled
 * while another repository opens. A request made from it then could be answered
 * from the repository being opened, once its read has replaced the one shown
 * (`src/app/repository-host.ts`, *What can be in flight at once*): an inference
 * from that file, not a sequence this slice produced. The bar's path is dimmed
 * too, because it still names the repository shown and not the one opening.
 */
function mountContent(
  parts: { bar: HTMLElement; stage: HTMLElement; failure: HTMLElement },
  owners: readonly HTMLElement[],
): { content: HTMLElement; opening: OpeningShell } {
  const notice = mountOpeningNotice((target) => keepsEscape(owners, target));
  const content = element('div', 'content');
  content.append(parts.stage, parts.failure, notice.veil, notice.said);
  const hold = (opening: boolean): void => {
    parts.bar.classList.toggle('bar--opening', opening);
    parts.stage.inert = opening;
    parts.failure.inert = opening;
  };
  const opening: OpeningShell = {
    showOpening: (path: string): void => {
      notice.show(path);
      hold(true);
    },
    hideOpening: (): void => {
      notice.hide();
      hold(false);
    },
    onCancelOpening: notice.onCancel,
  };
  return { content, opening };
}

/** The failure view, hidden: a headline and git's message, in a `pre` for the reason below. */
function failureView(): { failure: HTMLElement; headline: HTMLElement; message: HTMLElement } {
  const failure = element('section', 'failure');
  const headline = element('h2', 'failure__headline');
  const message = element('pre', 'failure__message');
  failure.append(headline, message);
  failure.hidden = true;
  return { failure, headline, message };
}

/** The Graph Options panel, with the checkboxes that sit in it after its lists and the controls after Show Remote HEADs. */
function mountPanel(branches: BranchControl): {
  graphOptions: GraphOptionsControl;
  references: ShownReferencesControl;
  commitWalk: CommitWalkControl;
} {
  const references = mountShownReferences();
  const commitWalk = mountCommitWalk();
  const graph = mountGraphOptions(
    [branches.remotesLabel, ...references.labels],
    commitWalk.elements,
  );
  return { graphOptions: graph, references, commitWalk };
}

/**
 * Build the shell into `root` and answer the handles the wiring needs.
 *
 * The failure view is built now rather than when a failure arrives, for the
 * reason `./graph-table.ts` builds both of its states up front: creating
 * elements on the path between an event and the frame that shows it is work
 * inside the budget of `docs/ADR-0002-architecture-and-performance.md`
 * decision 6.
 *
 * git's message goes into a `pre`, because git writes more than one line —
 * `discoverGit`'s refusal lists every place it looked — and a message folded
 * onto one line is a message nobody reads to the end.
 *
 * The notices sit in a strip between the bar and the stage, in the flow of the
 * column, so a notice shortens the stage rather than covering any of it. The
 * strip is a `status` live region built now and kept, empty when no notice is
 * open, because live regions announce what is added to a region already in the
 * page, politely and without moving the focus; a region added with its text
 * already in it is not reliably announced (WAI-ARIA's guidance on live regions,
 * not measured here with a screen reader).
 *
 * The stage and the failure view sit in one area under the strip, with the notice
 * of an open over them (`mountContent`).
 */
export function mountShell(root: HTMLElement): Shell {
  const bar = element('header', 'bar');
  const path = element('span', 'bar__path');
  const open = control('bar__button bar__open', OPEN_LABEL);
  const refresh = control('bar__button bar__refresh', REFRESH_LABEL);
  refresh.disabled = true;
  const branches = mountBranchControl();
  const panel = mountPanel(branches);
  const theme = themeControl();
  const owners = [...branches.parts, panel.graphOptions.root];
  bar.append(path, open, refresh, ...owners, theme.label, theme.select);

  const notices = element('div', 'notices');
  notices.setAttribute('role', 'status');

  const stage = element('div', 'stage');

  const { failure, headline, message } = failureView();

  const { content, opening } = mountContent({ bar, stage, failure }, owners);

  root.replaceChildren(bar, notices, content);
  path.textContent = repositoryLabel(null);

  return {
    ...opening,
    stage,
    open,
    refresh,
    branches,
    ...panel,
    theme: theme.select,
    showTheme: (choice: ThemeChoice): void => {
      document.documentElement.dataset['theme'] = choice;
      theme.select.value = choice;
      theme.select.disabled = false;
    },
    showPath: (chosen: string | null): void => {
      path.textContent = repositoryLabel(chosen);
    },
    showFailure: (shown: Failure): void => {
      headline.textContent = failureHeadline(shown.kind);
      message.textContent = shown.message;
      stage.hidden = true;
      failure.hidden = false;
    },
    clearFailure: (): void => {
      failure.hidden = true;
      stage.hidden = false;
    },
    showUnkept: (unkept: UnkeptChoice): void => {
      notices.append(unkeptNotice(unkept));
    },
  };
}
