import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * `npm run demo` (E08-M01-S04): the demo of the repository in the working
 * directory, written into its `dist-web/`, which the workflow tests and
 * publishes.
 *
 * The page shows the published history and nothing a checkout merely holds: the
 * snapshot is read from a temporary repository whose one branch, `main`, is the
 * checkout's `HEAD`, and which holds the checkout's tags. It is filled by a
 * fetch from the checkout's own folder, so no network is contacted.
 *
 * `export.js` and `web.js` are the ones beside this file and are given absolute
 * paths only, because the exporter takes a relative one from `INIT_CWD`.
 */

const scripts = dirname(fileURLToPath(import.meta.url));

const NAME = 'trunks-graph';
const COMMIT_URL = 'https://github.com/paulo-raoni/trunks-graph/commit/{hash}';

/** What GitHub Pages asks of the uploaded files and folders, whatever the umask was. */
const FILE_MODE = 0o644;
const FOLDER_MODE = 0o755;

function git(folder, ...args) {
  return execFileSync('git', args, {
    cwd: folder,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function node(script, ...args) {
  execFileSync(process.execPath, [join(scripts, script), ...args], { stdio: 'inherit' });
}

/** A repository at `folder` whose `main` is `checkout`'s `HEAD`, with its tags and nothing else. */
function publishedHistory(checkout, folder) {
  mkdirSync(folder);
  git(folder, 'init', '--quiet', '--initial-branch=main');
  // `main` is the branch the new repository is on, which a plain fetch refuses, unborn as it is.
  git(
    folder,
    'fetch',
    '--quiet',
    '--no-tags',
    '--update-head-ok',
    checkout,
    'HEAD:refs/heads/main',
    'refs/tags/*:refs/tags/*',
  );
}

function openToReaders(folder) {
  chmodSync(folder, FOLDER_MODE);
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) openToReaders(path);
    else chmodSync(path, FILE_MODE);
  }
}

function demo(checkout) {
  if (git(checkout, 'rev-parse', '--is-shallow-repository') !== 'false') {
    throw new Error(
      'this checkout is shallow, so the demo would show a history cut short without saying so: ' +
        'fetch all of it first (git fetch --unshallow --tags)',
    );
  }
  const out = join(checkout, 'dist-web');
  const scratch = mkdtempSync(join(tmpdir(), 'trunks-graph-demo-'));
  try {
    const repository = join(scratch, 'repository');
    const snapshots = join(scratch, 'snapshots');
    publishedHistory(checkout, repository);
    mkdirSync(snapshots);
    node(
      'export.js',
      repository,
      '--out',
      join(snapshots, `${NAME}.json`),
      '--name',
      NAME,
      '--commit-url',
      COMMIT_URL,
    );
    node('web.js', '--snapshots', snapshots, '--out', out);
    const page = join(out, 'index.html');
    writeFileSync(page, readFileSync(page, 'utf8').replace('src="bridge.js"', 'src="/bridge.js"'));
    openToReaders(out);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

try {
  demo(process.cwd());
} catch (error) {
  // A program started here has said why on the error stream already, or git's words are on it.
  const said = error.stderr ? `: ${String(error.stderr).trim()}` : '';
  process.stderr.write(`demo: ${error.message}${said}\n`);
  process.exitCode = 1;
}
