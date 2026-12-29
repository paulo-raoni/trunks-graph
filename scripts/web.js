import { existsSync, readdirSync } from 'node:fs';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

/**
 * The browser build (E08-M01-S03): a folder of static files that draws
 * snapshots with the desktop application's renderer over `src/web/bridge.ts`.
 * Every address in it is relative, so it works under any path of a host.
 *
 *     node scripts/web.js --snapshots <folder> [--out <folder>]
 *
 * The default output is `dist-web/`, outside `dist/`, so that no installer
 * carries it. It is minified, which is also what `gates:size` weighs.
 */

const repositoryRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const sourceRoot = join(repositoryRoot, 'src');

const USAGE = 'usage: node scripts/web.js --snapshots <folder> [--out <folder>]';

/**
 * The last two versions of each browser, as `@mdn/browser-compat-data` 8.1.14
 * listed their releases on 2026-12-26, rounded down to the older: Chrome and
 * Edge 159 and 158, Firefox 162 and 161, Safari 27 and 26. esbuild lowers syntax
 * to these; it adds no API.
 */
const BROWSERS = ['chrome158', 'edge158', 'firefox161', 'safari26'];

const scripts = [
  ['bridge.js', join(sourceRoot, 'web', 'bridge.ts')],
  ['renderer.js', join(sourceRoot, 'ui', 'renderer.ts')],
];

const stylesheets = [
  ['renderer.css', join(sourceRoot, 'ui', 'renderer.css')],
  ['web.css', join(sourceRoot, 'web', 'web.css')],
];

/** What the page's `snapshots` meta element says before the names are written into it. */
const NO_SNAPSHOTS = '<meta name="snapshots" content="" />';

const shared = { bundle: true, minify: true, logLevel: 'error', target: BROWSERS };

/** One script bundle, with which source modules contribute code to it, as `build.js` reports. */
async function bundle(outputRoot, name, entry) {
  const result = await build({
    ...shared,
    entryPoints: [entry],
    platform: 'browser',
    format: 'iife',
    legalComments: 'none',
    metafile: true,
    outfile: join(outputRoot, name),
  });
  const [output] = Object.values(result.metafile.outputs);
  return {
    name,
    bytes: output.bytes,
    modules: Object.entries(output.inputs)
      .filter(([, input]) => input.bytesInOutput > 0)
      .map(([path, input]) => ({ path, bytes: input.bytesInOutput })),
  };
}

async function writePage(outputRoot, names) {
  const page = await readFile(join(sourceRoot, 'web', 'index.html'), 'utf8');
  if (!page.includes(NO_SNAPSHOTS)) {
    throw new Error(`src/web/index.html has no ${NO_SNAPSHOTS} to write the names into`);
  }
  // A snapshot's name holds nothing an attribute's value would need escaped.
  const meta = NO_SNAPSHOTS.replace('content=""', `content="${names.join(' ')}"`);
  await writeFile(join(outputRoot, 'index.html'), page.replace(NO_SNAPSHOTS, meta));
}

/**
 * Write the build into `outputRoot`, emptied first, with `snapshots`, a list of
 * `{ name, text }` in the order the page lists them, and answer what esbuild
 * says of the two scripts. `gates:size` calls it with no snapshot.
 */
export async function buildWebInto(outputRoot, snapshots) {
  await rm(outputRoot, { recursive: true, force: true });
  await mkdir(join(outputRoot, 'snapshots'), { recursive: true });
  const built = await Promise.all(scripts.map(([name, entry]) => bundle(outputRoot, name, entry)));
  await Promise.all(
    stylesheets.map(([name, entry]) =>
      build({ ...shared, entryPoints: [entry], outfile: join(outputRoot, name) }),
    ),
  );
  await writePage(
    outputRoot,
    snapshots.map(({ name }) => name),
  );
  await cp(join(repositoryRoot, 'resources', 'icon.png'), join(outputRoot, 'icon.png'));
  await Promise.all(
    snapshots.map(({ name, text }) =>
      writeFile(join(outputRoot, 'snapshots', `${name}.json`), text),
    ),
  );
  return built;
}

