import { optionsOf } from './options';
import { readExport } from './read';
import { snapshotText } from './snapshot-text';
import { writeWhole } from './write';

/**
 * The exporter's program: a snapshot of a local clone, written to a file
 * (`docs/INTEGRATION-WEB.md` §3). `scripts/export.js` bundles it and runs it.
 */

/** The version of `package.json`, which `scripts/export.js` puts in its place. */
declare const TRUNKS_GRAPH_VERSION: string;

/** Export as `args` say, and say what was written. */
async function exported(args: readonly string[]): Promise<string> {
  // npm runs a script in the package's folder, and says where the command was typed.
  const options = optionsOf(args, process.env['INIT_CWD'] ?? process.cwd());
  const { page, name } = await readExport(options);
  const text = snapshotText(page, {
    generator: `trunks-graph ${TRUNKS_GRAPH_VERSION}`,
    name,
    commitUrl: options.commitUrl,
    pretty: options.pretty,
  });
  writeWhole(options.out, text);
  const older = page.hasMore ? 'older commits left out' : 'no older commit left out';
  return (
    `Wrote ${options.out}: ${String(page.commits.count)} commits, ${older}, ` +
    `${String(Buffer.byteLength(text))} bytes.`
  );
}

try {
  process.stdout.write(`${await exported(process.argv.slice(2))}\n`);
} catch (error: unknown) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
