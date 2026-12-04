import type {
  DetailsTarget,
  DirectoryDiffResponse,
  FileAction,
  FileActionRequest,
  FileActionResponse,
  FileCompare,
  FileRow,
} from '../contracts/index';

import { fileEntries } from './file-menu';
import type { FileMenu } from './file-menu';
import type { Notice } from './file-notice';

/**
 * What a file's row does once it is chosen from its context menu or its buttons: the
 * actions on the file, whose outcome the pane's notice shows, and the one entry that
 * opens the whole commit in the diff tool (E04-M02-S11). Moved out of `./file-pane.ts`
 * by E04-M02-S11, to make room there under the 300-line limit: `perform` and the
 * context menu's opening are its text, and are given what they read of the pane
 * rather than the pane's state.
 *
 * Like `connectKept` of `./details-controls.ts`, the entry calls the bridge itself
 * (`window.gitGraphical`): the request is the menu's target, and the reply is shown
 * by the notice, which says nothing when the tool was started.
 */

/** What the pane calls to do a file action, and is told the outcome of. */
export type ActionListener = (request: FileActionRequest) => Promise<FileActionResponse>;

/** What the pane's owner is told: a file's action to do, and a view of a file to show. */
export interface ContextListeners {
  readonly action: ActionListener | null;
  readonly file: ((file: FileRow, target: DetailsTarget, compare: FileCompare) => void) | null;
}

/** What a row's menu and buttons read of the pane: what the files were listed in, and who is told. */
export interface ContextScope {
  readonly target: DetailsTarget | null;
  readonly on: ContextListeners;
}

/** Do `name` on `file`, and show its failure, if any, in `notice`. */
export function perform(
  notice: Notice,
  scope: ContextScope,
  name: FileAction,
  file: FileRow,
): void {
  notice.show('');
  if (scope.target === null || scope.on.action === null) {
    return;
  }
  notice.follow(scope.on.action({ action: name, target: scope.target, path: file.path }));
}

/** Start the diff tool on the commit `target` names, whose reply the notice shows. */
function openInDiffTool(notice: Notice, target: DetailsTarget): void {
  notice.show('');
  if (target.kind === 'commit') {
    const reply: Promise<DirectoryDiffResponse> = window.gitGraphical.directoryDiff({ target });
    notice.follow(reply);
  }
}

/** Open the menu of `file`, a row of the files `scope` lists, at the corner `event` happened at. */
export function openFileMenu(
  menu: FileMenu,
  notice: Notice,
  scope: ContextScope,
  file: FileRow,
  event: MouseEvent,
): void {
  const entries = fileEntries(
    scope.target,
    file,
    (compare, target) => {
      scope.on.file?.(file, target, compare);
    },
    (name) => {
      perform(notice, scope, name, file);
    },
    (target) => {
      openInDiffTool(notice, target);
    },
  );
  menu.open(entries, event.clientX, event.clientY, event);
}