/** The page's rule for a name and its reader of a snapshot, bundled because Node resolves neither. */
async function pageRules() {
  const result = await build({
    stdin: {
      contents:
        "export { readSnapshot } from './contracts/index';\n" +
        "export { isSnapshotName } from './web/names';\n",
      resolveDir: sourceRoot,
      loader: 'ts',
    },
    bundle: true,
    format: 'esm',
    logLevel: 'error',
    write: false,
  });
  const code = Buffer.from(result.outputFiles[0].contents).toString('base64');
  return import(`data:text/javascript;base64,${code}`);
}

/** One `.json` file of `folder` as a snapshot, or an error saying why the page could not show it. */
async function snapshotIn(folder, file, { readSnapshot, isSnapshotName }) {
  const name = file.slice(0, -'.json'.length);
  if (!isSnapshotName(name)) {
    throw new Error(
      `${file}: a snapshot's name is lower-case letters, digits, ".", "_" and "-", ` +
        'beginning with a letter or a digit',
    );
  }
  const text = await readFile(join(folder, file), 'utf8');
  let value;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new Error(`${file} is not JSON: ${error.message}`, { cause: error });
  }
  const read = readSnapshot(value);
  if (!read.ok) {
    throw new Error(`${file}: ${read.message}`);
  }
  return { name, text };
}

/** Every snapshot of `folder`, its `.json` files, in the order of their names. */
export async function snapshotsOf(folder) {
  const files = readdirSync(folder).filter((file) => file.endsWith('.json'));
  if (files.length === 0) {
    throw new Error(`${folder} holds no .json file`);
  }
  const rules = await pageRules();
  const snapshots = await Promise.all(files.map((file) => snapshotIn(folder, file, rules)));
  return snapshots.sort((left, right) => (left.name < right.name ? -1 : 1));
}

/**
 * Refuse an output folder that emptying would cost something: one that holds the
 * snapshots given, or holds files and is not an earlier build of this script.
 */
function assertDisposable(outputRoot, snapshotFolder) {
  const fromOutput = relative(outputRoot, snapshotFolder);
  if (fromOutput === '' || !(fromOutput.startsWith('..') || resolve(fromOutput) === fromOutput)) {
    throw new Error(`the output folder ${outputRoot} holds the snapshots folder`);
  }
  if (
    existsSync(outputRoot) &&
    readdirSync(outputRoot).length > 0 &&
    !existsSync(join(outputRoot, 'bridge.js'))
  ) {
    throw new Error(`the output folder ${outputRoot} holds files and is not an earlier build`);
  }
}

/** The two folders of a command line, resolved, or an error with the usage. */
function foldersOf(args) {
  const given = new Map();
  for (let at = 0; at < args.length; at += 2) {
    const [flag, value] = args.slice(at, at + 2);
    if (!['--snapshots', '--out'].includes(flag) || value === undefined) {
      throw new Error(USAGE);
    }
    given.set(flag, resolve(value));
  }
  const snapshots = given.get('--snapshots');
  if (snapshots === undefined) {
    throw new Error(USAGE);
  }
  return { snapshots, out: given.get('--out') ?? join(repositoryRoot, 'dist-web') };
}

async function main(args) {
  const folders = foldersOf(args);
  assertDisposable(folders.out, folders.snapshots);
  const snapshots = await snapshotsOf(folders.snapshots);
  await buildWebInto(folders.out, snapshots);
  process.stdout.write(
    `web: ${folders.out} built with ${snapshots.map(({ name }) => name).join(', ')}\n`,
  );
}

const isProgram =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isProgram) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`web: ${error.message}\n`);
    process.exitCode = 1;
  }
}
