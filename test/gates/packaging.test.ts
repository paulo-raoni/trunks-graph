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

interface Packaging {
  readonly RELEASE: { readonly productName: string; readonly version: string };
  readonly OWNER: { readonly companyName: string; readonly legalCopyright: string };
  readonly EXPECTED_REGISTRY: readonly string[];
  readonly registryInstructions: (text: string) => string[];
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

const FOLDER_VERB = 'Software\\Classes\\Directory\\shell\\TrunksGraph';

describe('the include file writes and removes exactly the context-menu keys', () => {
  it('the committed file and configuration have no finding', () => {
    expect(gate.includeFindings(includeText, configuration)).toEqual([]);
  });

  it('the committed file holds every expected instruction once, in its macro', () => {
    expect(gate.registryInstructions(includeText).sort()).toEqual(
      [...gate.EXPECTED_REGISTRY].sort(),
    );
  });

  it('a key written beyond the two verbs is refused', () => {
    const extra = `${includeText}\n!macro customInstall\n  WriteRegStr HKCU "Software\\Classes\\Drive\\shell\\TrunksGraph" "" "x"\n!macroend\n`;
    expect(gate.includeFindings(extra, configuration)).toEqual([
      'resources/installer.nsh holds `customInstall: WriteRegStr | HKCU | Software\\Classes\\Drive\\shell\\TrunksGraph |  | x`, which is not an instruction the gate expects',
    ]);
  });

  it('a verb the uninstaller does not remove is refused', () => {
    const kept = includeText.replace(`  DeleteRegKey HKCU "${FOLDER_VERB}"\n`, '');
    expect(gate.includeFindings(kept, configuration)).toEqual([
      `resources/installer.nsh does not hold \`customUnInstall: DeleteRegKey | HKCU | ${FOLDER_VERB}\``,
    ]);
  });

  it('a key written for every user rather than the current one is refused both ways', () => {
    const machine = includeText.replace(
      `WriteRegStr HKCU "${FOLDER_VERB}" "" `,
      `WriteRegStr HKLM "${FOLDER_VERB}" "" `,
    );
    expect(gate.includeFindings(machine, configuration)).toEqual([
      `resources/installer.nsh does not hold \`customInstall: WriteRegStr | HKCU | ${FOLDER_VERB} |  | Open in Trunks Graph\``,
      `resources/installer.nsh holds \`customInstall: WriteRegStr | HKLM | ${FOLDER_VERB} |  | Open in Trunks Graph\`, which is not an instruction the gate expects`,
    ]);
  });

  it('a removal made at install rather than at uninstall is refused', () => {
    const moved = `${includeText}\n!macro customInstall\n  DeleteRegKey HKCU "${FOLDER_VERB}"\n!macroend\n`;
    expect(gate.includeFindings(moved, configuration)).toEqual([
      `resources/installer.nsh holds \`customInstall: DeleteRegKey | HKCU | ${FOLDER_VERB}\`, which is not an instruction the gate expects`,
    ]);
  });

  it('a commented-out instruction is not read as one', () => {
    expect(
      gate.registryInstructions('; WriteRegStr HKCU "a" "" "b"\n# DeleteRegKey HKCU "a"\n'),
    ).toEqual([]);
  });

  it('a configuration that does not include the file is refused', () => {
    expect(gate.includeFindings(includeText, { ...configuration, nsis: {} })).toEqual([
      'package.json build.nsis.include is not resources/installer.nsh, so the installer would not include it',
    ]);
  });
});

describe("the include file removes the installer's copy of itself, and only at an uninstall", () => {
  it('an uninstaller that leaves the installer copy of itself is refused', () => {
    const kept = includeText.replace('    RMDir /r "$LOCALAPPDATA\\trunks-graph-updater"\n', '');
    expect(kept).not.toBe(includeText);
    expect(gate.includeFindings(kept, configuration)).toEqual([
      'resources/installer.nsh does not hold `customUnInstall: RMDir | /r | $LOCALAPPDATA\\trunks-graph-updater`',
    ]);
  });

  it('a removal that an upgrade would also make is refused', () => {
    const always = includeText.replace('  ${ifNot} ${isUpdated}\n', '').replace('  ${endIf}\n', '');
    expect(always).not.toBe(includeText);
    expect(gate.includeFindings(always, configuration)).toEqual([
      'resources/installer.nsh does not hold `customUnInstall: ${ifNot} | ${isUpdated}`',
      'resources/installer.nsh does not hold `customUnInstall: ${endIf}`',
    ]);
  });

  it('the guard inverted to ${if} is refused both ways', () => {
    const inverted = includeText.replace('${ifNot} ${isUpdated}', '${if} ${isUpdated}');
    expect(inverted).not.toBe(includeText);
    expect(gate.includeFindings(inverted, configuration)).toEqual([
      'resources/installer.nsh does not hold `customUnInstall: ${ifNot} | ${isUpdated}`',
      'resources/installer.nsh holds `customUnInstall: ${if} | ${isUpdated}`, which is not an instruction the gate expects',
    ]);
  });

  it('the guard inverted by an ${else} before the removal is refused', () => {
    const inverted = includeText.replace(
      '  ${ifNot} ${isUpdated}\n',
      '  ${ifNot} ${isUpdated}\n  ${else}\n',
    );
    expect(inverted).not.toBe(includeText);
    expect(gate.includeFindings(inverted, configuration)).toEqual([
      'resources/installer.nsh holds `customUnInstall: ${else}`, which is not an instruction the gate expects',
    ]);
  });

  it.each([
    ['a LogicLib statement', '${Unless} ${isUpdated}'],
    ['a compiler conditional', '!ifdef BUILD_UNINSTALLER'],
    ['a native test', 'IfFileExists "$INSTDIR" +2'],
    ['a string comparison', 'StrCmp $0 "" +2'],
    ['a number comparison', 'IntCmp $0 0 +2'],
    ['a jump', 'Goto +2'],
  ])('%s is read as a conditional line', (_name, line) => {
    expect(gate.registryInstructions(`!macro customUnInstall\n  ${line}\n!macroend\n`)).toHaveLength(
      1,
    );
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
  const right = {
    ProductName: 'Trunks Graph',
    ...owner,
    ProductVersion: '0.4.0',
    FileVersion: '0.4.0.0',
  };

  it('the release is 0.4.0 of Trunks Graph', () => {
    expect(gate.RELEASE).toEqual({ productName: 'Trunks Graph', version: '0.4.0' });
  });

  it('the company is Trunks Graph and the copyright the one LICENSE states', () => {
    expect(gate.OWNER).toEqual({
      companyName: 'Trunks Graph',
      legalCopyright: 'Copyright © 2026 Paulo Raoni',
    });
    const license = readFileSync(join(root, 'LICENSE'), 'utf8');
    expect(license).toContain('Copyright (c) 2026 Paulo Raoni');
  });

  it("Electron's own company and copyright are refused", () => {
    expect(
      gate.versionFindings('the portable', {
        ...right,
        CompanyName: 'GitHub, Inc.',
        LegalCopyright: 'Copyright (C) 2015 GitHub, Inc. All rights reserved.',
      }),
    ).toEqual([
      'the portable names the company "GitHub, Inc.", not "Trunks Graph"',
      'the portable has the copyright "Copyright (C) 2015 GitHub, Inc. All rights reserved.", not "Copyright © 2026 Paulo Raoni"',
    ]);
  });

  it('a missing company or copyright is refused', () => {
    expect(
      gate.versionFindings('the installer', {
        ProductName: 'Trunks Graph',
        ProductVersion: '0.4.0',
        FileVersion: '0.4.0.0',
      }),
    ).toEqual([
      'the installer names the company "undefined", not "Trunks Graph"',
      'the installer has the copyright "undefined", not "Copyright © 2026 Paulo Raoni"',
    ]);
  });

  it('the right name and version, in three numbers or four, have no finding', () => {
    expect(gate.versionFindings('the installer', right)).toEqual([]);
    expect(gate.versionFindings('the installer', { ...right, FileVersion: '0.4.0' })).toEqual([]);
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
    expect(
      gate.versionFindings('the installer', {
        ...owner,
        ProductVersion: '0.4.0',
        FileVersion: '0.4.0.0',
      }),
    ).toEqual(['the installer names the product "undefined", not "Trunks Graph"']);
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
    .registryInstructions(include)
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
