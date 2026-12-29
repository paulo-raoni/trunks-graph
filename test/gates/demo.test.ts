import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * What `scripts/demo.js` decides (E08-M01-S04): which history the page shows,
 * what it refuses, the modes of the files and that nothing temporary stays. The
 * script is run as a program in a repository built here; the folder it writes is
 * opened in browsers by `npm run gates:demo`.
 */

const script = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'scripts', 'demo.js');

/** Holds the repository, its shallow clone and the temporary folder the script is given. */
let root = '';
let checkout = '';

function git(folder: string, ...args: readonly string[]): string {
  const author = ['-c', 'user.name=Ada', '-c', 'user.email=ada@example.invalid'];
  const settings = [...author, '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false'];
  return execFileSync('git', [...settings, ...args], { cwd: folder, encoding: 'utf8' }).trim();
}

function commit(subject: string): void {
  git(checkout, 'commit', '--quiet', '--allow-empty', '-m', subject);
}

/**
 * A detached checkout two commits long, with a lightweight and an annotated tag,
 * and two commits no tag holds: one on a local branch, one on a remote one.
 */
function makeCheckout(): void {
  mkdirSync(checkout);
  git(checkout, 'init', '--quiet', '--initial-branch=work');
  commit('the first');
  git(checkout, 'tag', 'v1');
  commit('the head');
  git(checkout, 'tag', '-a', 'v2', '-m', 'the second version');
  git(checkout, 'checkout', '--quiet', '-b', 'local-side');
  commit('only on a local branch');
  git(checkout, 'checkout', '--quiet', '-b', 'remote-side', 'work');
  commit('only on a remote branch');
  git(checkout, 'update-ref', 'refs/remotes/origin/remote-side', 'HEAD');
  git(checkout, 'checkout', '--quiet', '--detach', 'work');
  git(checkout, 'branch', '--quiet', '-D', 'remote-side');
}

/** Run the script in `folder` with an empty temporary folder of its own, and say what was left there. */
function demo(folder: string, umask?: number) {
  const temporary = mkdtempSync(join(root, 'tmp-'));
  const env = { ...process.env, TMPDIR: temporary, TEMP: temporary, TMP: temporary };
  const before = umask === undefined ? undefined : process.umask(umask);
  try {
    const run = spawnSync(process.execPath, [script], { cwd: folder, env, encoding: 'utf8' });
    return { status: run.status, stderr: run.stderr, left: readdirSync(temporary) };
  } finally {
    if (before !== undefined) process.umask(before);
  }
}

/** Every file under `folder`, by path, with its bytes. */
function contents(folder: string, under = ''): [string, string][] {
  return readdirSync(join(folder, under), { withFileTypes: true })
    .sort((left, right) => (left.name < right.name ? -1 : 1))
    .flatMap((entry) => {
      const path = `${under}${entry.name}`;
      return entry.isDirectory()
        ? contents(folder, `${path}/`)
        : [[path, readFileSync(join(folder, path), 'base64')] as [string, string]];
    });
}

interface Written {
  readonly repository: { readonly name: string; readonly commitUrl: string };
  readonly head: { readonly n: string };
  readonly refs: readonly { readonly n: string; readonly k: string }[];
  readonly commits: readonly { readonly s: string }[];
}

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'trunks-graph-demo-test-'));
  checkout = join(root, 'checkout');
  makeCheckout();
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('npm run demo', () => {
  it("writes the history of HEAD and the tags, as main, and no other branch's", () => {
    expect(demo(checkout)).toEqual({ status: 0, stderr: '', left: [] });
    const file = join(checkout, 'dist-web', 'snapshots', 'trunks-graph.json');
    const written = JSON.parse(readFileSync(file, 'utf8')) as Written;
    expect(written.commits.map(({ s }) => s)).toEqual(['the head', 'the first']);
    expect(written.refs.map(({ n, k }) => `${k} ${n}`).sort()).toEqual([
      'branch main',
      'tag v1',
      'tag v2',
    ]);
    expect(written.head.n).toBe('main');
    expect(written.repository).toEqual({
      name: 'trunks-graph',
      commitUrl: 'https://github.com/paulo-raoni/trunks-graph/commit/{hash}',
    });
  });

  it('writes the same folder again, byte for byte, whatever the umask, open to readers', () => {
    const out = join(checkout, 'dist-web');
    expect(demo(checkout).status).toBe(0);
    const first = contents(out);
    rmSync(out, { recursive: true });
    expect(demo(checkout, 0o077).status).toBe(0);
    expect(contents(out)).toEqual(first);
    if (process.platform !== 'win32') {
      const paths = ['', 'snapshots', ...first.map(([path]) => path)];
      const modes = paths.map((path) => [path, statSync(join(out, path)).mode & 0o777]);
      const folders = new Set(['', 'snapshots']);
      expect(modes).toEqual(paths.map((path) => [path, folders.has(path) ? 0o755 : 0o644]));
    }
  });
});

describe('npm run demo, when it cannot', () => {
  it('refuses a shallow checkout, saying so, and writes nothing', () => {
    const shallow = join(root, 'shallow');
    git(root, 'clone', '--quiet', '--depth', '1', pathToFileURL(checkout).href, shallow);
    const run = demo(shallow);
    expect(run.status).toBe(1);
    expect(run.stderr).toMatch(/demo: this checkout is shallow/);
    expect(existsSync(join(shallow, 'dist-web'))).toBe(false);
    expect(run.left).toEqual([]);
  });

  it('leaves no temporary folder behind when a step fails', () => {
    const out = join(checkout, 'dist-web');
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out);
    // `web.js` refuses to empty a folder that is not an earlier build of its own.
    writeFileSync(join(out, 'kept.txt'), 'kept');
    const run = demo(checkout);
    expect(run.status).toBe(1);
    expect(run.stderr).toMatch(/is not an earlier build/);
    expect(run.left).toEqual([]);
    expect(contents(out).map(([path]) => path)).toEqual(['kept.txt']);
  });
});
