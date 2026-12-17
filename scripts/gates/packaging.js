import { execFileSync } from 'node:child_process';
import {
  closeSync,
  existsSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readdirSync,
  readSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { repositoryRoot, report } from './tree.js';

/**
 * The Windows packaging, built and read without installing anything
 * (E07-M01-S05). It is a gate of its own, like the budgets, and is in none of
 * the tiers (`AGENTS.md` §11): the reviewer runs it, `npm run gates:packaging`.
 *
 * It packages both targets exactly as `npm run dist` does, through the same
 * function, into a temporary folder of its own rather than `release/`, and
 * fails unless:
 *
 * - the installer and the portable executable both exist;
 * - each of them, and the application executable they carry, names the product,
 *   the release, the company and the copyright below in its file version
 *   information;
 * - the archive the application runs from holds `package.json` and files under
 *   `dist/`, and no other path, and nothing sits beside it. It is read in
 *   `win-unpacked/`, the folder the packager compresses into both targets: on
 *   2026-11-21 the `app.asar` 7-Zip took out of the installer and out of the
 *   portable executable had the same SHA-256 as that folder's;
 * - the NSIS include file holds exactly the instructions below, macro by macro
 *   and in order, no instruction outside them and no character outside
 *   printable ASCII, and the configuration includes it;
 * - the packager's `appId` is the id `src/app/main.ts` gives the window.
 *
 * **What it changes, and says so.** The packager takes the application from
 * `dist/`, so packaging writes the production build there. `scripts/build.js`
 * keeps `dist/` as the development build every other gate and `npm start` use,
 * so this gate rebuilds that when it is done, whatever the verdict.
 */

/**
 * The release the files must name. **Not read from `package.json`**: the
 * version in the files is what this gate checks, and an expectation taken from
 * the input that produced it would agree with a wrong version planted there.
 * The version is `0.0.0`, which `package.json` also holds: a build from source
 * is no release and says so, and a released build carries its tag's version, set
 * by `scripts/release.js` (E07-M03-S01). Moving the version moves this line in
 * the same commit.
 */
export const RELEASE = { productName: 'Trunks Graph', version: '0.0.0' };

/**
 * The company and the copyright the files must name, both by the owner's ruling
 * of 2026-11-26 (`docs/PLAN.md`, carried item 32). The copyright names the year
 * and the holder `LICENSE` names, with the sign `©` where `LICENSE` writes
 * `Copyright (c) 2026 Paulo Raoni`. Without them the builds carried the Electron
 * executable's own, `GitHub, Inc.`. Written here, not read from `package.json`,
 * for the same reason as {@link RELEASE}.
 */
export const OWNER = {
  companyName: 'Trunks Graph',
  legalCopyright: 'Copyright © 2026 Paulo Raoni',
};

/** The include file, as `build.nsis.include` in `package.json` must name it. */
export const INCLUDE_FILE = 'resources/installer.nsh';

/** The two shell verbs of the context-menu entry, under the current user's classes. */
export const VERB_KEYS = [
  'Software\\Classes\\Directory\\shell\\TrunksGraph',
  'Software\\Classes\\Directory\\Background\\shell\\TrunksGraph',
];

/** The folder electron-builder's installer copies itself into, under the user's local application data. */
export const UPDATER_FOLDER = '$LOCALAPPDATA\\trunks-graph-updater';

const INSTALLED_EXECUTABLE = '$INSTDIR\\${APP_EXECUTABLE_FILENAME}';

/**
 * Every instruction line of each macro of the include file, in the order NSIS reads them, with its
 * arguments unquoted and joined by ` | `. Nothing more, nothing less and nothing in another order:
 * every line of a macro is held here whatever its instruction, so a jump, a `Return` or a guard moved
 * is a line the gate does not expect. The `!macro` and `!macroend` lines that bound a macro are not
 * among its lines.
 */
export const EXPECTED_MACROS = {
  customInstall: VERB_KEYS.flatMap((key) => [
    `WriteRegStr | HKCU | ${key} |  | Open in Trunks Graph`,
    `WriteRegStr | HKCU | ${key} | Icon | ${INSTALLED_EXECUTABLE}`,
    `WriteRegStr | HKCU | ${key}\\command |  | "${INSTALLED_EXECUTABLE}" "%V\\."`,
  ]),
  customUnInstall: [
    ...VERB_KEYS.map((key) => `DeleteRegKey | HKCU | ${key}`),
    // The installer's copy of itself, removed at an uninstall and kept at an upgrade.
    '${ifNot} | ${isUpdated}',
    `RMDir | /r | ${UPDATER_FOLDER}`,
    '${endIf}',
  ],
};

/** An argument of an NSIS instruction: quoted in any of its three quotes, or a bare word. */
const ARGUMENT = /"([^"]*)"|'([^']*)'|`([^`]*)`|(\S+)/g;

