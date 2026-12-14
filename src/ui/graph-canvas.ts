import { entryAt } from '../contracts/column-read';
import { RowFlag, UNCOMMITTED_COLOUR } from '../contracts/index';
import type { GraphPage, LayoutRows } from '../contracts/index';

import {
  DETAILS_HEIGHT,
  gapLines,
  CHECKED_OUT_RING_RADIUS,
  gapSide,
  HOVERED_VERTEX_RADIUS,
  laneCentreX,
  NO_ROW,
  rowTopY,
  ROW_HEIGHT,
  segmentLines,
  STASH_CENTRE_RADIUS,
  UNCOMMITTED_DOTS,
  UNCOMMITTED_DOTS_PHASE,
  uncommittedArrival,
  VERTEX_RADIUS,
} from './geometry';
import { DEFAULT_LOOK, laneColour } from './palette';
import type { GraphLook } from './palette';

/**
 * The graph column, painted on **one canvas the size of the viewport**.
 *
 * Not the size of the content: a canvas as tall as two hundred thousand rows is
 * a texture no machine will allocate, and one canvas per row is the
 * element-per-row cost this whole design exists to avoid (`docs/ADR-0001-stack.md`
 * Axis 2, `docs/ADR-0002-architecture-and-performance.md` decision 5). So the
 * canvas does not scroll. It is positioned over the scrolling area and repainted
 * from the layout buffers with the scroll offset subtracted, which is why
 * `paintGraph` takes `scrollTop` and why every y below is in viewport
 * coordinates.
 *
 * The cost of one paint is the rows on screen times their segments, and nothing
 * else is read: no row above the viewport is touched, and a page ten times
 * longer paints the same number of lines. With the details of a row open
 * (E04-M01-S09) it also reads that row and the one after it, however far from the
 * viewport, because the area between them is drawn whenever any of it is on
 * screen; that is two rows more, once, and no more for a longer page.
 *
 * **The stylesheet gives the canvas an explicit height, and must.** A canvas is
 * a replaced element, so with `height: auto` it takes its intrinsic size and
 * `bottom` is ignored: measured in this lane, a canvas stretched between
 * `top: 24px` and `bottom: 0` inside a 681-pixel box came out **100 by 50**,
 * its default 2:1 ratio against the width it was given. Everything downstream
 * still worked and was simply wrong — ten pool elements instead of thirty-seven,
 * a viewport the arithmetic believed was one row tall — which is why the
 * end-to-end gate asserts the live row count against a bound it computes from
 * the measured height rather than against a number written down here.
 */

/** Width of a drawn line, in CSS pixels. */
const LINE_WIDTH = 1.6;

/**
 * Scratch for `segmentLines`, which writes a start point and at most two pieces
 * of six numbers, fourteen in all.
 *
 * Module-level and reused, which is the one piece of state in this file. It is
 * safe because a paint runs synchronously from its first line to its last and
 * nothing it calls can re-enter it, and it is here because the alternative — a
 * fresh array per segment per row per frame — is a few thousand short-lived
 * allocations a second while a finger is on the wheel.
 */
const scratch: number[] = new Array<number>(14).fill(0);

/**
 * Match the canvas's backing store to its box and to the display.
 *
 * `devicePixelRatio` is read on every paint rather than watched, because it is
 * one property read and it is the only thing correct under every way it can
 * move: a window dragged to a second monitor, an operating-system scaling change
 * and a browser zoom all land here, and not all three need fire a resize of the
 * element. Assigning `width` or `height` also clears the canvas and resets its
 * transform, so both are assigned only when they are actually wrong.
 */
export function resizeCanvas(canvas: HTMLCanvasElement, width: number, height: number): void {
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
}

/**
 * Stroke the path just built: as dots under the second uncommitted drawing
 * (`dotted`), whose dash is then put back, because the context keeps a line dash once
 * set and the rings, the other lanes' lines and the hovered vertex are stroked after
 * it. The dash offset is a constant ({@link UNCOMMITTED_DOTS_PHASE}), never a position
 * on the screen, so each stroke starts its dots at its own first point, which is fixed to
 * its row, and a row's dots move with the scroll exactly as the row does (E01-M02-S06).
 */
function strokePath(context: CanvasRenderingContext2D, dotted: boolean): void {
  if (dotted) {
    context.setLineDash(UNCOMMITTED_DOTS);
    context.lineDashOffset = UNCOMMITTED_DOTS_PHASE;
  }
  context.stroke();
  if (dotted) {
    context.setLineDash([]);
  }
}

/**
 * Whether the line of segment `segment` is the uncommitted row's grey one and the
 * look draws it dotted.
 */
