import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { baseOfRef } from './budgets-paired-base.js';
import { CASES, commandOf, copyCases } from './budgets-paired-cases.js';
import { SMALLER_IS_WORSE, endedBy, figuresOf, pairedVerdict } from './budgets-paired-figures.js';

export * from './budgets-paired-base.js';
export * from './budgets-paired-cases.js';
export * from './budgets-paired-figures.js';

/**
 * The wall-clock budgets as a paired comparison with a lane's Base, on one
 * runner (`AGENTS.md` §11, *Paired readings*).
 *
 * Three modes, reached through `npm run gates:budgets:paired`, which is how the
 * workflow calls this file (§11, *One gate script*: the workflow inlines none of
 * it):
 *
 * - `--print-base --ref <github.ref>`: the Base of the pushed ref, run in the
 *   head tree. `base=<sha>` goes to standard output, for `$GITHUB_OUTPUT`; the
 *   Base's subject and how it was found go to standard error. Which commit is
 *   the Base is decided in `budgets-paired-base.js`.
 * - `--copy-cases --base <dir> --head <dir>`: copy the head's case files and the
 *   helpers they import into the Base's tree, naming each path, so that one case
 *   file is run against both trees.
 * - `--base <dir> --head <dir> --case <id>`: the series for one case id of
 *   `budgets-paired-cases.js`. Exit 0 when no paired verdict is red, 1 otherwise.
 *
 * **The series** is {@link READINGS} readings of each tree, Base first,
 * alternating, the number fixed here and never extended because a verdict reads
 * red. No reading is discarded, and none stops the series: a case that fails in
 * a tree is read again in it. How a verdict is decided is in
 * `budgets-paired-figures.js`; a figure missing from every reading of both trees
 * is printed as unmeasured on the runner, with the assertion that ended the
 * case, and holds nothing.
 *
 * **The regime.** Every reading runs with `CI=true`, which holds each case to
 * the wide limits of `perf/baselines.ts`; their verdict is recorded beside every
 * reading and decides nothing here.
 */

/** Readings of each tree, fixed (§11: never extended because a verdict reads red). */
export const READINGS = 5;

/** One reading: the case's command in `tree`, its output kept and echoed. */
function readOnce(id, tree) {
  return new Promise((done) => {
    const started = Date.now();
    const child = spawn(process.execPath, commandOf(id, tree), {
      cwd: tree,
      env: { ...process.env, CI: 'true' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    for (const stream of [child.stdout, child.stderr]) {
      stream.on('data', (chunk) => {
        output += chunk.toString();
        process.stdout.write(chunk);
      });
    }
    child.on('error', (failure) => {
      output += `${String(failure)}\n`;
    });
    child.on('close', (code) => {
      done({ output, code, seconds: (Date.now() - started) / 1000 });
    });
  });
}

/** The series of `id`: Base, head, Base, head, ... {@link READINGS} of each. */
async function series(id, base, head, out) {
  const readings = { base: [], head: [] };
  for (let at = 1; at <= READINGS; at += 1) {
    for (const [side, tree] of [
      ['base', base],
      ['head', head],
    ]) {
      process.stdout.write(
        `\n=== ${id}: ${side} reading ${String(at)} of ${String(READINGS)} ===\n`,
      );
      const one = await readOnce(id, tree);
      writeFileSync(join(out, `${id}-${side}-${String(at)}.txt`), one.output);
      readings[side].push({ ...one, ...figuresOf(one.output) });
    }
  }
  return readings;
}

/** The names a case's table holds: the ones it must print, then any other it did. */
function namesOf(id, readings) {
  const names = new Set(CASES[id].figures);
  for (const one of [...readings.base, ...readings.head]) {
    for (const name of one.figures.keys()) names.add(name);
  }
  return names;
}

/** The lines of one figure's verdict, whether it is red, and whether it was measured at all. */
function figureLines(name, readings) {
  const of = (side) => readings[side].map((one) => one.figures.get(name)?.value);
  const result = pairedVerdict(of('base'), of('head'), SMALLER_IS_WORSE.includes(name));
  if (result.verdict === 'unmeasured') {
    const ended = endedBy(readings.base[0]?.output ?? '');
    return { lines: [`- ${name}: unmeasured on the runner; the case ended at: ${ended}`] };
  }
  const absolute = (side) =>
    readings[side].map((one) => one.figures.get(name)?.absolute ?? 'missing').join(' ');
  const how =
    result.why ??
    `Base median ${String(result.baseMedian)}, head median ${String(result.headMedian)}, ` +
      `Base spread ${String(result.spread)}`;
  return {
    red: result.verdict === 'red',
    lines: [
      `- ${name}: ${result.verdict.toUpperCase()} (${how})`,
      `    Base readings: ${of('base').map(String).join(', ')}; absolute: ${absolute('base')}`,
      `    head readings: ${of('head').map(String).join(', ')}; absolute: ${absolute('head')}`,
    ],
  };
}

/** How each tree's readings ended: the exit codes, the seconds, the scrolled case's references. */
function endingLines(readings) {
  return ['base', 'head'].flatMap((side) => {
    const each = readings[side];
    const references = each.flatMap((one) => one.references);
    return [
      `${side} exit codes: ${each.map((one) => String(one.code)).join(' ')}; ` +
        `seconds: ${each.map((one) => one.seconds.toFixed(0)).join(' ')}`,
      ...(references.length > 0 ? [`${side} reference percentiles: ${references.join('; ')}`] : []),
    ];
  });
}

/** The table of every verdict, and whether any is red. */
export function tableOf(id, readings) {
  const lines = [`case ${id}: ${String(READINGS)} readings of each tree, Base first, alternating`];
  const carried = [];
  let red = false;
  for (const name of namesOf(id, readings)) {
    const figure = figureLines(name, readings);
    red ||= figure.red === true;
    if (figure.red === undefined) carried.push(name);
    lines.push(...figure.lines);
  }
  lines.push(...endingLines(readings));
  if (carried.length > 0) {
    lines.push(`carried finding: unmeasured on the runner: ${carried.join('; ')}`);
  }
  return { text: lines.join('\n'), red };
}

function argumentOf(name) {
  const at = process.argv.indexOf(name);
  const value = at < 0 ? undefined : process.argv[at + 1];
  if (value === undefined) throw new Error(`${name} needs a value`);
  return resolve(value);
}

async function main() {
  if (process.argv.includes('--print-base')) {
    const ref = process.argv[process.argv.indexOf('--ref') + 1] ?? '';
    const found = baseOfRef(process.cwd(), ref);
    process.stderr.write(`Base ${found.hash}: ${found.subject} (${found.how})\n`);
    process.stdout.write(`base=${found.hash}\n`);
    return 0;
  }
  if (process.argv.includes('--copy-cases')) {
    for (const line of copyCases(argumentOf('--head'), argumentOf('--base'))) {
      process.stdout.write(`${line}\n`);
    }
    return 0;
  }
  const id = process.argv[process.argv.indexOf('--case') + 1] ?? '';
  const out = join(process.cwd(), 'budgets-paired');
  mkdirSync(out, { recursive: true });
  const readings = await series(id, argumentOf('--base'), argumentOf('--head'), out);
  const { text, red } = tableOf(id, readings);
  writeFileSync(join(out, `${id}-table.txt`), `${text}\n`);
  process.stdout.write(`\n${text}\n`);
  return red ? 1 : 0;
}

/** Run as a program, the gate; imported, as `test/gates/` does, nothing runs. */
if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (failure) => {
      process.stderr.write(`${failure instanceof Error ? failure.message : String(failure)}\n`);
      process.exitCode = 1;
    },
  );
}