/** One line's words, unquoted. */
function wordsOf(line) {
  return [...line.matchAll(ARGUMENT)].map(
    (match) => match.slice(1).find((part) => part !== undefined) ?? '',
  );
}

/** A line NSIS reads as an instruction: neither blank nor a comment. */
function isInstruction(line) {
  return line !== '' && !line.startsWith(';') && !line.startsWith('#');
}

/**
 * Every instruction line of `text`, by the macro it is in. A macro is its name (the words of its
 * `!macro` line after the first, so a parameter is part of it), the number of that line, its
 * instruction lines in order, and whether a `!macroend` closed it. Every instruction line outside a
 * macro is listed apart. A line is `{ line, instruction }`: its number, counted from 1, and its words
 * unquoted and joined by ` | `. Inside a macro only a bare `!macroend` closes it; every other line, a
 * second `!macro` among them, is one of its lines.
 */
export function includeMacros(text) {
  const macros = [];
  const outside = [];
  let open;
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (!isInstruction(line)) return;
    const words = wordsOf(line);
    const head = (words[0] ?? '').toLowerCase();
    const entry = { line: index + 1, instruction: words.join(' | ') };
    if (open === undefined) {
      if (head === '!macro') {
        open = { name: words.slice(1).join(' | '), line: index + 1, lines: [], closed: false };
        macros.push(open);
      } else outside.push(entry);
    } else if (head === '!macroend' && words.length === 1) {
      open.closed = true;
      open = undefined;
    } else open.lines.push(entry);
  });
  return { macros, outside };
}

/**
 * One macro's lines against the lines expected of it, as ordered sequences: what is left over of each
 * once the longest run of lines the two share in order is taken out. A line of the file left over is
 * one the gate does not expect there (added, moved or repeated); an expected line left over is one the
 * file does not hold there (missing, or moved). Where both are left over at one place, the expected
 * line is reported first.
 */
function sequenceFindings(macro, expected) {
  const found = macro.lines.map((each) => each.instruction);
  const shared = sharedRuns(expected, found);
  const findings = [];
  let [i, j] = [0, 0];
  while (i < expected.length || j < found.length) {
    // Inside the loop at most one of the two has run out, and its side reads `undefined`.
    if (expected[i] === found[j]) [i, j] = [i + 1, j + 1];
    else if (i < expected.length && (j === found.length || shared[i + 1][j] >= shared[i][j + 1])) {
      const after = j === 0 ? macro.line : macro.lines[j - 1].line;
      findings.push(
        `${INCLUDE_FILE} ${macro.name} does not hold \`${expected[i]}\` where the gate expects it, after line ${String(after)}`,
      );
      i += 1;
    } else {
      findings.push(
        `${INCLUDE_FILE} line ${String(macro.lines[j].line)}, in ${macro.name}: \`${found[j]}\` is not an instruction the gate expects there`,
      );
      j += 1;
    }
  }
  return findings;
}

/** `shared[i][j]`: the length of the longest run of lines that `expected[i..]` and `found[j..]` share in order. */
function sharedRuns(expected, found) {
  const shared = Array.from({ length: expected.length + 1 }, () =>
    new Array(found.length + 1).fill(0),
  );
  for (let i = expected.length - 1; i >= 0; i -= 1) {
    for (let j = found.length - 1; j >= 0; j -= 1) {
      shared[i][j] =
        expected[i] === found[j]
          ? shared[i + 1][j + 1] + 1
          : Math.max(shared[i + 1][j], shared[i][j + 1]);
    }
  }
  return shared;
}

