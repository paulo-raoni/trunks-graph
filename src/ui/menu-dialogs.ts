import { FailureKind } from '../contracts/index';
import type { TagDetails } from '../contracts/index';

import { createDialog } from './dialog';
import type { Dialog, DialogContent } from './dialog';
import { dateText, personText } from './details-area';
import type { ContextView } from './graph-context';
import { run } from './reporting';
import type { Shell } from './shell';

/**
 * The dialogs the graph's menus open (E05-M01-S03): the details of an annotated tag
 * and the failure of an action. This is the module that creates the window's one
 * dialog (`./dialog`) and mounts it, and where a later menu action that opens a
 * dialog adds its own: `dialog` is what it shows with, and `showFailure` is what a
 * failure of its action is told in.
 *
 * It decides nothing about what a tag is or whether a request is one; the contract
 * and the main process do (`tagDetailsRequestOf` of `src/contracts/tag-details.ts`).
 */

/** What the window opens a dialog with. */
export interface MenuDialogs {
  readonly dialog: Dialog;
  /** Show a failure's message whole, under `title`, in the dialog. */
  readonly showFailure: (title: string, message: string) => void;
}

/** What the details dialog says of a tag object with a tagger, or without one. */
function detailsContent(details: TagDetails): DialogContent {
  const { tagger } = details;
  return {
    title: 'Tag Details',
    lines: [
      { label: 'Tag:', value: details.name },
      { label: 'Object:', value: details.objectHash },
      { label: 'Commit:', value: details.commitHash },
      ...(tagger === null
        ? []
        : [
            { label: 'Tagger:', value: personText(tagger) },
            { label: 'Date:', value: dateText(tagger.date, tagger.offsetMinutes) },
          ]),
    ],
    text: details.message,
  };
}

/** Create the window's dialog, mount it, and wire the menu entries that open one. */
export function mountMenuDialogs(shell: Shell, view: ContextView): MenuDialogs {
  const dialog = createDialog();
  document.body.append(dialog.root);
  const showFailure = (title: string, message: string): void => {
    dialog.show({ title, lines: [], text: message });
  };
  view.onTagDetails((name) => {
    run(
      shell,
      window.gitGraphical.tagDetails({ name }).then((reply) => {
        if (reply.ok) {
          dialog.show(detailsContent(reply.value));
        } else if (reply.kind !== FailureKind.Cancelled) {
          showFailure('Unable to View Tag Details', reply.message);
        }
      }),
    );
  });
  return { dialog, showFailure };
}
