import { describe, expect, it } from 'vitest';

import {
  DEFAULT_DETAILS_LAYOUT,
  DEFAULT_DETAILS_OPTIONS,
  DEFAULT_GRAPH_OPTIONS,
  FailureKind,
} from '../contracts/index';
import type { DetailsResponse, OpenRepositoryResponse, Snapshot } from '../contracts/index';

import { COPY_REFUSED, createSnapshotBridge, HIDDEN_ENTRIES } from './snapshot-bridge';
import type { SnapshotHost } from './snapshot-bridge';

/** The bridge's decisions, over a host that answers from memory. */
const TOP = 'a'.repeat(40);
const BASE = 'b'.repeat(40);

const SNAPSHOT: Snapshot = {
  schemaVersion: 1,
  generator: 'test',
  repository: { name: 'sample', commitUrl: 'https://example.invalid/c/{hash}?of={hash}' },
  window: { count: 2, truncated: true },
  head: { n: 'main', c: 0 },
  authors: ['Ada', 'Grace'],
  refs: [{ n: 'main', k: 'branch', c: 0, f: 1 }],
  commits: [
    { h: TOP, p: [1, -1], a: 1, t: 100, z: -180, s: 'merge', x: 0, k: 0, f: 5, e: [0, 0, 0] },
    { h: BASE, p: [], a: 0, t: 90, s: 'base', x: 0, k: 0, f: 32, e: [0, 0, 0] },
  ],
};

interface Page {
  readonly host: SnapshotHost;
  readonly requested: string[];
  readonly copied: string[];
  readonly said: string[];
}

/** A page whose server answers `body` with `status` to every request. */
function page(body: string = JSON.stringify(SNAPSHOT), status = 200): Page {
  const requested: string[] = [];
  const copied: string[] = [];
  const said: string[] = [];
  const host: SnapshotHost = {
    names: ['sample', 'other'],
    narrowPage: false,
    fetch: (address) => {
      requested.push(address);
      return Promise.resolve({
        ok: status === 200,
        status,
        text: () => Promise.resolve(body),
      });
    },
    clipboard: {
      writeText: (text) => {
        copied.push(text);
        return Promise.resolve();
      },
    },
    say: (message) => {
      said.push(message);
    },
  };
  return { host, requested, copied, said };
}

async function openedWith(path: string, at: Page): Promise<OpenRepositoryResponse> {
  return createSnapshotBridge(at.host).openRepository({ path });
}

describe('opening a snapshot', () => {
  it('fetches it by its name and answers its page, with nothing more to load', async () => {
    const at = page();
    const reply = await openedWith('sample', at);
    expect(at.requested).toEqual(['snapshots/sample.json']);
    expect(reply).toMatchObject({
      ok: true,
      value: {
        hasMore: false,
        selection: { branches: null, showRemoteBranches: true },
        detailsLayout: DEFAULT_DETAILS_LAYOUT,
        workingTree: { headRefName: 'main', hasChanges: false },
      },
    });
    expect(reply.ok && reply.value.commits.count).toBe(2);
  });

  it.each(['../sample', 'sample.json', 'Sample', 'missing', ''])(
    'refuses %j without a request',
    async (path) => {
      const at = page();
      expect(await openedWith(path, at)).toEqual({
        ok: false,
        kind: FailureKind.BadRequest,
        message: `This demo has no snapshot named "${path}".`,
      });
      expect(at.requested).toEqual([]);
    },
  );
});

describe('a snapshot that cannot be opened', () => {
  it.each([
    [page('', 404), 'The snapshot "sample" could not be fetched: the server answered 404.'],
    [page('{'), 'The snapshot "sample" is not JSON.'],
    [
      page('{"schemaVersion":2}'),
      'The snapshot "sample" could not be read: not a snapshot this reads: ' +
        'schemaVersion is 2, and version 1 is the one read',
    ],
  ])('says why it could not, case %#', async (at, message) => {
    expect(await openedWith('sample', at)).toEqual({
      ok: false,
      kind: FailureKind.BadRequest,
      message,
    });
  });

  it('says so when the server does not answer', async () => {
    const at = page();
    const host = {
      ...at.host,
      fetch: (): Promise<never> => Promise.reject(new TypeError('failed to fetch')),
    };
    expect(await createSnapshotBridge(host).openRepository({ path: 'sample' })).toMatchObject({
      message: 'The snapshot "sample" could not be fetched: the server did not answer.',
    });
  });

  it('answers a cancel with nothing open', async () => {
    expect(await createSnapshotBridge(page().host).cancelOpen()).toEqual({
      ok: true,
      value: { path: null },
    });
  });
});

