import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { versionFindings, versionInformation } from './gates/packaging.js';

/**
 * Publishing the Windows builds as a release for a version tag (E07-M03-S01).
 * It is run as `npm run release -- <command> …`, and the continuous-integration
 * workflow is its only caller. Its decisions are the exported functions below,
 * which `test/gates/release.test.ts` holds.
 *
 * It imports only Node's own modules and `./gates/packaging.js`, which does the
 * same: the job runs it from a checkout in which `npm ci` was not run, and it
 * never imports `scripts/dist.js`, which loads the packager at its top.
 *
 * - `plan`: which tree to build and whether to publish it;
 * - `prepare`: put the tag's version into the tree's `package.json`;
 * - `verify`: read the two built files and fail unless both carry that version;
 * - `notes`: the tag's annotation, for the release page;
 * - `on-main`: fail unless the tag's commit is on `main`;
 * - `summary`: what the run would publish, as Markdown for the job summary.
 */

const PRODUCT = 'Trunks Graph';

/** A version tag, exactly: `v`, then three numbers in decimal digits. */
const TAG = /^v([0-9]+)\.([0-9]+)\.([0-9]+)$/;

/** The version a tag names, without its `v`, or `undefined` for anything but a version tag. */
export function versionOfTag(tag) {
  const match = TAG.exec(tag);
  return match === null ? undefined : `${match[1]}.${match[2]}.${match[3]}`;
}

/** The tag a ref names, when it is a tag ref; `undefined` for a branch or anything else. */
function tagOfRef(ref) {
  return ref.startsWith('refs/tags/') ? ref.slice('refs/tags/'.length) : undefined;
}

/** A publication of `tag`, or a refusal with the reason, which the caller prints. */
function publication(tag) {
  const version = versionOfTag(tag);
  if (version === undefined) {
    throw new Error(`"${tag}" is not a version tag: it must be v<x>.<y>.<z> in decimal digits`);
  }
  return { mode: 'publish', tag, version, ref: tag };
}

/**
 * What a run does, from the event that started it.
 *
 * | event | mode | tag | the tree is checked out at |
 * | --- | --- | --- | --- |
 * | `push` of `refs/tags/v<x>.<y>.<z>` | `publish` | that tag | that tag |
 * | `workflow_dispatch` with a tag input | `publish` | the input | that tag |
 * | anything else | `dry-run` | the newest `v*` tag behind the commit | the commit |
 *
 * `newestTag` is read lazily, because only a dry run needs it. A tag that is
 * not exactly `v<x>.<y>.<z>` is refused by throwing.
 */
export function plan({ event, ref, sha, inputTag }, newestTag) {
  if (event === 'push' && tagOfRef(ref) !== undefined) return publication(tagOfRef(ref));
  if (event === 'workflow_dispatch' && inputTag !== '') return publication(inputTag);
  const tag = newestTag(sha);
  const version = versionOfTag(tag);
  if (version === undefined) throw new Error(`"${tag}" is not a version tag`);
  return { mode: 'dry-run', tag, version, ref: sha };
}

/**
 * `text`, a `package.json`, with its top-level `version` set and nothing else of
 * it changed: the line is replaced where it stands, so the file's layout, its
 * line ends and the order of its keys are the tree's own.
 */
export function withVersion(text, version) {
  const before = JSON.parse(text);
  if (typeof before.version !== 'string') throw new Error('package.json has no version to set');
  const line = /^( {2}"version": ")[^"\r\n]*(",?)$/m;
  if (!line.test(text))
    throw new Error('package.json does not hold its version on a line of its own');
  const after = text.replace(line, (_, head, tail) => `${head}${version}${tail}`);
  const parsed = JSON.parse(after);
  if (JSON.stringify({ ...parsed, version: 0 }) !== JSON.stringify({ ...before, version: 0 })) {
    throw new Error('setting the version changed something else in package.json');
  }
  return after;
}

/** The two files a release holds, by the names the packager gives them. */
export function releaseFiles(version) {
  return {
    installer: `${PRODUCT} Setup ${version}.exe`,
    portable: `${PRODUCT} ${version} Portable.exe`,
  };
}

/**
 * The installer and the portable executable among `names`, the files of the output folder, selected
 * as the packaging gate selects them: among the `.exe` files, exactly one holds ` Setup ` and exactly
 * one ends in ` Portable.exe`, and they are named as {@link releaseFiles} says. Every other file is
 * ignored. `files` are the executables chosen, a wrongly named one included so that its version
 * information is read too, and `findings` what is wrong with the choice.
 */
export function selectFiles(names, version) {
  const executables = names.filter((name) => name.endsWith('.exe'));
  const kinds = {
    installer: executables.filter((name) => name.includes(' Setup ')),
    portable: executables.filter((name) => name.endsWith(' Portable.exe')),
  };
  const expected = releaseFiles(version);
  const files = [];
  const findings = [];
  for (const [kind, found] of Object.entries(kinds)) {
    if (found.length !== 1) {
      findings.push(`expected one ${kind} executable in the output, found ${String(found.length)}`);
      continue;
    }
    files.push([kind, found[0]]);
    if (found[0] !== expected[kind]) {
      findings.push(`the ${kind} is named "${found[0]}", not "${expected[kind]}"`);
    }
  }
  return { files, findings };
}

/** The tag object's message, from `git cat-file -p`: everything after the header's blank line. */
export function annotationOf(raw) {
  const at = raw.search(/\r?\n\r?\n/);
  return at === -1 ? '' : raw.slice(at).trim();
}

/** The arguments `gh release create` is given for a tag: no draft, no pre-release flag, no generated notes. */
export function releaseArguments(tag, version, notes) {
  const { installer, portable } = releaseFiles(version);
  return [
    'release',
    'create',
    tag,
    '--verify-tag',
    '--title',
    `${PRODUCT} ${version}`,
    '--notes-file',
    notes,
    ...[installer, portable].map((name) => `assets/${name}#${name}`),
  ];
}

/** The options of a command line: each `--name value`, and a name left without a value reads as empty. */
export function optionsOf(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    const name = argv[index];
    if (!name.startsWith('--')) throw new Error(`unexpected argument "${name}"`);
    const next = argv[index + 1];
    if (next === undefined || next.startsWith('--')) options[name.slice(2)] = '';
    else {
      options[name.slice(2)] = next;
      index += 1;
    }
  }
  return options;
}