/** Every character of `text` outside printable ASCII, its line ends (`\n` or `\r\n`) aside, with its line. */
function characterFindings(text) {
  return text.split(/\r?\n/).flatMap((line, index) =>
    [...line]
      .filter((character) => !/^[\x20-\x7e]$/.test(character))
      .map((character) => {
        const code = (character.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0');
        return `${INCLUDE_FILE} line ${String(index + 1)} holds U+${code}, which is outside printable ASCII`;
      }),
  );
}

/**
 * The include file against {@link EXPECTED_MACROS}, macro by macro, in order and both ways; every
 * instruction outside a macro; every macro defined twice, not expected or left open; every character
 * outside printable ASCII; and the file's place in the configuration.
 */
export function includeFindings(text, configuration) {
  const { macros, outside } = includeMacros(text);
  const findings = outside.map(
    (each) =>
      `${INCLUDE_FILE} line ${String(each.line)}: \`${each.instruction}\` is outside every macro`,
  );
  const defined = new Set();
  for (const macro of macros) {
    if (defined.has(macro.name)) {
      findings.push(
        `${INCLUDE_FILE} line ${String(macro.line)} defines the macro ${macro.name} a second time`,
      );
    } else if (Object.hasOwn(EXPECTED_MACROS, macro.name)) {
      findings.push(...sequenceFindings(macro, EXPECTED_MACROS[macro.name]));
    } else {
      findings.push(
        `${INCLUDE_FILE} line ${String(macro.line)} defines the macro ${macro.name}, which the gate does not expect`,
      );
    }
    if (!macro.closed) {
      findings.push(
        `${INCLUDE_FILE} line ${String(macro.line)} opens the macro ${macro.name}, and no !macroend closes it`,
      );
    }
    defined.add(macro.name);
  }
  for (const name of Object.keys(EXPECTED_MACROS)) {
    if (!defined.has(name)) findings.push(`${INCLUDE_FILE} does not define the macro ${name}`);
  }
  findings.push(...characterFindings(text));
  if (configuration.nsis?.include !== INCLUDE_FILE) {
    findings.push(
      `package.json build.nsis.include is not ${INCLUDE_FILE}, so the installer would not include it`,
    );
  }
  return findings;
}

/** The id `src/app/main.ts` gives the window, against the packager's `appId`. */
export function appIdFindings(configuration, mainSource) {
  const given = /APP_USER_MODEL_ID = '([^']*)'/.exec(mainSource)?.[1];
  if (given === undefined) return ['src/app/main.ts gives the window no APP_USER_MODEL_ID'];
  return given === configuration.appId
    ? []
    : [
        `src/app/main.ts gives the window the id "${given}", and the packager's appId is "${String(configuration.appId)}"`,
      ];
}

/**
 * The paths of the files an `asar` archive holds, read from its header: a
 * pickled length, then the header's own pickle, whose string is a JSON tree of
 * `files`. The 16 bytes before the JSON are four 32-bit little-endian numbers;
 * the second is the size of the header's pickle and the fourth the JSON's length.
 */
export function asarPaths(header) {
  const length = header.readUInt32LE(12);
  const tree = JSON.parse(header.subarray(16, 16 + length).toString('utf8'));
  const paths = [];
  const walk = (node, prefix) => {
    for (const [name, child] of Object.entries(node.files ?? {})) {
      if (child.files === undefined) paths.push(`${prefix}${name}`);
      else walk(child, `${prefix}${name}/`);
    }
  };
  walk(tree, '');
  return paths.sort();
}

/** What the archive may hold (task scope 1): `package.json`, and files under `dist/`, and the two it cannot run without. */
export function archiveFindings(paths) {
  const findings = paths
    .filter((path) => path !== 'package.json' && !path.startsWith('dist/'))
    .map((path) => `the archive holds ${path}, which is neither package.json nor under dist/`);
  for (const required of ['package.json', 'dist/main.cjs']) {
    if (!paths.includes(required)) findings.push(`the archive does not hold ${required}`);
  }
  return findings;
}

/**
 * What may sit in the application's `resources/` folder: the archive, and
 * nothing of this repository unpacked or copied beside it.
 *
 * `elevate.exe` is the packager's own helper, not a file of this repository.
 * electron-builder 26.18.0 puts it into the portable target's payload and then
 * into `win-unpacked/`, and its portable options have no switch for it (they
 * have no `packElevateHelper`, read in its `scheme.json`). The installer's
 * payload does not hold it, because `build.nsis.packElevateHelper` is `false`:
 * listed with 7-Zip on 2026-11-21, the installer held 72 files and the
 * portable 73, the one more being `resources\elevate.exe`.
 */
export function resourcesFindings(names) {
  return names
    .filter((name) => name !== 'app.asar' && name !== 'elevate.exe')
    .map((name) => `resources/${name} sits beside the archive, outside what it may hold`);
}

/**
 * One executable's file version information against `release` (by default {@link RELEASE}) and
 * {@link OWNER}: the product name, the company, the copyright, and the product
 * and file versions, which Windows may carry as three numbers or as four with a
 * zero last.
 */
