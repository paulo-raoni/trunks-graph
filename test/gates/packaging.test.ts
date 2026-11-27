import { readFileSync } from 'node:fs';
import { join, win32 } from 'node:path';

import { describe, expect, it } from 'vitest';

import { startupRepositoryPath } from '../../src/app/startup';

import { gateModule, root } from './report';

/**
 * What the packaging gate decides, held through its own functions over the
 * committed include file and configuration and over inputs written here. No
 * packager runs, no executable is read and nothing is installed: building the two
 * targets is the gate's own run (`npm run gates:packaging`), and these cases hold
 * what it says of what it reads.
 */

interface Configuration {
  readonly appId?: string;
  readonly nsis?: { readonly include?: string };
}

interface VersionInformation {
  readonly ProductName?: string;
  readonly CompanyName?: string;
  readonly LegalCopyright?: string;
  readonly ProductVersion?: string;
  readonly FileVersion?: string;
}

interface IncludeMacro {
  readonly name: string;
  readonly lines: readonly { readonly instruction: string }[];
  readonly closed: boolean;
}

interface Packaging {
  readonly RELEASE: { readonly productName: string; readonly version: string };
  readonly EXPECTED_MACROS: Readonly<Record<string, readonly string[]>>;
  readonly includeMacros: (text: string) => { macros: IncludeMacro[]; outside: unknown[] };
  readonly includeFindings: (text: string, configuration: Configuration) => string[];
  readonly appIdFindings: (configuration: Configuration, mainSource: string) => string[];
  readonly asarPaths: (header: Buffer) => string[];
  readonly archiveFindings: (paths: readonly string[]) => string[];
  readonly resourcesFindings: (names: readonly string[]) => string[];
  readonly versionFindings: (label: string, information: VersionInformation) => string[];
}

const gate = await gateModule<Packaging>('packaging.js');

/** With its line ends made `\n`, so a case can cut one line out by its text on any checkout. */
const includeText = readFileSync(join(root, 'resources', 'installer.nsh'), 'utf8').replace(
  /\r\n/g,
  '\n',
);
const configuration = (
  JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { build: Configuration }
).build;
const mainSource = readFileSync(join(root, 'src', 'app', 'main.ts'), 'utf8');

const VERB = 'Software\\Classes\\Directory\\shell\\TrunksGraph';
const DRIVE = 'Software\\Classes\\Drive\\shell\\TrunksGraph';
const VERB_REMOVAL = `DeleteRegKey HKCU "${VERB}"`;
const REMOVAL = 'RMDir /r "$LOCALAPPDATA\\trunks-graph-updater"';
const REMOVAL_READ = 'RMDir | /r | $LOCALAPPDATA\\trunks-graph-updater';
const GUARD = '${ifNot} ${isUpdated}';
const NOT_THERE = 'is not an instruction the gate expects there';
const TAB_LINE = includeText.split('\n').find((each) => each.includes('updater\\installer.exe'));

/** The numbers, counted from 1, of every line of `text` that is `line` once trimmed. */
function linesOf(text: string, line: string): number[] {
  return text.split('\n').flatMap((each, index) => (each.trim() === line ? [index + 1] : []));
}

/** The committed include file with `added` as a line of its own after the first line that is `after`. */
function withLineAfter(after: string, added: string): string {
  const lines = includeText.split('\n');
  lines.splice(linesOf(includeText, after)[0] ?? 0, 0, added);
  return lines.join('\n');
}

/**
 * The findings a case expects of `text`, spelled here and not taken from the gate: each after the file's
 * name, with `[[<line>]]` made the number of the first line of `text` that is `<line>` once trimmed, and
 * `[[last:<line>]]` the number of the last.
 */
function findingsOf(text: string, findings: readonly string[]): string[] {
  return findings.map((finding) => {
    const numbered = finding.replace(
      /\[\[(last:)?(.*?)\]\]/g,
      (_all, last: string | undefined, line: string) =>
        String((last === undefined ? linesOf(text, line)[0] : linesOf(text, line).at(-1)) ?? 0),
    );
    return `resources/installer.nsh ${numbered}`;
  });
}

