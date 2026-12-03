import { diffTitleOf, FailureKind, fileDiffRequestFor } from '../contracts/index';
import type { DetailsTarget, FileDiffResponse, FileRow } from '../contracts/index';

import { closeDiff, placeArea } from './details-panel';
import type { PanelParts, PanelState } from './details-panel';

/**
 * Opening, answering and closing the diff view of a file (E04-M02-S05): what a click
 * on a file's row does, and the three places the view is told to close. The view's
 * own element is `./diff-body`; the rules are `src/contracts/diff-rows.ts`; where
 * the area sits while it is shown is `placeInForce`, read by `./details-panel`.
 *
 * **The reply drawn is the last one asked for.** Every opening is a number the view
 * hands back, and a reply draws only when its number is the view's current one and
 * the view is open: a reply to an earlier click, or to a view that was closed since,
 * draws nothing and opens nothing.
 */

/** What a person's click on file `file` of the files listed in `target` does. */
export function openDiff(
  parts: PanelParts,
  state: PanelState,
  file: FileRow,
  target: DetailsTarget,
): void {
  const listener = parts.diff.on.diff;
  if (listener === null || state.open < 0) {
    return;
  }
  const request = fileDiffRequestFor(target, file);
  const token = parts.diff.begin(diffTitleOf(request));
  if (!state.diffShown) {
    state.diffShown = true;
    placeArea(parts, state);
    state.schedule();
  }
  void listener(request).then(
    (reply: FileDiffResponse) => {
      if (!parts.diff.current(token)) {
        return;
      }
      if (reply.ok) {
        parts.diff.draw(reply.value);
      } else if (reply.kind === FailureKind.Cancelled) {
        closeDiff(parts, state);
      } else {
        parts.diff.fail(reply.message);
      }
    },
    (error: unknown) => {
      if (parts.diff.current(token)) {
        parts.diff.fail(error instanceof Error ? error.message : String(error));
      }
    },
  );
}

/**
 * Register what the view hears of the files pane and of its own close button: a
 * file clicked opens its diff, and files replaced or cleared close it, because the
 * diff shown may no longer be the file's.
 */
export function listenDiff(parts: PanelParts, state: PanelState): void {
  parts.area.pane.on.file = (file, target): void => {
    openDiff(parts, state, file, target);
  };
  parts.area.pane.on.reset = (): void => {
    closeDiff(parts, state);
  };
  parts.diff.close.addEventListener('click', () => {
    closeDiff(parts, state);
  });
}