export function versionFindings(label, information, release = RELEASE) {
  const findings = [];
  if (information.ProductName !== release.productName) {
    findings.push(
      `${label} names the product "${String(information.ProductName)}", not "${release.productName}"`,
    );
  }
  if (information.CompanyName !== OWNER.companyName) {
    findings.push(
      `${label} names the company "${String(information.CompanyName)}", not "${OWNER.companyName}"`,
    );
  }
  if (information.LegalCopyright !== OWNER.legalCopyright) {
    findings.push(
      `${label} has the copyright "${String(information.LegalCopyright)}", not "${OWNER.legalCopyright}"`,
    );
  }
  for (const field of ['ProductVersion', 'FileVersion']) {
    const value = String(information[field]);
    if (value !== release.version && value !== `${release.version}.0`) {
      findings.push(`${label} has ${field} "${value}", not ${release.version}`);
    }
  }
  return findings;
}

/**
 * Windows' own reading of a file's version information. The path goes by the environment, not quoted
 * into the script. The output is put in UTF-8 first, because Windows PowerShell writes in the console's
 * code page and the copyright's `©` would otherwise not arrive as itself.
 */
export function versionInformation(path) {
  const script =
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; ' +
    '[System.Diagnostics.FileVersionInfo]::GetVersionInfo($env:PACKAGING_GATE_FILE) | ' +
    'Select-Object ProductName, CompanyName, LegalCopyright, ProductVersion, FileVersion | ' +
    'ConvertTo-Json -Compress';
  const output = execFileSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', script],
    {
      env: { ...process.env, PACKAGING_GATE_FILE: path },
      encoding: 'utf8',
    },
  );
  return JSON.parse(output);
}

/** The first `size` bytes of the archive's header, read without the rest of the archive. */
function asarHeader(path) {
  const descriptor = openSync(path, 'r');
  try {
    const prefix = Buffer.alloc(16);
    readSync(descriptor, prefix, 0, 16, 0);
    const header = Buffer.alloc(16 + prefix.readUInt32LE(12));
    readSync(descriptor, header, 0, header.length, 0);
    return header;
  } finally {
    closeSync(descriptor);
  }
}

/** The two artefacts in the output folder, by the names the configuration gives them. */
function artefacts(output) {
  const executables = readdirSync(output).filter((name) => name.endsWith('.exe'));
  return {
    installer: executables.filter((name) => name.includes(' Setup ')),
    portable: executables.filter((name) => name.endsWith(' Portable.exe')),
  };
}

/** Everything the gate reads in a packaged output folder. */
function outputFindings(output) {
  const findings = [];
  const unpacked = join(output, 'win-unpacked');
  const executables = [
    [`the application executable`, join(unpacked, `${RELEASE.productName}.exe`)],
  ];
  for (const [kind, names] of Object.entries(artefacts(output))) {
    if (names.length !== 1)
      findings.push(`expected one ${kind} executable in the output, found ${String(names.length)}`);
    else executables.push([`the ${kind}, ${names[0]}`, join(output, names[0])]);
  }
  for (const [label, path] of executables) {
    if (existsSync(path)) findings.push(...versionFindings(label, versionInformation(path)));
    else findings.push(`${label} does not exist`);
  }
  const archive = join(unpacked, 'resources', 'app.asar');
  if (existsSync(archive)) findings.push(...archiveFindings(asarPaths(asarHeader(archive))));
  else findings.push('the application has no resources/app.asar');
  findings.push(...resourcesFindings(readdirSync(join(unpacked, 'resources'))));
  return findings;
}

/** The gate: package into a folder of its own, read it, remove it, put `dist/` back. */
async function main() {
  const packageJson = JSON.parse(readFileSync(join(repositoryRoot, 'package.json'), 'utf8'));
  const configuration = packageJson.build ?? {};
  const findings = [
    ...includeFindings(readFileSync(join(repositoryRoot, INCLUDE_FILE), 'utf8'), configuration),
    ...appIdFindings(
      configuration,
      readFileSync(join(repositoryRoot, 'src', 'app', 'main.ts'), 'utf8'),
    ),
  ];
  const output = mkdtempSync(join(tmpdir(), 'trunks-graph-packaging-'));
  const { distributeInto, failOnExit } = await import('../dist.js');
  const { buildInto } = await import('../build.js');
  try {
    await distributeInto(output);
    findings.push(...outputFindings(output));
  } catch (error) {
    findings.push(`the packager failed: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    rmSync(output, { recursive: true, force: true });
    await buildInto(join(repositoryRoot, 'dist'), false);
    process.stdout.write(
      'packaging: dist/ rebuilt in development mode, as npm run build leaves it\n',
    );
  }
  report('packaging', findings);
  // `report` sets the exit code, and the packager's own cleanup would put it back to 0.
  if (findings.length > 0) failOnExit();
}

/** Run as a program, the gate; imported, as `test/gates/` does, nothing runs. */
if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) await main();
