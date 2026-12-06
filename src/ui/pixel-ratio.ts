/**
 * Repaint when the display's pixel ratio changes.
 *
 * A media query rather than a timer: the listener is registered once per
 * distinct ratio, fires when the window moves to a display that scales
 * differently or the user zooms, and wakes nothing in between. `once` is what
 * lets it re-arm against the new ratio instead of accumulating listeners.
 */
export function watchPixelRatio(schedule: () => void): void {
  matchMedia(`(resolution: ${String(devicePixelRatio)}dppx)`).addEventListener(
    'change',
    () => {
      watchPixelRatio(schedule);
      schedule();
    },
    { once: true },
  );
}