function isDotted(rows: LayoutRows, segment: number, look: GraphLook): boolean {
  return look.uncommittedAtHead && entryAt(rows.segmentColour, segment) === UNCOMMITTED_COLOUR;
}

/**
 * Stroke the `halves` halves in `scratch` that are of one kind, the curved ones
 * when `curves` is true and the straight ones when it is false, in `colour`, dotted
 * when `dotted`.
 *
 * `segmentLines` and `gapLines` write every number of the path, control points
 * included, so this only strokes it: a half whose two ends share an `x` is a
 * `lineTo`, any other a `bezierCurveTo`. Under the angular style the control
 * points lie on the chord, so that `bezierCurveTo` draws the straight diagonal
 * (E01-M02-S07). A segment's two halves meet at the
 * centre height, so two of one kind are one stroke and a straight line through a
 * row has no join there. A segment with nothing of the kind asked for costs no
 * stroke.
 *
 * Painting the two kinds apart is what puts every vertical line over every curve
 * that crosses it: `paintGraph` paints all the curves first.
 */
function strokeHalves(
  context: CanvasRenderingContext2D,
  halves: number,
  colour: string,
  curves: boolean,
  dotted: boolean,
): void {
  let pen = false;
  for (let half = 0; half < halves; half += 1) {
    const at = 2 + 6 * half;
    const x = entryAt(scratch, at + 4);
    const y = entryAt(scratch, at + 5);
    if ((entryAt(scratch, at - 2) !== x) !== curves) {
      continue;
    }
    if (!pen) {
      context.strokeStyle = colour;
      context.beginPath();
      context.moveTo(entryAt(scratch, at - 2), entryAt(scratch, at - 1));
      pen = true;
    }
    if (curves) {
      const c = scratch;
      context.bezierCurveTo(
        entryAt(c, at),
        entryAt(c, at + 1),
        entryAt(c, at + 2),
        entryAt(c, at + 3),
        x,
        y,
      );
    } else {
      context.lineTo(x, y);
    }
  }
  if (pen) {
    strokePath(context, dotted);
  }
}

/**
 * The halves of one row's lines that are of one kind, each in its line's colour.
 * `side` is which side of an open area the row is on (`gapSide`).
 */
function paintRow(
  context: CanvasRenderingContext2D,
  rows: LayoutRows,
  row: number,
  top: number,
  curves: boolean,
  side: number,
  look: GraphLook,
): void {
  const last = entryAt(rows.segmentOffsets, row + 1);
  for (let segment = entryAt(rows.segmentOffsets, row); segment < last; segment += 1) {
    const halves = segmentLines(scratch, rows, row, segment, top, side, look.angular);
    const colour = laneColour(entryAt(rows.segmentColour, segment), look.colours);
    strokeHalves(context, halves, colour, curves, isDotted(rows, segment, look));
  }
}

/**
 * The lines across the area under `row`, which opens at `top`'s foot: every
 * segment of `row` that crosses its foot continues through the area in its own
 * colour, the uncommitted row's grey line included.
 */
function paintGap(
  context: CanvasRenderingContext2D,
  rows: LayoutRows,
  row: number,
  gapTop: number,
  curves: boolean,
  gap: number,
  look: GraphLook,
): void {
  const last = entryAt(rows.segmentOffsets, row + 1);
  for (let segment = entryAt(rows.segmentOffsets, row); segment < last; segment += 1) {
    const halves = gapLines(scratch, rows, row, segment, gapTop, gap, look.angular);
    const colour = laneColour(entryAt(rows.segmentColour, segment), look.colours);
    strokeHalves(context, halves, colour, curves, isDotted(rows, segment, look));
  }
}

/**
 * The half of the uncommitted row's line in the band of the row it ends at,
 * HEAD's: straight down the vertex's lane from the top edge to the dot, in the
 * uncommitted row's grey (`RowFlag.UncommittedAbove`, E04-M01-S14), dotted under the
 * second uncommitted drawing. A row that does not carry the bit paints nothing here.
 */
function paintUncommittedArrival(
  context: CanvasRenderingContext2D,
  rows: LayoutRows,
  row: number,
  top: number,
  look: GraphLook,
): void {
  if (!uncommittedArrival(scratch, rows, row, top)) {
    return;
  }
  context.strokeStyle = laneColour(UNCOMMITTED_COLOUR);
  context.beginPath();
  context.moveTo(entryAt(scratch, 0), entryAt(scratch, 1));
  context.lineTo(entryAt(scratch, 2), entryAt(scratch, 3));
  strokePath(context, look.uncommittedAtHead);
}

