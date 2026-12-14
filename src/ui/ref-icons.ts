/**
 * The icons on a branch label and on a tag label (E01-M02-S03).
 *
 * **Drawn for this project**, as `./inbox-icon.ts` was, not taken from an icon
 * set. The reference extension was seen to show a white branch icon on a branch
 * label's coloured square and a white tag icon on a tag label's, and that
 * observation is the whole of what these drawings rest on; no icon file of the
 * reference extension or of any set was opened to make them. On a 16-unit grid:
 *
 * - the branch icon is what a branch is, a line with a second line leaving it: two
 *   small rings, one above the other, joined by a vertical stroke, and a third
 *   ring to the right that a curved stroke joins to the lower one;
 * - the tag icon is a tag's outline: a five-sided shape, square at its upper left
 *   corner and pointing to the lower right, with a small ring where a string
 *   would pass.
 *
 * They are built from elements, as every label is (`./row-element.ts`), never
 * from markup, and take their colour from `currentColor`, so the stylesheet
 * decides it.
 */

const SVG = 'http://www.w3.org/2000/svg';

/** A ring of radius `r` centred on (`x`, `y`), as an arc path that starts at its left. */
function ring(x: number, y: number, r: number): string {
  return `M${String(x - r)} ${String(y)}a${String(r)} ${String(r)} 0 1 0 ${String(2 * r)} 0a${String(r)} ${String(r)} 0 1 0 ${String(-2 * r)} 0`;
}

/** The branch: its strokes, then its three rings. */
const BRANCH = `M4.5 5.2v5.6M11.5 7.7c0 2.6-7 1.2-7 3.1${ring(4.5, 3.5, 1.7)}${ring(4.5, 12.5, 1.7)}${ring(11.5, 6, 1.7)}`;

/** The tag: its outline, then the ring for the string. */
const TAG = `M2.5 2.5h5.6l5.4 5.4-5.6 5.6-5.4-5.4z${ring(5.6, 5.6, 1)}`;

function icon(outline: string): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', outline);
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.3');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  return svg;
}

/** A new branch icon, sized by the stylesheet. */
export function branchIcon(): SVGSVGElement {
  return icon(BRANCH);
}

/** A new tag icon, sized by the stylesheet. */
export function tagIcon(): SVGSVGElement {
  return icon(TAG);
}
