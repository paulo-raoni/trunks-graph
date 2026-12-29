import {
  DEFAULT_DETAILS_LAYOUT,
  DEFAULT_DETAILS_OPTIONS,
  DEFAULT_GRAPH_OPTIONS,
  ThemeChoice,
} from '../contracts/index';
import type {
  DetailsLayout,
  Failure,
  GitGraphicalBridge,
  GraphOptions,
  MenuActionKey,
  SnapshotRead,
} from '../contracts/index';

import { detailsOf } from './snapshot-details';
import { refused, snapshotNamed } from './snapshot-source';
import type { FetchSnapshot } from './snapshot-source';

/**
 * The bridge over snapshot files (E08-M01-S03): what stands where the preload
 * stands, for the same renderer. It reads no repository and stores and sends
 * nothing; a person's options live as long as the page.
 *
 * What a snapshot cannot answer is not on the page: `./web.css` hides the
 * controls and {@link HIDDEN_ENTRIES} the menu entries. The methods behind them
 * answer a failure, and none rejects.
 */

/** What the bridge needs of the page it is on. */
export interface SnapshotHost {
  /** The names of the snapshots the build shipped, the first the default. */
  readonly names: readonly string[];
  readonly fetch: FetchSnapshot;
  /** Whether the page was narrower than a desktop window can be when it loaded. */
  readonly narrowPage: boolean;
  /** The browser's clipboard, which a browser may not give. */
  readonly clipboard: { readonly writeText: (text: string) => Promise<void> } | undefined;
  /** Say a text in the page's header, or nothing with an empty one. */
  readonly say: (message: string) => void;
}

/** What is said for a copy the browser does not make. */
export const COPY_REFUSED = 'The browser did not allow the copy.';

/** The graph's menu entries that need more than a snapshot. */
export const HIDDEN_ENTRIES: readonly MenuActionKey[] = [
  'branch:select-branch',
  'branch:create-archive',
  'remote-branch:select-branch',
  'remote-branch:create-archive',
  'tag:view-tag-details',
  'tag:create-archive',
];

/**
 * What a narrow page starts with, so that its columns can be read: no Author and
 * Commit, and a Date that is the day alone, in a column the widest one fits.
 */
const NARROW_OPTIONS = {
  authorColumn: false,
  commitColumn: false,
  dateFormat: 'date',
  dateWidth: 112,
} as const;

/** A reply that succeeded. */
interface Done<T> {
  readonly ok: true;
  readonly value: T;
}

type Open = Pick<GitGraphicalBridge, 'openRepository' | 'commitDetails' | 'cancelOpen'>;

/** The members that keep what a person chose, for as long as the page. */
type Choices = Pick<
  GitGraphicalBridge,
  | 'themeChoice'
  | 'chooseTheme'
  | 'detailsOptions'
  | 'chooseDetailsOptions'
  | 'keepDetailsLayout'
  | 'graphOptions'
  | 'chooseGraphOptions'
>;

function answered<T>(value: T): Promise<Done<T>> {
  return Promise.resolve({ ok: true, value });
}

/** The members that keep a choice, and the layout an open answers with. */
interface Kept {
  readonly members: Choices;
  readonly layout: () => DetailsLayout;
}

function choices(narrowPage: boolean): Kept {
  let theme: ThemeChoice = ThemeChoice.System;
  let details = DEFAULT_DETAILS_OPTIONS;
  let layout = DEFAULT_DETAILS_LAYOUT;
  let graph: GraphOptions = {
    ...DEFAULT_GRAPH_OPTIONS,
    ...(narrowPage ? NARROW_OPTIONS : {}),
    hiddenMenuActions: HIDDEN_ENTRIES,
  };
  const members: Choices = {
    themeChoice: () => answered({ choice: theme }),
    chooseTheme: (request) => answered({ choice: (theme = request.choice) }),
    detailsOptions: () => answered(details),
    chooseDetailsOptions: (request) => answered((details = request)),
    keepDetailsLayout: (request) => answered((layout = request.layout)),
    graphOptions: () => answered(graph),
    chooseGraphOptions: (request) => answered((graph = request)),
  };
  return { members, layout: () => layout };
}

/** Opening a snapshot, and the details of its commits. */
function opening(host: SnapshotHost, layout: () => DetailsLayout): Open {
  let shown: SnapshotRead | null = null;
  return {
    openRepository: async ({ path }): ReturnType<Open['openRepository']> => {
      const read = await snapshotNamed(path, host.names, host.fetch);
      if (!read.ok) {
        return read;
      }
      shown = read.value;
      return answered({
        ...shown.page,
        // Nothing past the window can be loaded.
        hasMore: false,
        selection: { branches: null, showRemoteBranches: true },
        detailsLayout: layout(),
      });
    },
    commitDetails: ({ target }): ReturnType<Open['commitDetails']> => {
      const details =
        shown === null || target.kind !== 'commit' ? null : detailsOf(shown, target.hash);
      return details === null
        ? Promise.resolve(refused('The snapshot does not hold that commit.'))
        : answered(details);
    },
    // Reached by Cancel and Escape while a snapshot loads; the renderer drops the late reply.
    cancelOpen: () => answered({ path: null }),
  };
}

export function createSnapshotBridge(host: SnapshotHost): GitGraphicalBridge {
  const chosen = choices(host.narrowPage);
  const unanswered = (): Promise<Failure> =>
    Promise.resolve(refused('This demo draws a snapshot and cannot do that.'));
  return {
    ...chosen.members,
    ...opening(host, chosen.layout),
    // A refusal is said in the header and answered as done: the renderer would show a failed
    // copy in place of the graph, and nothing on this page would bring the graph back.
    copyText: async ({ text }): ReturnType<GitGraphicalBridge['copyText']> => {
      try {
        if (host.clipboard === undefined) throw new Error('no clipboard');
        await host.clipboard.writeText(text);
        host.say('');
      } catch {
        host.say(COPY_REFUSED);
      }
      return answered({ text });
    },
    unkeptChoice: () => undefined,
    startupRepository: unanswered,
    chooseFolder: unanswered,
    loadMoreCommits: unanswered,
    refresh: unanswered,
    fileAction: unanswered,
    fileDiff: unanswered,
    directoryDiff: unanswered,
    tagDetails: unanswered,
    chooseArchiveFile: unanswered,
    writeArchive: unanswered,
    applicationInfo: unanswered,
  };
}