/**
 * Clear the inside of a ring at `(x, y)`, so that the background shows there and
 * no line drawn before it does: a line in the ring's own lane runs to its centre
 * (`segmentLines`), and the reference extension was seen to draw a stash's line
 * and the uncommitted row's from the ring's edge (E04-M01-S14). Every other
 * line passes a row's centre height in its own lane, at least half a lane,
 * 7 pixels, from the ring's centre, and each radius this is called with (3.5, 4.5
 * and the hovered 5) is under that.
 */
function clearInside(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
): void {
  context.globalCompositeOperation = 'destination-out';
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.fill();
  context.globalCompositeOperation = 'source-over';
}

/**
 * Whether the vertex of layout row `row` is drawn as a ring, with the background
 * showing inside: a stash's always; the uncommitted row's under the default drawing;
 * and HEAD's under the second one, while the uncommitted row is shown (`shown`,
 * decision 3 of E01-M02-S06: with a clean tree nothing differs from the default).
 */
function isRing(rows: LayoutRows, row: number, shown: boolean, look: GraphLook): boolean {
  const flags = entryAt(rows.flags, row);
  if ((flags & RowFlag.Stash) !== 0) {
    return true;
  }
  if (look.uncommittedAtHead) {
    return shown && (flags & RowFlag.Head) !== 0;
  }
  return shown && row === 0;
}

/**
 * The radius a vertex is drawn at: the hovered one's when `hovered`
 * ({@link HOVERED_VERTEX_RADIUS}), HEAD's ring's under the second uncommitted drawing
 * ({@link CHECKED_OUT_RING_RADIUS}), and {@link VERTEX_RADIUS} for every other.
 */
function radiusOf(
  rows: LayoutRows,
  row: number,
  shown: boolean,
  look: GraphLook,
  hovered: boolean,
): number {
  if (hovered) {
    return HOVERED_VERTEX_RADIUS;
  }
  const head = (entryAt(rows.flags, row) & RowFlag.Head) !== 0;
  return look.uncommittedAtHead && shown && head ? CHECKED_OUT_RING_RADIUS : VERTEX_RADIUS;
}

/**
 * The commit's own dot.
 *
 * Filled for a commit, and a ring for a stash and, by the drawing the options choose
 * (E01-M02-S06), for the uncommitted-changes row or for HEAD. By default the
 * uncommitted row's ring is grey and has nothing in it, HEAD's dot is filled, and a
 * stash's ring is in its lane's colour with a small filled disc at its centre, a
 * third of the ring's width across; the rings and the grey are as the reference
 * extension was seen to draw them (E04-M01-S14), and until then the uncommitted row's
 * outline was this project's own choice, in lane 0's colour. Under *Open Circle at the
 * Checked Out Commit* the uncommitted row is a small filled grey dot at
 * {@link VERTEX_RADIUS} and HEAD's row (`RowFlag.Head`) is a ring in its lane's colour
 * at {@link CHECKED_OUT_RING_RADIUS}, cleared inside, only while the uncommitted row is
 * shown. That ring replaces HEAD's dot under that drawing alone; it is not the ring
 * this project once drew around HEAD's filled dot, which the owner removed
 * (E01-M02-S02), and under the default HEAD is drawn as any commit's, the reference
 * extension having been seen to mark it by a circle beside the branch's label instead
 * (`./row-element`).
 *
 * Which row is the uncommitted one comes from `shown`, `workingTree.hasChanges`, not
 * from `RowFlag.Uncommitted`, for the reason `./row-model` gives: `hasChanges` is
 * what `src/contracts/graph-page.ts` makes the two row counts differ by, and the
 * flag belongs to the caller that prepends the row. Reading the two differently
 * is how the dot and the description end up disagreeing about the same row.
 *
 * `hovered` draws the vertex at {@link HOVERED_VERTEX_RADIUS} (E01-M02-S08); a stash's
 * centre disc and the disc cleared inside its ring scale with the radius, and at
 * {@link VERTEX_RADIUS} nothing is drawn that was not drawn before it was a parameter.
 */
function paintVertex(
  context: CanvasRenderingContext2D,
  rows: LayoutRows,
  row: number,
  top: number,
  shown: boolean,
  look: GraphLook,
  hovered = false,
): void {
  const colour = laneColour(entryAt(rows.colourIndex, row), look.colours);
  const x = laneCentreX(entryAt(rows.laneIndex, row));
  const y = top + ROW_HEIGHT / 2;
  const radius = radiusOf(rows, row, shown, look, hovered);
  const ring = isRing(rows, row, shown, look);
  context.strokeStyle = colour;
  context.fillStyle = colour;
  if (ring) {
    clearInside(context, x, y, radius);
  }
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  if (ring) {
    context.stroke();
  } else {
    context.fill();
  }
  if ((entryAt(rows.flags, row) & RowFlag.Stash) !== 0) {
    context.beginPath();
    context.arc(x, y, STASH_CENTRE_RADIUS * (radius / VERTEX_RADIUS), 0, Math.PI * 2);
    context.fill();
  }
}

