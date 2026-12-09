import { entryAt } from '../contracts/column-read';
import { tooltipMaxWidth, tooltipPlace, vertexTooltipOf } from '../contracts/index';
import type { GraphPage, VertexTooltip } from '../contracts/index';

import { gapRow } from './details-panel';
import type { PanelState } from './details-panel';
import { HOVERED_VERTEX_RADIUS, laneCentreX, rowTopY, ROW_HEIGHT, vertexRowAt } from './geometry';
import { laneColour } from './palette';
import type { PoolState } from './pool-rows';
import { element } from './table-build';

/**
 * The vertex tooltip (E01-M02-S08): the box that says what contains a commit while
 * the pointer rests on its vertex, and the hit test that decides which vertex that is.
 *
 * It holds no rule. What the box says and where it goes are `vertexTooltipOf`,
 * `tooltipMaxWidth` and `tooltipPlace` of `src/contracts/vertex-tooltip.ts`; this
 * module builds the box from elements and `textContent`, measures it, applies the
 * answer, and finds the vertex from a `mousemove`.
 *
 * **One redraw per change of hovered vertex, and nothing on a timer.** The box
 * shows when the pointer enters a vertex's hit circle and goes when it leaves it;
 * a click, a key, a scroll, a wheel, the pointer leaving the table, a page, a change of
 * options and a resize each hide it. Nothing here is requested per frame.
 */

/** The elements the hover reads and writes. */
export interface HoverParts {
  readonly view: HTMLElement;
  readonly scroll: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly tooltip: HTMLElement;
}

/** What the hover reads and writes of the table's state. */
export interface HoverState extends PoolState, Pick<PanelState, 'page' | 'schedule'> {
  /** Whether the page drawn follows only first parents, which decides the HEAD line. */
  firstParentOnly: boolean;
}

/** The box, built once when the view is mounted, hidden until a vertex is hovered. */
export function createTooltip(): HTMLElement {
  const root = element('div', 'graph__tooltip');
  root.setAttribute('role', 'tooltip');
  root.hidden = true;
  root.append(element('div', 'tooltip__body'));
  return root;
}

/** A chip: a reference's name, and after it each remote of a combined branch, in italic. */
function chipOf(name: string, remotes: readonly string[] = []): HTMLElement {
  const chip = element('span', 'tooltip__chip');
  const label = element('span', 'tooltip__name');
  label.textContent = name;
  chip.append(label);
  for (const remote of remotes) {
    const divider = element('span', 'tooltip__divider');
    divider.textContent = ' | ';
    const part = element('span', 'tooltip__remote');
    part.textContent = remote;
    chip.append(divider, part);
  }
  return chip;
}

/** One line of the box with its text, a rule above it. */
function lineOf(...parts: (string | Node)[]): HTMLElement {
  const line = element('div', 'tooltip__line');
  line.append(...parts);
  return line;
}

/** The HEAD line: *This commit is included in* or *is not included in*, then the chip. */
function headLine(inHead: boolean): HTMLElement {
  const line = lineOf('This commit is ');
  if (!inHead) {
    const not = element('span', 'tooltip__not');
    not.textContent = 'not';
    line.append(not, ' ');
  }
  line.append('included in ', chipOf('HEAD'));
  return line;
}

/** A section: its heading, then one chip for each name. */
function sectionOf(heading: string, chips: readonly HTMLElement[]): HTMLElement {
  const title = element('span', 'tooltip__heading');
  title.textContent = heading;
  const row = element('div', 'tooltip__chips');
  row.append(...chips);
  const section = element('div', 'tooltip__section');
  section.append(title, row);
  return section;
}

/** The lines of the box for `tooltip`, the sections that apply only. */
function linesOf(tooltip: VertexTooltip): HTMLElement[] {
  const title = element('div', 'tooltip__title');
  title.textContent = `Commit ${tooltip.abbreviatedHash}`;
  const lines: HTMLElement[] = [title];
  if (tooltip.inHead !== null) {
    lines.push(headLine(tooltip.inHead));
  }
  if (tooltip.branches.length > 0) {
    lines.push(
      sectionOf(
        'Branches:',
        tooltip.branches.map((label) => chipOf(label.name, label.remotes)),
      ),
    );
  }
  if (tooltip.tags.length > 0) {
    lines.push(
      sectionOf(
        'Tags:',
        tooltip.tags.map((name) => chipOf(name)),
      ),
    );
  }
  if (tooltip.stashes.length > 0) {
    lines.push(
      sectionOf(
        'Stashes:',
        tooltip.stashes.map((name) => chipOf(name)),
      ),
    );
  }
  return lines;
}

/** Write `tooltip` into the box, bordered in `colour`. */
function writeTooltip(root: HTMLElement, tooltip: VertexTooltip, colour: string): void {
  root.style.setProperty('--tooltip-colour', colour);
  root.firstElementChild?.replaceChildren(...linesOf(tooltip));
}

/**
 * Show the box beside the vertex centred at (`x`, `y`) of the view's frame: measured
 * at the width the contracts allow, then placed where they say.
 */