/** An option the command cannot run without. */
function required(options, name) {
  const value = options[name];
  if (value === undefined || value === '') throw new Error(`--${name} is required`);
  return value;
}

/** Git, run here, its output as text. */
function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8' });
}

function newestTagBehind(sha) {
  try {
    return git('describe', '--tags', '--abbrev=0', '--match', 'v*', sha).trim();
  } catch {
    throw new Error(`no v* tag is behind ${sha}`);
  }
}

/** `key=value` lines, printed and appended to the file Actions reads outputs from. */
function output(pairs) {
  const text = Object.entries(pairs)
    .map(([key, value]) => `${key}=${value}\n`)
    .join('');
  process.stdout.write(text);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, text);
}

function planCommand(options) {
  output(
    plan(
      {
        event: required(options, 'event'),
        ref: required(options, 'ref'),
        sha: required(options, 'sha'),
        inputTag: options['input-tag'] ?? '',
      },
      newestTagBehind,
    ),
  );
}

function prepareCommand(options) {
  const version = required(options, 'version');
  if (versionOfTag(`v${version}`) === undefined) throw new Error(`"${version}" is not x.y.z`);
  const path = join(required(options, 'tree'), 'package.json');
  writeFileSync(path, withVersion(readFileSync(path, 'utf8'), version));
  process.stdout.write(`prepare: ${path} is at version ${version}\n`);
}

function verifyCommand(options) {
  const version = required(options, 'version');
  const folder = join(required(options, 'tree'), 'release');
  const { files, findings } = selectFiles(readdirSync(folder), version);
  for (const [kind, name] of files) {
    const information = versionInformation(join(folder, name));
    findings.push(
      ...versionFindings(`the ${kind}, ${name}`, information, { productName: PRODUCT, version }),
    );
  }
  for (const finding of findings) process.stderr.write(`release: ${finding}\n`);
  if (findings.length > 0) process.exitCode = 1;
  else process.stdout.write(`release: both files carry version ${version}\n`);
}

function notesCommand(options) {
  const tag = required(options, 'tag');
  if (git('cat-file', '-t', `refs/tags/${tag}`).trim() !== 'tag') {
    throw new Error(`${tag} is not an annotated tag`);
  }
  const message = annotationOf(git('cat-file', '-p', `refs/tags/${tag}`));
  if (message === '') throw new Error(`the annotation of ${tag} is empty`);
  writeFileSync(required(options, 'out'), `${message}\n`);
}

function onMainCommand(options) {
  const tag = required(options, 'tag');
  try {
    git('merge-base', '--is-ancestor', `refs/tags/${tag}^{commit}`, 'origin/main');
  } catch {
    throw new Error(`${tag} is not on main: its commit is not an ancestor of origin/main`);
  }
}

function summaryCommand(options) {
  const [mode, tag, version] = ['mode', 'tag', 'version'].map((name) => required(options, name));
  const folder = join(required(options, 'tree'), 'release');
  const sizes = Object.values(releaseFiles(version)).map(
    (name) => `- ${name}: ${String(statSync(join(folder, name)).size)} bytes`,
  );
  const notes = readFileSync(required(options, 'notes'), 'utf8').trimEnd();
  const command = ['gh', ...releaseArguments(tag, version, 'assets/release-notes.md')]
    .map((word) => (/[\s#]/.test(word) ? `"${word}"` : word))
    .join(' ');
  process.stdout.write(
    [
      `## Release ${mode}`,
      '',
      `- mode: ${mode}`,
      `- tag: ${tag}`,
      `- version: ${version}`,
      ...sizes,
      '',
      '### Notes',
      '',
      notes,
      '',
      '### The `publish` job would run',
      '',
      '```',
      command,
      '```',
      '',
    ].join('\n'),
  );
}

const COMMANDS = {
  plan: planCommand,
  prepare: prepareCommand,
  verify: verifyCommand,
  notes: notesCommand,
  'on-main': onMainCommand,
  summary: summaryCommand,
};

/** Run as a program, a command; imported, as `test/gates/` does, nothing runs. */
if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  try {
    const [name, ...rest] = process.argv.slice(2);
    const command = Object.hasOwn(COMMANDS, name ?? '') ? COMMANDS[name] : undefined;
    if (command === undefined) throw new Error(`unknown command "${String(name)}"`);
    command(optionsOf(rest));
  } catch (error) {
    process.stderr.write(`release: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
