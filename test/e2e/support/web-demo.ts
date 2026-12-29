import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { _electron as electron, expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';

import { ended, launchedOn, madeProfile, removeProfile } from './profile';
import { COMMITS, REFS, snapshotWith } from './web-snapshot';

/**
 * What every case of the browser build shares (E08-M01-S03): the folder built by
 * `scripts/web.js` from two snapshots, a server of the case's own that serves it
 * under a path, and an Electron window with no preload on it (`./web-main.ts`).
 *
 * After every case, no request to another host was made and nothing was logged as
 * an error, but what the case said it expects ({@link Demo.expected}).
 */

const here = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(here, '..', '..', '..');

/** The path the folder is served under, so that only relative addresses work. */
const BASE = '/some/path/';

const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
};

/** The two snapshots the build ships, the first the default. */
export const FIRST = 'alpha';
export const SECOND = 'beta';

export interface Served {
  readonly origin: string;
  readonly folder: string;
  /** The address of the page, with `query` after it. */
  readonly address: (query?: string) => string;
  /** Every path asked for, in order. */
  readonly requests: string[];
  /** Answers a request whose path ends with a key only once its promise settles. */
  readonly held: Map<string, Promise<void>>;
  readonly close: () => Promise<void>;
}

/** Write the two snapshots into a temporary directory and build the folder from them. */
function built(): { readonly root: string; readonly folder: string } {
  const root = madeProfile(mkdtempSync(join(tmpdir(), 'trunks-graph-web-')));
  const snapshots = join(root, 'snapshots');
  const folder = join(root, 'site');
  mkdirSync(snapshots);
  const second = snapshotWith(
    [{ subject: 'the only commit of the second', author: 'Ada', parents: [] }],
    [['main', 0, 0, 1]],
    SECOND,
  );
  writeFileSync(join(snapshots, `${SECOND}.json`), JSON.stringify(second));
  writeFileSync(
    join(snapshots, `${FIRST}.json`),
    JSON.stringify(snapshotWith(COMMITS, REFS, FIRST)),
  );
  execFileSync(process.execPath, ['scripts/web.js', '--snapshots', snapshots, '--out', folder], {
    cwd: repositoryRoot,
    stdio: 'inherit',
  });
  return { root, folder };
}

/** Build the folder and serve it. */
export async function serveDemo(): Promise<Served> {
  const { root, folder } = built();
  const requests: string[] = [];
  const held = new Map<string, Promise<void>>();
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://served');
    requests.push(pathname);
    const file = pathname.startsWith(BASE) ? pathname.slice(BASE.length) || 'index.html' : '';
    const wait = [...held].find(([end]) => pathname.endsWith(end))?.[1] ?? Promise.resolve();
    void wait.then(() => {
      try {
        const body = readFileSync(join(folder, file));
        response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'text/plain' });
        response.end(body);
      } catch {
        response.writeHead(404).end();
      }
    });
  });
  await new Promise<void>((listening) => server.listen(0, '127.0.0.1', listening));
  const origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  return {
    origin,
    folder,
    address: (query = '') => `${origin}${BASE}${query}`,
    requests,
    held,
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((closed) =>
        server.close(() => {
          closed();
        }),
      );
      await removeProfile(root);
    },
  };
}

export interface Demo {
  readonly application: ElectronApplication;
  readonly page: Page;
  /** Errors a case expects the console to hold. */
  readonly expected: RegExp[];
}

/** The rows the view draws. */
export const ROWS = '.row:not([hidden])';

/** Open a window on nothing, watch its console, run `body`, and hold what every case holds. */
export async function withDemo(served: Served, body: (demo: Demo) => Promise<void>): Promise<void> {
  const home = madeProfile(mkdtempSync(join(tmpdir(), 'trunks-graph-web-profile-')));
  const application = await electron.launch({
    args: [join(here, 'web-main.ts'), `--served=${served.origin}`, `--user-data-dir=${home}`],
    cwd: repositoryRoot,
  });
  launchedOn(home, application.process());
  const errors: string[] = [];
  const expected: RegExp[] = [];
  try {
    const page = await application.firstWindow();
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    page.on('pageerror', (error) => errors.push(String(error)));
    await body({ application, page, expected });
    const refused = await application.evaluate(
      () => (globalThis as unknown as { refusedRequests: string[] }).refusedRequests,
    );
    expect(refused, 'requests to another host').toEqual([]);
    expect(
      errors.filter((error) => !expected.some((pattern) => pattern.test(error))),
      'errors in the console',
    ).toEqual([]);
  } finally {
    const child = application.process();
    await application.close();
    await ended(child);
    await removeProfile(home);
  }
}

/** Serve the folder for the cases of one file, built once. */
export function served(): () => Served {
  let made: Served | undefined;
  test.beforeAll(async () => {
    made = await serveDemo();
  });
  test.afterAll(async () => {
    await made?.close();
  });
  return () => {
    if (made === undefined) throw new Error('the demo is not served');
    return made;
  };
}
