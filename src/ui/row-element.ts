import { labelPlace, RefKind } from '../contracts/index';
import type { LabelPlace } from '../contracts/index';

import { inboxIcon } from './inbox-icon';
import { DEFAULT_LOOK, laneColour } from './palette';
import type { GraphLook } from './palette';
import { branchIcon, tagIcon } from './ref-icons';
import type { RowLabel, RowView } from './row-model';

/**
 * One element of the row pool: the five cells of a row, built once and
 * **rewritten in place** for as long as the window is open.
 *
 * Nothing here creates or destroys a row. `createRowElement` is called once per
 * pool slot when the view is mounted or the window is resized, and `writeRow`
 * is called when a slot's row index changes — which, with the modulo assignment
 * in `./geometry`, is once per row that enters the view rather than once per
 * row on screen. Scrolling by one row rewrites one element.
 *
 * Everything is assembled from elements and `textContent`, never from a markup
 * string, so no path in the renderer can interpret a subject or a branch name as
 * markup. The document's content security policy forbids inline script; this is
 * the same rule applied to the code that runs after it. Colours reach the DOM
 * through `style.setProperty`, which is the CSSOM rather than a `style`
 * attribute, and is therefore not what `style-src 'self'` refuses.
 */

/** The class that gives a label its shape, by kind. */
const LABEL_CLASS: Readonly<Record<RefKind, string>> = {
  [RefKind.LocalHead]: 'ref ref--head',
  [RefKind.RemoteBranch]: 'ref ref--remote',
  [RefKind.Tag]: 'ref ref--tag',
  [RefKind.RemoteSymbolicHead]: 'ref ref--remote-head',
  [RefKind.Stash]: 'ref ref--stash',
};

/** Every kind of label. */
const LABEL_KINDS: readonly RefKind[] = [
  RefKind.LocalHead,
  RefKind.RemoteBranch,
  RefKind.Tag,
  RefKind.RemoteSymbolicHead,
  RefKind.Stash,
];

/**
 * The kind of label `element` is, read back from the classes `labelElement` gave it, or
 * `null` when it is not a label. Called on a right-click only (E05-M01-S01), so no row
 * write pays for it: the element carries nothing but what it already has.
 */
export function labelKindOf(element: Element): RefKind | null {
  const selector = (kind: RefKind): string => `.${LABEL_CLASS[kind].replaceAll(' ', '.')}`;
  return LABEL_KINDS.find((kind) => element.matches(selector(kind))) ?? null;
}

/** The icon on a label's square, by kind: a stash's tray, a tag's tag, a branch's branch. */
const LABEL_ICON: Readonly<Record<RefKind, () => SVGSVGElement>> = {
  [RefKind.LocalHead]: branchIcon,
  [RefKind.RemoteBranch]: branchIcon,
  [RefKind.Tag]: tagIcon,
  [RefKind.RemoteSymbolicHead]: branchIcon,
  [RefKind.Stash]: inboxIcon,
};

/** The cells of one row, kept so that writing one does not have to find them. */
export interface RowElement {
  readonly root: HTMLElement;
  readonly labels: HTMLElement;
  /** The labels placed in the Graph column, empty unless the alignment puts them there (E01-M02-S07). */
  readonly graphLabels: HTMLElement;
  /** The labels placed at the right of the Description column, empty under `normal`. */
  readonly rightLabels: HTMLElement;
  readonly headMark: HTMLElement;
  readonly subject: HTMLElement;
  readonly date: HTMLElement;
  readonly author: HTMLElement;
  readonly hash: HTMLElement;
}

function cell(className: string): HTMLElement {
  const element = document.createElement('div');
  element.className = className;
  return element;
}