/**
 * The top edge of the open area, or `null` when no area is open or none of it is
 * on screen: it needs no row of the drawn window, only the scroll offset.
 */
function gapTopOnScreen(
  rows: LayoutRows,
  open: number,
  scrollTop: number,
  height: number,
  gap: number,
): number | null {
  if (open < 0 || open >= rows.rowCount) {
    return null;
  }
  const top = rowTopY(open, scrollTop, open, gap) + ROW_HEIGHT;
  return top < height && top + gap > 0 ? top : null;
}

/**
 * Paint `count` rows starting at `first`, and the lines across the open area,
 * and nothing else.
 *
 * The caller has already decided which rows those are, from the scroll offset
 * and the viewport height (`./geometry`), so this reads exactly that slice of
 * the layout arrays, and the segments of the one row on either side of it,
 * which `segmentLines` reads to find where a line bends. It is the whole of the
 * drawing cost, and it is proportional to the viewport.
 *
 * `look` is the prepared colours and style of the options in force
 * (E01-M02-S07); without it the drawing is the defaults', as before it existed.
 *
 * **The area (E04-M01-S09).** When the details of row `open` are showing, every
 * row after it is drawn `gap` lower, the area's height in force (`rowTopY`), and the lines of the
 * gap between `open` and the row after it are drawn by `gapLines` whenever any of
 * the gap is on screen, **whether or not either row is drawn**: the area may fill
 * the view with both rows scrolled out of it. That reads the open row's segments
 * and the next row's, two rows more than the drawn window, once per paint, however
 * far away they are.
 *
 * **The order is the layering, in two passes.** Every curved half of every row
 * and of the gap first, then the straight halves of the gap, and, row by row,
 * the straight halves and the dot. So a vertical line is drawn over every curve
 * that crosses it, which is what the reference extension was seen to do
 * (E04-M01-S15), and every dot over every line that reaches it. Where two curves
 * cross, the one drawn later is on top: within one row's band that is segment
 * order, the lines passing through in lane order from the left and then the lines
 * born at the vertex.
 */
export function paintGraph(
  context: CanvasRenderingContext2D,
  page: GraphPage,
  first: number,
  count: number,
  scrollTop: number,
  ratio: number,
  open = NO_ROW,
  gap = DETAILS_HEIGHT,
  look = DEFAULT_LOOK,
): void {
  const rows = page.layout;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  const height = context.canvas.height / ratio;
  context.clearRect(0, 0, context.canvas.width / ratio, height);
  context.lineWidth = LINE_WIDTH;
  context.lineCap = 'round';
  const gapTop = gapTopOnScreen(rows, open, scrollTop, height, gap);
  const crossed = gapTop !== null;
  if (crossed) {
    paintGap(context, rows, open, gapTop, true, gap, look);
  }
  for (let row = first; row < first + count; row += 1) {
    paintRow(
      context,
      rows,
      row,
      rowTopY(row, scrollTop, open, gap),
      true,
      gapSide(row, open),
      look,
    );
  }
  if (crossed) {
    paintGap(context, rows, open, gapTop, false, gap, look);
  }
  for (let row = first; row < first + count; row += 1) {
    const top = rowTopY(row, scrollTop, open, gap);
    paintRow(context, rows, row, top, false, gapSide(row, open), look);
    paintUncommittedArrival(context, rows, row, top, look);
    paintVertex(context, rows, row, top, page.workingTree.hasChanges, look);
  }
}

/**
 * Paint the vertex of layout row `row` at {@link HOVERED_VERTEX_RADIUS}, over what
 * `paintGraph` drew, at the row's top in force (E01-M02-S08). A stash's ring is
 * cleared inside at that radius first, so neither the normal ring, its centre dot
 * nor a line's end shows inside the larger one, and so is HEAD's ring under the second
 * uncommitted drawing (E01-M02-S06). It is never the uncommitted row's, which has no
 * tooltip. The transform is set again, so it does not depend on
 * `paintGraph` having been the last to draw.
 */
export function paintHoveredVertex(
  context: CanvasRenderingContext2D,
  page: GraphPage,
  row: number,
  scrollTop: number,
  ratio: number,
  open: number,
  gap: number,
  look: GraphLook,
): void {
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  paintVertex(
    context,
    page.layout,
    row,
    rowTopY(row, scrollTop, open, gap),
    page.workingTree.hasChanges,
    look,
    true,
  );
}
