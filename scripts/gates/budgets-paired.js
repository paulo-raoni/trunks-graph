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
 * red. A case whose first series reads any verdict red is read in a second
 * series of the same length, in the same job, and a verdict is red only when it
 * is red in both; nothing further is read. No reading is discarded, and none
 * stops the series: a case that fails in a tree is read again in it. How a
 * verdict is decided is in `budgets-paired-figures.js`; a figure missing from
 * any Base reading is printed as unmeasured on the runner, with the assertion
 * that ended the case, and holds nothing.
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

/** A series of `id` (`which` names it): Base, head, Base, head, ... {@link READINGS} of each. */
async function series(id, base, head, out, which) {
  const readings = { base: [], head: [] };
  for (let at = 1; at <= READINGS; at += 1) {
    for (const [side, tree] of [
      ['base', base],
      ['head', head],
    ]) {
      process.stdout.write(
        `\n=== ${id}: ${which} series, ${side} reading ${String(at)} of ${String(READINGS)} ===\n`,
      );
      const one = await readOnce(id, tree);
      writeFileSync(join(out, `${id}-${which}-${side}-${String(at)}.txt`), one.output);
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

/** One series' verdict of one figure, with its readings and, when unmeasured, what ended the case. */
function verdictOf(name, readings) {
  const of = (side) => readings[side].map((one) => one.figures.get(name)?.value);
  const result = pairedVerdict(of('base'), of('head'), SMALLER_IS_WORSE.includes(name));
  const lacking = readings.base.find((one) => !one.figures.has(name));
  const ended = result.verdict === 'unmeasured' ? endedBy(lacking?.output ?? '') : '';
  return { ...result, of, ended };
}

/** What one series says of a figure, with the medians, spread and margin it rests on. */
function describe(result) {
  const how =
    result.why ??
    `Base median ${String(result.baseMedian)}, head median ${String(result.headMedian)}, ` +
      `Base spread ${String(result.spread)}, margin ${String(result.margin)}`;
  return `${result.verdict.toUpperCase()} (${how})`;
}

/** Whether any figure of a series reads red on its own. */
export function anyRed(id, readings) {
  return [...namesOf(id, readings)].some((name) => verdictOf(name, readings).verdict === 'red');
}

/**
 * The lines of one figure's verdict, and whether it is red: red only when it is
 * red in the first series and, when a second was read, in the second too
 * (`AGENTS.md` §11). A figure unmeasured on the runner has no `red` at all.
 */
function figureLines(name, first, second) {
  const one = verdictOf(name, first);
  if (one.verdict === 'unmeasured') {
    return { lines: [`- ${name}: unmeasured on the runner; the case ended at: ${one.ended}`] };
  }
  const two = second === undefined ? undefined : verdictOf(name, second);
  const absolute = (side) =>
    first[side].map((each) => each.figures.get(name)?.absolute ?? 'missing').join(' ');
  const red = one.verdict === 'red' && (two === undefined || two.verdict === 'red');
  return {
    red,
    lines: [
      `- ${name}: ${red ? 'RED' : 'GREEN'}`,
      `    first series: ${describe(one)}`,
      ...(two === undefined ? [] : [`    second series: ${describe(two)}`]),
      `    Base readings: ${one.of('base').map(String).join(', ')}; absolute: ${absolute('base')}`,
      `    head readings: ${one.of('head').map(String).join(', ')}; absolute: ${absolute('head')}`,
      ...(two === undefined
        ? []
        : [
            `    second series Base readings: ${two.of('base').map(String).join(', ')}`,
            `    second series head readings: ${two.of('head').map(String).join(', ')}`,
          ]),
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

/**
 * The table of every verdict, and whether any is red. `second` is the second
 * series, read only when `first` read a verdict red: a verdict is red only when
 * it is red in both.
 */
export function tableOf(id, first, second) {
  const lines = [
    `case ${id}: ${String(READINGS)} readings of each tree, Base first, alternating; ` +
      (second === undefined ? 'no verdict red, so no second series' : 'second series read'),
  ];
  const carried = [];
  let red = false;
  for (const name of namesOf(id, first)) {
    const figure = figureLines(name, first, second);
    red ||= figure.red === true;
    if (figure.red === undefined) carried.push(name);
    lines.push(...figure.lines);
  }
  lines.push(...endingLines(first));
  if (second !== undefined) {
    lines.push(...endingLines(second).map((line) => `second series ${line}`));
  }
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
  const base = argumentOf('--base');
  const head = argumentOf('--head');
  const first = await series(id, base, head, out, 'first');
  const second = anyRed(id, first) ? await series(id, base, head, out, 'second') : undefined;
  const { text, red } = tableOf(id, first, second);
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