/** Build one pool element. Called once per slot, never while scrolling. */
export function createRowElement(): RowElement {
  const root = cell('row');
  const headMark = document.createElement('span');
  headMark.className = 'row__head-mark';
  headMark.hidden = true;
  headMark.setAttribute('aria-hidden', 'true');
  const labels = document.createElement('span');
  labels.className = 'row__refs';
  const subject = document.createElement('span');
  subject.className = 'row__subject';
  const graph = cell('row__graph');
  const graphLabels = part('row__graph-labels');
  graph.append(graphLabels);
  const rightLabels = part('row__refs-right');
  const description = cell('row__cell row__description');
  description.append(headMark, labels, subject, rightLabels);
  const date = cell('row__cell row__date');
  const author = cell('row__cell row__author');
  const hash = cell('row__cell row__hash');
  root.append(graph, description, date, author, hash);
  return { root, labels, graphLabels, rightLabels, headMark, subject, date, author, hash };
}

/** A new empty `span` of class `className`. */
function part(className: string): HTMLElement {
  const element = document.createElement('span');
  element.className = className;
  return element;
}

/**
 * One label, as the reference extension was seen to draw it (E04-M01-S14,
 * E01-M02-S03): a square of the lane's colour holding the kind's icon, then the
 * name, and for each remote combined into it a thin divider and a section holding
 * the remote's name. Every part is one element; the icon holds no text, so a label
 * of one section reads its name as its whole text.
 */
function labelElement(label: RowLabel, colour: string): HTMLElement {
  const element = document.createElement('span');
  element.className = label.checkedOut
    ? `${LABEL_CLASS[label.kind]} ref--checked-out`
    : LABEL_CLASS[label.kind];
  element.style.setProperty('--ref-colour', colour);
  const icon = part('ref__icon');
  icon.append(LABEL_ICON[label.kind]());
  const name = part('ref__name');
  name.textContent = label.name;
  element.append(icon, name);
  for (const remote of label.remotes) {
    const section = part('ref__remote');
    section.textContent = remote;
    element.append(part('ref__divider'), section);
  }
  return element;
}

/**
 * The labels of `view`, built, by the place `look`'s alignment gives each: the
 * one function the row write and the Graph column's width both build labels with
 * (E01-M02-S07), so what is measured is what is placed.
 */
export function placedLabels(
  view: RowView,
  look: GraphLook,
): Readonly<Record<LabelPlace, HTMLElement[]>> {
  const colour = laneColour(view.colourIndex, look.colours);
  const placed: Record<LabelPlace, HTMLElement[]> = { graph: [], description: [], right: [] };
  for (const label of view.labels) {
    placed[labelPlace(label.kind, look.alignment)].push(labelElement(label, colour));
  }
  return placed;
}

/**
 * Put `view` into `element` and move it to `top`, measured inside the spacer.
 *
 * The move is a `transform` rather than a `top`, so the browser reuses the
 * layer it already has instead of laying the row out again
 * (`docs/ADR-0002-architecture-and-performance.md` decision 5).
 *
 * `look` says which colours and which alignment are in force, and `graphLeft`
 * is the left edge, in the Graph column, of the labels it places there; without
 * them the row is written as the defaults write it. `muted` puts the row's text in the
 * muted grey (E01-M02-S06); its labels and its graph are not touched.
 */
export function writeRow(
  element: RowElement,
  view: RowView,
  top: number,
  look = DEFAULT_LOOK,
  graphLeft = 0,
  muted = false,
): void {
  const colour = laneColour(view.colourIndex, look.colours);
  const placed = placedLabels(view, look);
  element.root.style.transform = `translateY(${String(top)}px)`;
  element.root.classList.toggle('row--uncommitted', view.isUncommitted);
  element.root.classList.toggle('row--muted', muted);
  element.headMark.hidden = !view.isHead;
  element.headMark.style.setProperty('--ref-colour', colour);
  element.labels.replaceChildren(...placed.description);
  element.graphLabels.replaceChildren(...placed.graph);
  element.graphLabels.style.setProperty('--labels-left', `${String(graphLeft)}px`);
  element.rightLabels.replaceChildren(...placed.right);
  element.subject.textContent = view.description;
  element.date.textContent = view.date;
  element.author.textContent = view.author;
  element.hash.textContent = view.hash;
}