function placeTooltip(parts: HoverParts, x: number, y: number): void {
  const root = parts.tooltip;
  const view = { width: parts.view.clientWidth, height: parts.view.clientHeight };
  root.style.maxWidth = `${String(tooltipMaxWidth(x, HOVERED_VERTEX_RADIUS, view.width))}px`;
  root.style.maxHeight = 'none';
  root.hidden = false;
  const box = { width: root.offsetWidth, height: root.offsetHeight };
  const place = tooltipPlace(x, y, HOVERED_VERTEX_RADIUS, box, view);
  root.style.left = `${String(place.left)}px`;
  root.style.top = `${String(place.top)}px`;
  root.style.maxHeight = `${String(place.maxHeight)}px`;
  // From the padding box, which starts a border below the box's top edge.
  root.style.setProperty('--tooltip-line', `${String(place.lineTop - 1)}px`);
}

/** The commit of layout row `row`: one less when the working tree is dirty, which adds row 0. */
function commitOf(page: GraphPage, row: number): number {
  return page.workingTree.hasChanges ? row - 1 : row;
}

/** Write and show the box for the vertex of layout row `row` of the page held. */
function showTooltip(parts: HoverParts, state: HoverState, page: GraphPage, row: number): void {
  const { branchLabels, showRemoteHeads } = state.options;
  const tooltip = vertexTooltipOf(page, commitOf(page, row), {
    branchLabels,
    showRemoteHeads,
    onlyFollowFirstParent: state.firstParentOnly,
  });
  const colour = laneColour(entryAt(page.layout.colourIndex, row), state.look.colours);
  writeTooltip(parts.tooltip, tooltip, colour);
  const top = rowTopY(row, parts.scroll.scrollTop, gapRow(state), state.height);
  placeTooltip(
    parts,
    parts.canvas.offsetLeft + laneCentreX(entryAt(page.layout.laneIndex, row)),
    parts.canvas.offsetTop + top + ROW_HEIGHT / 2,
  );
}

/**
 * Test (a) of the hit: the layout row of the pool element the event's target lies
 * in, or `-1` for a target that is no row, or lies inside a label or the area.
 */
function targetRow(state: Pick<PoolState, 'pool' | 'slotRows'>, event: MouseEvent): number {
  const target = event.target;
  if (!(target instanceof Element) || target.closest('.ref, .details') !== null) {
    return -1;
  }
  const row = target.closest('.row');
  const slot = state.pool.findIndex((made) => made.root === row);
  return slot < 0 ? -1 : entryAt(state.slotRows, slot);
}

/** Test (b) of the hit: whether (`x`, `y`) lies inside a box `width` by `height`. */
function within(x: number, y: number, width: number, height: number): boolean {
  return x >= 0 && y >= 0 && x < width && y < height;
}

/**
 * The layout row whose vertex the pointer of `event` is on, or `-1`, by four tests,
 * all required. (a) The target lies inside a row of the pool and outside a label and
 * the area. (b) The point, in the canvas's frame, lies inside the canvas's box, which
 * keeps out a vertex the canvas clips past the Graph column's right edge. (c)
 * `vertexRowAt`, with the area in force, answers a row, and it is the target's. (d) It
 * is not the uncommitted row. A pointer over the sticky head targets the head, so
 * (a) refuses it, and (b) and (c)'s comparison would too.
 */
export function hoveredRowAt(parts: HoverParts, state: HoverState, event: MouseEvent): number {
  const page = state.page;
  const row = targetRow(state, event);
  if (page === null || row < 0 || commitOf(page, row) < 0) {
    return -1;
  }
  const box = parts.canvas.getBoundingClientRect();
  const x = event.clientX - box.left;
  const y = event.clientY - box.top;
  if (!within(x, y, box.width, box.height)) {
    return -1;
  }
  const hit = vertexRowAt(x, y, parts.scroll.scrollTop, page.layout, gapRow(state), state.height);
  return hit === row ? row : -1;
}

/**
 * Make layout row `row` the hovered one, or none with `-1`: the box, the row's class
 * and, in the next frame, the larger vertex follow. Only a change does anything.
 */
export function setHovered(parts: HoverParts, state: HoverState, row: number): void {
  const page = state.page;
  if (row === state.hovered) {
    return;
  }
  state.hovered = row;
  for (const [slot, made] of state.pool.entries()) {
    made.root.classList.toggle('row--hovered', row >= 0 && entryAt(state.slotRows, slot) === row);
  }
  if (row < 0 || page === null) {
    parts.tooltip.hidden = true;
  } else {
    showTooltip(parts, state, page, row);
  }
  state.schedule();
}

/** Register what shows and hides the box: the pointer's moves, and every trigger that hides it. */
export function listenHover(parts: HoverParts, state: HoverState): void {
  const hide = (): void => {
    setHovered(parts, state, -1);
  };
  parts.scroll.addEventListener('mousemove', (event) => {
    setHovered(parts, state, hoveredRowAt(parts, state, event));
  });
  parts.scroll.addEventListener('mouseleave', hide);
  parts.scroll.addEventListener('wheel', hide, { passive: true });
  parts.scroll.addEventListener('scroll', hide, { passive: true });
  parts.scroll.addEventListener('click', hide);
  document.addEventListener('keydown', hide);
  new ResizeObserver(hide).observe(parts.view);
}

/** The member of the table's view the tooltip owns: what the page about to be shown follows. */
export function tooltipControlsOf(state: Pick<HoverState, 'firstParentOnly'>): {
  readonly setFirstParentOnly: (only: boolean) => void;
} {
  return {
    setFirstParentOnly: (only: boolean): void => {
      state.firstParentOnly = only;
    },
  };
}
