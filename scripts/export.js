import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { build } from 'esbuild';

/**
 * `npm run export`: bundle `src/export/` into a temporary folder, run it in this
 * process with this command line, and remove the folder. Nothing is written in
 * the checkout, and none of it is part of the desktop application's build.
 */

const repository = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));

const { version } = JSON.parse(await readFile(repository('package.json'), 'utf8'));
const folder = await mkdtemp(join(tmpdir(), 'trunks-graph-export-'));
try {
  const program = join(folder, 'export.mjs');
  await build({
    entryPoints: [repository('src/export/main.ts')],
    outfile: program,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node24',
    define: { TRUNKS_GRAPH_VERSION: JSON.stringify(version) },
    logLevel: 'error',
  });
  await import(pathToFileURL(program).href);
} finally {
  await rm(folder, { recursive: true, force: true });
}
