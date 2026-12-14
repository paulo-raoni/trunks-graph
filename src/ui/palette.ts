/**
 * The lane palette.
 *
 * It lives in the renderer because `LayoutRows.colourIndex` is an **index** and
 * `src/core/` must not know a colour (`src/contracts/layout.ts`: "Colours are
 * palette indices, never colour values, so that a theme change repaints without
 * recomputing the layout"). This module is the one place in the project that
 * turns one into the other, for the canvas and for the reference labels alike,
 * so the two can never disagree about what lane three looks like.
 *
 * **Eight colours, and what happens past the end.** The index is taken modulo
 * the palette, so lane 8 repeats lane 0's colour and a graph of any width is
 * drawable. Eight is chosen against a measurement rather than a feeling: S04
 * measured its braided history — a branch every ninth commit, merges resolving
 * within forty rows — at **seven lanes wide at ten thousand, forty thousand and
 * one hundred and sixty thousand commits alike**
 * (`docs/plan/E01-commit-graph/M01-first-graph/S04-lane-layout.md`), so eight is
 * one more than the widest shape anybody here has measured and the repeat is
 * reached only by a graph wider than that. It matters less than it looks: S04
 * also fixes a line's colour to the lane it was born in, so two lines that
 * repeat a colour are eight lanes apart on screen.
 *
 * **One palette, not one per theme.** Every colour below is a mid-tone chosen to
 * read on both of the two backgrounds `renderer.css` defines, so nothing painted
 * on the canvas depends on the light or dark preference and the view installs no
 * listener for it. That is why a theme change is absent from the redraw triggers
 * in this slice, where `docs/ADR-0002-architecture-and-performance.md`
 * decision 5 lists it: the decision permits those triggers rather than requiring
 * them, and a listener that repaints identical pixels is a wakeup that buys
 * nothing. Configurable colours are E01-M02, and that is the milestone where a
 * theme-dependent palette would arrive with something to repaint. Since
 * E01-M02-S07 the eight colours are the person's to choose
 * (`GraphOptions.laneColours`), still one list for both themes; the defaults are
 * spelt once, in `src/contracts/graph-options.ts`.
 *
 * **Why one string and not an array.** `noUncheckedIndexedAccess` types every
 * indexed read as possibly absent, so an array of colours forces either a
 * non-null assertion — which silences the check without performing it — or an
 * unreachable branch nothing can test. `String.prototype.slice` is total: it
 * returns a string for every input, so `laneColour` has one path and no case a
 * reader has to talk themselves out of. The colours in force are therefore kept
 * as that one string too, joined once per change of the options by {@link lookOf}.
 */

import {
  DEFAULT_GRAPH_OPTIONS,
  DEFAULT_LANE_COLOURS,
  UNCOMMITTED_COLOUR,
} from '../contracts/index';
import type { GraphOptions, LabelAlignment } from '../contracts/index';

/** Seven characters per colour, concatenated: the defaults. */
const LANE_COLOURS = DEFAULT_LANE_COLOURS.join('');

/** Characters one `#rrggbb` occupies. */
const COLOUR_LENGTH = 7;

/** How many distinct lane colours there are. */
export const LANE_COLOUR_COUNT = LANE_COLOURS.length / COLOUR_LENGTH;

/**
 * The grey of the uncommitted row's ring and of its line down to HEAD's dot,
 * which the reference extension draws grey (E04-M01-S14). A mid grey, chosen as
 * the lane colours are, to read on both backgrounds.
 */
export const UNCOMMITTED_GREY = '#808080';

/**
 * What the options say about the drawing, prepared once per change of them
 * (E01-M02-S07) and handed to the paint and to the row write as one object.
 */
export interface GraphLook {
  /** The eight lane colours in force, concatenated, seven characters each. */
  readonly colours: string;
  /** Whether a change of lane is a straight diagonal and not a curve. */
  readonly angular: boolean;
  /** Where the reference labels sit. */
  readonly alignment: LabelAlignment;
  /**
   * Whether the uncommitted row is drawn as a small filled dot with a dotted line and
   * HEAD's vertex as a ring (E01-M02-S06), and not the other way round.
   */
  readonly uncommittedAtHead: boolean;
}

/** The look of the defaults: this project's eight colours, curves, labels before the subject. */
export const DEFAULT_LOOK: GraphLook = lookOf(DEFAULT_GRAPH_OPTIONS);

/** The look `options` ask for. Joins the colours, so it is called when they change and not per frame. */
export function lookOf(options: GraphOptions): GraphLook {
  return {
    colours: options.laneColours.join(''),
    angular: options.graphStyle === 'angular',
    alignment: options.labelAlignment,
    uncommittedAtHead: options.uncommittedChanges === 'checked-out-commit',
  };
}

/**
 * The colour of a lane, for any palette index the contract can hold:
 * {@link UNCOMMITTED_GREY} for `UNCOMMITTED_COLOUR`, and a lane colour for every
 * other, from `colours` (a {@link GraphLook}'s) or the defaults.
 *
 * `colourIndex` is a `Uint8Array` entry, so it is a whole number from 0 to 255
 * and the modulo below is total over its whole range.
 */
export function laneColour(colourIndex: number, colours = LANE_COLOURS): string {
  if (colourIndex === UNCOMMITTED_COLOUR) {
    return UNCOMMITTED_GREY;
  }
  const at = (colourIndex % LANE_COLOUR_COUNT) * COLOUR_LENGTH;
  return colours.slice(at, at + COLOUR_LENGTH);
}