describe('the include file holds exactly the expected lines of each macro, in order', () => {
  it('the committed file has no finding, and holds every expected line once, in its macro and in order', () => {
    expect(gate.includeFindings(includeText, configuration)).toEqual([]);
    const { macros, outside } = gate.includeMacros(includeText);
    expect([outside, macros.every((macro) => macro.closed)]).toEqual([[], true]);
    const read = macros.map((macro) => [macro.name, macro.lines.map((each) => each.instruction)]);
    expect(read).toEqual(Object.entries(gate.EXPECTED_MACROS));
  });

  it.each`
    change                                                                               | text                                                                                | findings
    ${'a key written beyond the two verbs'}                                              | ${withLineAfter('!macro customInstall', `WriteRegStr HKCU "${DRIVE}" "" "x"`)}      | ${[`line [[WriteRegStr HKCU "${DRIVE}" "" "x"]], in customInstall: \`WriteRegStr | HKCU | ${DRIVE} |  | x\` ${NOT_THERE}`]}
    ${'a verb the uninstaller does not remove'}                                          | ${includeText.replace(`  ${VERB_REMOVAL}\n`, '')}                                   | ${[`customUnInstall does not hold \`DeleteRegKey | HKCU | ${VERB}\` where the gate expects it, after line [[!macro customUnInstall]]`]}
    ${'a key written for every user rather than the current one'}                        | ${includeText.replace(`HKCU "${VERB}" "" `, `HKLM "${VERB}" "" `)}                  | ${[`customInstall does not hold \`WriteRegStr | HKCU | ${VERB} |  | Open in Trunks Graph\` where the gate expects it, after line [[!macro customInstall]]`, `line [[WriteRegStr HKLM "${VERB}" "" "Open in Trunks Graph"]], in customInstall: \`WriteRegStr | HKLM | ${VERB} |  | Open in Trunks Graph\` ${NOT_THERE}`]}
    ${'a removal made at install rather than at uninstall'}                              | ${withLineAfter('!macro customInstall', VERB_REMOVAL)}                              | ${[`line [[${VERB_REMOVAL}]], in customInstall: \`DeleteRegKey | HKCU | ${VERB}\` ${NOT_THERE}`]}
    ${"an uninstaller that leaves the installer's copy of itself"}                       | ${includeText.replace(`    ${REMOVAL}\n`, '')}                                      | ${[`customUnInstall does not hold \`${REMOVAL_READ}\` where the gate expects it, after line [[${GUARD}]]`]}
    ${'a removal that an upgrade would also make, its guard taken out'}                  | ${includeText.replace(`  ${GUARD}\n`, '').replace('  ${endIf}\n', '')}              | ${[`customUnInstall does not hold \`\${ifNot} | \${isUpdated}\` where the gate expects it, after line [[last:${VERB_REMOVAL.replace('Directory', 'Directory\\Background')}]]`, `customUnInstall does not hold \`\${endIf}\` where the gate expects it, after line [[${REMOVAL}]]`]}
    ${'the removal moved after ${endIf}, where an upgrade would also make it'}           | ${includeText.replace(`${REMOVAL}\n  \${endIf}`, `\${endIf}\n    ${REMOVAL}`)}      | ${[`customUnInstall does not hold \`${REMOVAL_READ}\` where the gate expects it, after line [[${GUARD}]]`, `line [[${REMOVAL}]], in customUnInstall: \`${REMOVAL_READ}\` ${NOT_THERE}`]}
    ${'a Return after the guard, which skips the removal and the rest of the uninstall'} | ${withLineAfter(GUARD, '    Return')}                                               | ${[`line [[Return]], in customUnInstall: \`Return\` ${NOT_THERE}`]}
    ${'a second, unguarded removal at the top of the uninstall macro'}                   | ${withLineAfter('!macro customUnInstall', `  ${REMOVAL}`)}                          | ${[`line [[${REMOVAL}]], in customUnInstall: \`${REMOVAL_READ}\` ${NOT_THERE}`]}
    ${'the guard inverted to ${if}'}                                                     | ${includeText.replace(GUARD, '${if} ${isUpdated}')}                                 | ${[`customUnInstall does not hold \`\${ifNot} | \${isUpdated}\` where the gate expects it, after line [[last:${VERB_REMOVAL.replace('Directory', 'Directory\\Background')}]]`, `line [[\${if} \${isUpdated}]], in customUnInstall: \`\${if} | \${isUpdated}\` ${NOT_THERE}`]}
    ${'the guard inverted by an ${else} before the removal'}                             | ${withLineAfter(GUARD, '  ${else}')}                                                | ${[`line [[\${else}]], in customUnInstall: \`\${else}\` ${NOT_THERE}`]}
    ${'a Return outside every macro'}                                                    | ${`${includeText}Return\n`}                                                         | ${['line [[Return]]: `Return` is outside every macro']}
    ${'a macro defined twice'}                                                           | ${`${includeText}!macro customInstall\n!macroend\n`}                                | ${['line [[last:!macro customInstall]] defines the macro customInstall a second time']}
    ${'a macro not expected, one left open and one expected and not defined'}            | ${includeText.replace('!macro customInstall', '!macro customHeader').slice(0, -10)} | ${['line [[!macro customHeader]] defines the macro customHeader, which the gate does not expect', 'line [[!macro customUnInstall]] opens the macro customUnInstall, and no !macroend closes it', 'does not define the macro customInstall']}
    ${'a tab byte in a comment line'}                                                    | ${includeText.replace('%\\trunks-graph-updater', '%\trunks-graph-updater')}         | ${[`line [[${TAB_LINE?.replace('%\\t', '%\t') ?? ''}]] holds U+0009, which is outside printable ASCII`]}
  `('$change is refused', ({ text, findings }: { text: string; findings: string[] }) => {
    expect(text).not.toBe(includeText);
    expect(gate.includeFindings(text, configuration)).toEqual(findingsOf(text, findings));
  });

  it('a commented-out instruction is not read as one', () => {
    const commented = '; WriteRegStr HKCU "a" "" "b"\n# DeleteRegKey HKCU "a"\n';
    expect(gate.includeMacros(commented)).toEqual({ macros: [], outside: [] });
  });

  it('every line of a macro is read, whatever its instruction', () => {
    const lines = '${Unless} $0|!ifdef X|IfErrors 2|StrCmp a b 2|Goto 2|Return|Call f|Abort|Quit';
    const { macros } = gate.includeMacros(`!macro m\n${lines.replaceAll('|', '\n')}\n!macroend`);
    expect(macros[0]?.lines).toHaveLength(9);
  });

  it('a configuration that does not include the file is refused', () => {
    expect(gate.includeFindings(includeText, { ...configuration, nsis: {} })).toEqual([
      'package.json build.nsis.include is not resources/installer.nsh, so the installer would not include it',
    ]);
  });
});

describe("the window's id is the packager's appId", () => {
  it('the committed source and configuration agree', () => {
    expect(gate.appIdFindings(configuration, mainSource)).toEqual([]);
  });

  it('a different id is refused, naming both', () => {
    expect(gate.appIdFindings({ appId: 'other.id' }, mainSource)).toEqual([
      'src/app/main.ts gives the window the id "io.github.paulo-raoni.trunks-graph", and the packager\'s appId is "other.id"',
    ]);
  });

  it('a source that sets no id is refused', () => {
    expect(gate.appIdFindings(configuration, 'app.whenReady();')).toEqual([
      'src/app/main.ts gives the window no APP_USER_MODEL_ID',
    ]);
  });
});

/** An asar header as the packager writes it, around the JSON tree given. */
function asarHeader(tree: unknown): Buffer {
  const json = Buffer.from(JSON.stringify(tree), 'utf8');
  const header = Buffer.alloc(16 + json.length);
  header.writeUInt32LE(4, 0);
  header.writeUInt32LE(8 + json.length, 4);
  header.writeUInt32LE(4 + json.length, 8);
  header.writeUInt32LE(json.length, 12);
  json.copy(header, 16);
  return header;
}

describe('the archive holds package.json and dist/, and nothing else', () => {
  it('the header is read to the files it lists, folders walked', () => {
    const header = asarHeader({
      files: {
        'package.json': { size: 1, offset: '0' },
        dist: {
          files: {
            'main.cjs': { size: 1, offset: '1' },
            ui: { files: { 'a.js': { size: 1, offset: '2' } } },
          },
        },
      },
    });
    expect(gate.asarPaths(header)).toEqual(['dist/main.cjs', 'dist/ui/a.js', 'package.json']);
  });

  it('the paths scope 1 allows have no finding', () => {
    expect(gate.archiveFindings(['dist/index.html', 'dist/main.cjs', 'package.json'])).toEqual([]);
  });

  it('a test file, a source file and a dependency are each refused', () => {
    expect(
      gate.archiveFindings([
        'dist/main.cjs',
        'node_modules/x/index.js',
        'package.json',
        'src/app/main.ts',
        'test/gates/packaging.test.ts',
      ]),
    ).toEqual([
      'the archive holds node_modules/x/index.js, which is neither package.json nor under dist/',
      'the archive holds src/app/main.ts, which is neither package.json nor under dist/',
      'the archive holds test/gates/packaging.test.ts, which is neither package.json nor under dist/',
    ]);
  });

  it('an archive without the entry point or the manifest is refused', () => {
    expect(gate.archiveFindings(['dist/index.html'])).toEqual([
      'the archive does not hold package.json',
      'the archive does not hold dist/main.cjs',
    ]);
  });

  it('anything unpacked beside the archive is refused', () => {
    expect(gate.resourcesFindings(['app.asar', 'app.asar.unpacked'])).toEqual([
      'resources/app.asar.unpacked sits beside the archive, outside what it may hold',
    ]);
  });

  it("the packager's own elevation helper beside the archive is not refused", () => {
    expect(gate.resourcesFindings(['app.asar', 'elevate.exe'])).toEqual([]);
  });
});

describe('each executable names the product, the release, the company and the copyright', () => {
  const owner = { CompanyName: 'Trunks Graph', LegalCopyright: 'Copyright © 2026 Paulo Raoni' };
  const versions = { ProductVersion: '0.4.0', FileVersion: '0.4.0.0' };
  const right = { ProductName: 'Trunks Graph', ...owner, ...versions };

  it('the release is 0.4.0 of Trunks Graph', () => {
    expect(gate.RELEASE).toEqual({ productName: 'Trunks Graph', version: '0.4.0' });
  });

  it('the right name and version, in three numbers or four, have no finding', () => {
    expect(gate.versionFindings('the installer', right)).toEqual([]);
    expect(gate.versionFindings('the installer', { ...right, FileVersion: '0.4.0' })).toEqual([]);
  });

  it("the copyright names LICENSE's year and holder with the sign ©, and Electron 44.3.0's own company and copyright are refused", () => {
    // The sign is the owner's ruling of 2026-11-26; LICENSE writes `(c)` in its place.
    const license = readFileSync(join(root, 'LICENSE'), 'utf8');
    expect(license).toContain(owner.LegalCopyright.replace('©', '(c)'));
    // As node_modules/electron/dist/electron.exe of Electron 44.3.0 carries them.
    const electron = {
      CompanyName: 'GitHub, Inc.',
      LegalCopyright: 'Copyright (C) 2015 GitHub, Inc. All rights reserved.',
    };
    expect(gate.versionFindings('the portable', { ...right, ...electron })).toEqual([
      'the portable names the company "GitHub, Inc.", not "Trunks Graph"',
      'the portable has the copyright "Copyright (C) 2015 GitHub, Inc. All rights reserved.", not "Copyright © 2026 Paulo Raoni"',
    ]);
  });

  it('a wrong version is refused in each field', () => {
    expect(
      gate.versionFindings('the portable', {
        ...right,
        ProductVersion: '0.4.1',
        FileVersion: '0.4.1.0',
      }),
    ).toEqual([
      'the portable has ProductVersion "0.4.1", not 0.4.0',
      'the portable has FileVersion "0.4.1.0", not 0.4.0',
    ]);
  });

  it('a wrong or missing product name is refused', () => {
    expect(
      gate.versionFindings('the installer', { ...right, ProductName: 'trunks-graph' }),
    ).toEqual(['the installer names the product "trunks-graph", not "Trunks Graph"']);
    expect(gate.versionFindings('the installer', { ...owner, ...versions })).toEqual([
      'the installer names the product "undefined", not "Trunks Graph"',
    ]);
  });
});

/** What a run of backslashes before a double quote leaves: half of them, and whether the quote is a character. */
function quoteEffect(slashes: string): { added: string; literal: boolean } {
  const literal = slashes.length % 2 === 1;
  return { added: '\\'.repeat(slashes.length >> 1) + (literal ? '"' : ''), literal };
}

/**
 * The arguments Windows makes of a command line, by the rule of the C runtime that Electron's
 * `process.argv` is built from (Microsoft, "Parsing C command-line arguments"): white space outside
 * quotes ends an argument, and a run of backslashes before a double quote is halved, the quote
 * then opening or closing a quoted part if the run was even, and being kept as a character if it
 * was odd. A backslash not before a quote is kept as it is.
 */
function windowsArguments(line: string): string[] {
  const found: string[] = [];
  let current = '';
  let open = false;
  let quoted = false;
  for (const token of line.matchAll(/(\\*)(")|(\s+)|(\\+|[^\s"\\]+)/g)) {
    const [text, slashes, quote, space] = token;
    if (quote !== undefined) {
      const { added, literal } = quoteEffect(slashes ?? '');
      current += added;
      quoted = quoted !== !literal;
      open = true;
    } else if (space !== undefined && !quoted) {
      if (open) found.push(current);
      current = '';
      open = false;
    } else {
      current += text;
      open = true;
    }
  }
  if (open) found.push(current);
  return found;
}

const INSTALLED = 'C:\\Users\\someone\\AppData\\Local\\Programs\\trunks-graph\\Trunks Graph.exe';

/** The command the include file registers for each verb, with the install folder and `%V` filled in. */
function registeredCommands(folder: string, include = includeText): string[] {
  return gate
    .includeMacros(include)
    .macros.flatMap((macro) => macro.lines.map((each) => each.instruction))
    .filter((instruction) => instruction.includes('\\command |'))
    .map((instruction) => instruction.split(' | ').pop() ?? '')
    .map((command) => command.replace('$INSTDIR\\${APP_EXECUTABLE_FILENAME}', INSTALLED))
    .map((command) => command.replaceAll('%V', folder));
}

describe('the command the entry registers reaches the application with the folder it names', () => {
  const folders = [
    ['the root of a drive', 'D:\\'],
    ['a folder', 'C:\\work\\project'],
    ['a folder with a space', 'C:\\My Projects\\a b'],
    ['a share', '\\\\server\\share\\folder'],
    ['the root of a share', '\\\\server\\share\\'],
  ] as const;

  it('registers one command for each of the two verbs', () => {
    expect(registeredCommands('D:\\')).toHaveLength(2);
  });

  it.each(folders)('%s opens that folder', (_name, folder) => {
    for (const command of registeredCommands(folder)) {
      const given = windowsArguments(command);
      expect(given).toHaveLength(2);
      expect(given[0]).toBe(INSTALLED);
      expect(win32.resolve(given[1] ?? '')).toBe(win32.resolve(folder));
      if (process.platform === 'win32') {
        expect(startupRepositoryPath([INSTALLED, ...given.slice(1)], true)).toBe(
          win32.resolve(folder),
        );
      }
    }
  });

  it('the command as it was, with the folder alone in quotes, hands over a drive root with a quote', () => {
    const quotedAlone = includeText.replaceAll('"%V\\."', '"%V"');
    expect(quotedAlone).not.toBe(includeText);
    for (const command of registeredCommands('D:\\', quotedAlone)) {
      expect(windowsArguments(command)[1]).toBe('D:"');
    }
  });
});