describe('the details of a commit', () => {
  async function detailsOf(hash: string, snapshot: Snapshot = SNAPSHOT): Promise<DetailsResponse> {
    const bridge = createSnapshotBridge(page(JSON.stringify(snapshot)).host);
    await bridge.openRepository({ path: 'sample' });
    return bridge.commitDetails({ target: { kind: 'commit', hash } });
  }

  it('are what the snapshot holds, a parent outside the window with no hash', async () => {
    expect(await detailsOf(TOP)).toEqual({
      ok: true,
      value: {
        hash: TOP,
        parents: [BASE, null],
        author: { name: 'Grace', time: 100, offsetMinutes: -180 },
        subject: 'merge',
        address: `https://example.invalid/c/${TOP}?of=${TOP}`,
      },
    });
    expect(await detailsOf(BASE)).toMatchObject({ value: { parents: [], subject: 'base' } });
  });

  it('have no address when the snapshot gives none', async () => {
    const reply = await detailsOf(TOP, { ...SNAPSHOT, repository: { name: 'sample' } });
    expect(reply).toMatchObject({ value: { address: null } });
  });

  it('are refused for a commit not listed, for the uncommitted changes and before an open', async () => {
    const refused = { ok: false, kind: FailureKind.BadRequest };
    expect(await detailsOf('c'.repeat(40))).toMatchObject(refused);
    const bridge = createSnapshotBridge(page().host);
    expect(await bridge.commitDetails({ target: { kind: 'commit', hash: TOP } })).toMatchObject(
      refused,
    );
    await bridge.openRepository({ path: 'sample' });
    expect(await bridge.commitDetails({ target: { kind: 'uncommitted' } })).toMatchObject(refused);
  });
});

describe("a person's choices", () => {
  it('start at the defaults, the entries a snapshot cannot answer hidden', async () => {
    const bridge = createSnapshotBridge(page().host);
    expect(await bridge.graphOptions()).toEqual({
      ok: true,
      value: { ...DEFAULT_GRAPH_OPTIONS, hiddenMenuActions: HIDDEN_ENTRIES },
    });
    expect(await bridge.detailsOptions()).toEqual({ ok: true, value: DEFAULT_DETAILS_OPTIONS });
    expect(await bridge.themeChoice()).toEqual({ ok: true, value: { choice: 'system' } });
  });

  it('start on a narrow page with no Author or Commit, and the date alone', async () => {
    const bridge = createSnapshotBridge({ ...page().host, narrowPage: true });
    expect(await bridge.graphOptions()).toEqual({
      ok: true,
      value: {
        ...DEFAULT_GRAPH_OPTIONS,
        authorColumn: false,
        commitColumn: false,
        dateFormat: 'date',
        dateWidth: 112,
        hiddenMenuActions: HIDDEN_ENTRIES,
      },
    });
  });

  it('are kept on a narrow page, a column shown again and the time chosen back', async () => {
    const bridge = createSnapshotBridge({ ...page().host, narrowPage: true });
    const graph = { ...DEFAULT_GRAPH_OPTIONS, dateFormat: 'date-time', dateWidth: 140 } as const;
    await bridge.chooseGraphOptions(graph);
    await bridge.openRepository({ path: 'sample' });
    expect(await bridge.graphOptions()).toEqual({ ok: true, value: graph });
  });

  it('apply for as long as the page', async () => {
    const bridge = createSnapshotBridge(page().host);
    const graph = { ...DEFAULT_GRAPH_OPTIONS, dateType: 'commit' } as const;
    const details = { ...DEFAULT_DETAILS_OPTIONS, autoCenter: false };
    const layout = { ...DEFAULT_DETAILS_LAYOUT, height: 300 };
    await bridge.chooseGraphOptions(graph);
    await bridge.chooseDetailsOptions(details);
    await bridge.keepDetailsLayout({ path: 'sample', layout });
    await bridge.chooseTheme({ choice: 'dark' });
    expect(await bridge.graphOptions()).toEqual({ ok: true, value: graph });
    expect(await bridge.detailsOptions()).toEqual({ ok: true, value: details });
    expect(await bridge.themeChoice()).toEqual({ ok: true, value: { choice: 'dark' } });
    expect(await bridge.openRepository({ path: 'sample' })).toMatchObject({
      value: { detailsLayout: layout },
    });
  });
});

describe('a copy', () => {
  it('reaches the clipboard and clears what was said', async () => {
    const at = page();
    const reply = await createSnapshotBridge(at.host).copyText({ text: TOP });
    expect(reply).toEqual({ ok: true, value: { text: TOP } });
    expect([at.copied, at.said]).toEqual([[TOP], ['']]);
  });

  it.each([
    [
      'the browser refuses',
      { writeText: (): Promise<never> => Promise.reject(new Error('denied')) },
    ],
    ['there is no clipboard for', undefined],
  ])('that %s is said in the header and answered as done', async (_, clipboard) => {
    const at = page();
    const reply = await createSnapshotBridge({ ...at.host, clipboard }).copyText({ text: TOP });
    expect(reply).toEqual({ ok: true, value: { text: TOP } });
    expect(at.said).toEqual([COPY_REFUSED]);
  });
});

describe('what a snapshot cannot answer', () => {
  it('is a failure of every other method, none rejecting', async () => {
    const bridge = createSnapshotBridge(page().host);
    const refused = { ok: false, kind: FailureKind.BadRequest };
    const replies = await Promise.all(
      [
        bridge.startupRepository,
        bridge.chooseFolder,
        bridge.loadMoreCommits,
        bridge.refresh,
        bridge.fileAction,
        bridge.fileDiff,
        bridge.directoryDiff,
        bridge.tagDetails,
        bridge.chooseArchiveFile,
        bridge.writeArchive,
        bridge.applicationInfo,
      ].map((method) => (method as () => Promise<unknown>)()),
    );
    for (const reply of replies) expect(reply).toMatchObject(refused);
    expect(() => {
      bridge.unkeptChoice(() => undefined);
    }).not.toThrow();
  });
});
