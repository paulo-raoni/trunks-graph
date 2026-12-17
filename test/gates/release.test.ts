import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { gateModule, root } from './report';

/**
 * What the release script decides (E07-M03-S01), held through its own functions and, for the
 * commands that read git, through the script run as a program in a repository built here. No
 * packager runs and nothing is published: the build of the two files and the publication are the
 * workflow's own run (`.github/workflows/ci.yml`).
 */

type Plan = Readonly<Record<'mode' | 'tag' | 'version' | 'ref', string>>;

type Event = Readonly<Record<'event' | 'ref' | 'sha' | 'inputTag', string>>;

interface Release {
  readonly versionOfTag: (tag: string) => string | undefined;
  readonly plan: (event: Event, newestTag: (sha: string) => string) => Plan;
  readonly withVersion: (text: string, version: string) => string;
  readonly releaseFiles: (version: string) => { installer: string; portable: string };
  readonly selectFiles: (
    names: readonly string[],
    version: string,
  ) => { files: [string, string][]; findings: string[] };
  readonly annotationOf: (raw: string) => string;
  readonly releaseArguments: (tag: string, version: string, notes: string) => string[];
  readonly optionsOf: (argv: readonly string[]) => Record<string, string>;
}

interface Packaging {
  readonly versionFindings: (
    label: string,
    information: Record<string, string>,
    release?: { readonly productName: string; readonly version: string },
  ) => string[];
}

const script = join(root, 'scripts', 'release.js');
const release = (await import(pathToFileURL(script).href)) as Release;

const packaging = await gateModule<Packaging>('packaging.js');

const NEWEST = 'v0.7.0';
const newestTag = (): string => NEWEST;
const tagPush = (tag: string): Event => ({
  event: 'push',
  ref: `refs/tags/${tag}`,
  sha: 'abc',
  inputTag: '',
});

describe('which refs are a version tag', () => {
  it('is v, then three numbers in decimal digits, and the version is the tag without its v', () => {
    expect(release.versionOfTag('v0.7.0')).toBe('0.7.0');
    expect(release.versionOfTag('v10.20.300')).toBe('10.20.300');
  });

  it.each(['v0.7', 'v0.7.0-rc.1', '0.7.0', 'refs/heads/v0.7.0', 'v0.7.0.1', 'v0.7.x', ' v0.7.0'])(
    'refuses %s',
    (tag) => {
      expect(release.versionOfTag(tag)).toBeUndefined();
    },
  );
});

describe('what a run does for each event', () => {
  it('publishes the tag of a tag push, and builds the tree at that tag', () => {
    expect(release.plan(tagPush('v0.7.0'), newestTag)).toEqual({
      mode: 'publish',
      tag: 'v0.7.0',
      version: '0.7.0',
      ref: 'v0.7.0',
    });
  });

  it('publishes the tag a dispatch is given, and builds the tree at that tag', () => {
    const dispatch = { event: 'workflow_dispatch', ref: 'refs/heads/main', sha: 'abc' };
    expect(release.plan({ ...dispatch, inputTag: 'v1.2.3' }, newestTag)).toEqual({
      mode: 'publish',
      tag: 'v1.2.3',
      version: '1.2.3',
      ref: 'v1.2.3',
    });
  });

  it('only rehearses for a branch push, a pull request and a dispatch without a tag, at the commit', () => {
    const rehearsal = { mode: 'dry-run', tag: NEWEST, version: '0.7.0', ref: 'abc' };
    const base = { sha: 'abc', inputTag: '' };
    for (const event of [
      { ...base, event: 'push', ref: 'refs/heads/dev' },
      { ...base, event: 'push', ref: 'refs/heads/v0.7.0' },
      { ...base, event: 'pull_request', ref: 'refs/pull/1/merge' },
      { ...base, event: 'workflow_dispatch', ref: 'refs/heads/dev' },
    ]) {
      expect(release.plan(event, newestTag)).toEqual(rehearsal);
    }
  });
});

describe('what a run refuses and what it asks of git', () => {
  it.each(['v0.7', 'v0.7.0-rc.1', '0.7.0', 'refs/heads/v0.7.0'])(
    'refuses the tag %s, pushed or given to a dispatch',
    (tag) => {
      expect(() => release.plan(tagPush(tag), newestTag)).toThrow('is not a version tag');
      expect(() =>
        release.plan(
          { event: 'workflow_dispatch', ref: 'refs/heads/main', sha: 'abc', inputTag: tag },
          newestTag,
        ),
      ).toThrow('is not a version tag');
    },
  );
});

describe('the version a build is given', () => {
  const sample =
    '{\r\n  "name": "x",\r\n  "version": "0.0.0",\r\n  "build": { "version": "9" }\r\n}\r\n';

  it('is the one the tag names, and nothing else of the file moves', () => {
    expect(release.withVersion(sample, '0.7.0')).toBe(sample.replace('"0.0.0"', '"0.7.0"'));
  });

  it("is set in this repository's own package.json, whose other fields stay as they are", () => {
    const text = readFileSync(join(root, 'package.json'), 'utf8');
    const after = JSON.parse(release.withVersion(text, '3.2.1')) as Record<string, unknown>;
    expect(after).toEqual({ ...(JSON.parse(text) as Record<string, unknown>), version: '3.2.1' });
  });

  it('is refused for a file with no version of its own', () => {
    expect(() => release.withVersion('{ "name": "x" }', '0.7.0')).toThrow('no version');
    expect(() => release.withVersion('{"version":"0.0.0"}', '0.7.0')).toThrow('line of its own');
  });
});

describe('the two files of a release', () => {
  const names = (version: string): string[] => [
    `Trunks Graph Setup ${version}.exe`,
    `Trunks Graph Setup ${version}.exe.blockmap`,
    `Trunks Graph ${version} Portable.exe`,
    'win-unpacked',
  ];

  it('are the installer and the portable executable, named for the version', () => {
    expect(release.releaseFiles('0.7.0')).toEqual({
      installer: 'Trunks Graph Setup 0.7.0.exe',
      portable: 'Trunks Graph 0.7.0 Portable.exe',
    });
    expect(release.selectFiles(names('0.7.0'), '0.7.0')).toEqual({
      files: [
        ['installer', 'Trunks Graph Setup 0.7.0.exe'],
        ['portable', 'Trunks Graph 0.7.0 Portable.exe'],
      ],
      findings: [],
    });
  });

  it('are refused when they carry another version in their names', () => {
    const chosen = release.selectFiles(names('0.0.0'), '0.7.0');
    expect(chosen.files.map(([kind]) => kind)).toEqual(['installer', 'portable']);
    expect(chosen.findings).toEqual([
      'the installer is named "Trunks Graph Setup 0.0.0.exe", not "Trunks Graph Setup 0.7.0.exe"',
      'the portable is named "Trunks Graph 0.0.0 Portable.exe", not "Trunks Graph 0.7.0 Portable.exe"',
    ]);
  });

  it('are refused when there is not exactly one of each', () => {
    const none = release.selectFiles(['Trunks Graph Setup 0.7.0.exe'], '0.7.0');
    expect(none.findings).toEqual(['expected one portable executable in the output, found 0']);
    const two = release.selectFiles([...names('0.7.0'), 'Trunks Graph Setup 0.7.1.exe'], '0.7.0');
    expect(two.findings).toEqual(['expected one installer executable in the output, found 2']);
  });
});

describe('what the release page is given', () => {
  it("is the tag's message, after the tag object's header", () => {
    const raw =
      'object abc\ntype commit\ntag v0.7.0\ntagger T <t> 1 +0000\n\nE05-M01 Menus\n\nBody\n';
    expect(release.annotationOf(raw)).toBe('E05-M01 Menus\n\nBody');
    expect(
      release.annotationOf('object abc\ntype commit\ntag v0.7.0\ntagger T <t> 1 +0000\n\n'),
    ).toBe('');
    expect(release.annotationOf('no header end')).toBe('');
  });

  it('is created with no draft, no pre-release flag and no generated notes, each file as one word', () => {
    expect(release.releaseArguments('v0.7.0', '0.7.0', 'assets/release-notes.md')).toEqual([
      'release',
      'create',
      'v0.7.0',
      '--verify-tag',
      '--title',
      'Trunks Graph 0.7.0',
      '--notes-file',
      'assets/release-notes.md',
      'assets/Trunks Graph Setup 0.7.0.exe#Trunks Graph Setup 0.7.0.exe',
      'assets/Trunks Graph 0.7.0 Portable.exe#Trunks Graph 0.7.0 Portable.exe',
    ]);
  });
});

describe('the version information of a built file', () => {
  const owner = { CompanyName: 'Trunks Graph', LegalCopyright: 'Copyright © 2026 Paulo Raoni' };
  const carried = { ProductName: 'Trunks Graph', ...owner };

  it('is read against the release it is given, and by default against the one in the gate', () => {
    const released = { productName: 'Trunks Graph', version: '0.7.0' };
    const at = (version: string) => ({
      ...carried,
      ProductVersion: version,
      FileVersion: `${version}.0`,
    });
    expect(packaging.versionFindings('the installer', at('0.7.0'), released)).toEqual([]);
    expect(packaging.versionFindings('the installer', at('0.0.0'), released)).toEqual([
      'the installer has ProductVersion "0.0.0", not 0.7.0',
      'the installer has FileVersion "0.0.0.0", not 0.7.0',
    ]);
    expect(packaging.versionFindings('the installer', at('0.0.0'))).toEqual([]);
    expect(packaging.versionFindings('the installer', at('0.7.0'))).toEqual([
      'the installer has ProductVersion "0.7.0", not 0.0.0',
      'the installer has FileVersion "0.7.0.0", not 0.0.0',
    ]);
  });
});

describe('the options of a command line', () => {
  it('are each a name and its value, and a name with none reads as empty', () => {
    expect(release.optionsOf(['--event', 'push', '--input-tag'])).toEqual({
      event: 'push',
      'input-tag': '',
    });
    expect(() => release.optionsOf(['stray'])).toThrow('unexpected argument');
  });
});

let repository = '';

/** Git in the built repository, with an identity and no signing of its own. */
function git(...args: readonly string[]): string {
  return execFileSync(
    'git',
    ['-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', '-C', repository, ...args],
    {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: 'Release',
        GIT_AUTHOR_EMAIL: 'release@fixture.invalid',
        GIT_COMMITTER_NAME: 'Release',
        GIT_COMMITTER_EMAIL: 'release@fixture.invalid',
      },
    },
  ).trim();
}

/** The script, run as a program in the built repository. */
function run(...args: readonly string[]): {
  status: number | null;
  stderr: string;
  stdout: string;
} {
  const result = spawnSync(process.execPath, [script, ...args], {
    cwd: repository,
    encoding: 'utf8',
  });
  return { status: result.status, stderr: result.stderr, stdout: result.stdout };
}

beforeAll(() => {
  repository = mkdtempSync(join(tmpdir(), 'gg-release-'));
  git('init', '--quiet', '--initial-branch=main');
  git('commit', '--quiet', '--allow-empty', '-m', 'chore: scaffold');
  git('tag', '-a', 'v0.1.0', '-m', 'E01-M01 First');
  git('tag', 'v0.2.0');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  git('switch', '--quiet', '--create', 'side');
  git('commit', '--quiet', '--allow-empty', '-m', 'feat: beside main');
  git('tag', '-a', 'v0.3.0', '-m', 'Beside main');
});

afterAll(() => {
  rmSync(repository, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});

describe('the commands that read git, run as the workflow runs them', () => {
  it('writes the annotation of an annotated tag, and refuses a lightweight one', () => {
    const out = join(repository, 'notes.md');
    expect(run('notes', '--tag', 'v0.1.0', '--out', out).status).toBe(0);
    expect(readFileSync(out, 'utf8')).toBe('E01-M01 First\n');
    const lightweight = run('notes', '--tag', 'v0.2.0', '--out', out);
    expect(lightweight.status).toBe(1);
    expect(lightweight.stderr).toContain('v0.2.0 is not an annotated tag');
  });

  it("accepts a tag whose commit is on origin's main, and refuses one that is not", () => {
    expect(run('on-main', '--tag', 'v0.1.0').status).toBe(0);
    const beside = run('on-main', '--tag', 'v0.3.0');
    expect(beside.status).toBe(1);
    expect(beside.stderr).toContain('v0.3.0 is not on main');
  });

  it('plans a rehearsal at the newest tag behind the commit, with an empty tag input', () => {
    const sha = git('rev-parse', 'HEAD');
    const planned = run(
      'plan',
      '--event',
      'push',
      '--ref',
      'refs/heads/side',
      '--sha',
      sha,
      '--input-tag',
    );
    expect(planned.status).toBe(0);
    expect(planned.stdout).toBe(`mode=dry-run\ntag=v0.3.0\nversion=0.3.0\nref=${sha}\n`);
  });

  it('refuses a tag that is not a version, with exit code 1', () => {
    const refused = run('plan', '--event', 'push', '--ref', 'refs/tags/v0.7', '--sha', 'abc');
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain('"v0.7" is not a version tag');
  });
});

describe("the command that sets a tree's version, run as the workflow runs it", () => {
  it('prepares a tree, and leaves its package.json otherwise as it was', () => {
    const tree = mkdtempSync(join(tmpdir(), 'gg-release-tree-'));
    try {
      const text = readFileSync(join(root, 'package.json'), 'utf8');
      writeFileSync(join(tree, 'package.json'), text);
      expect(run('prepare', '--tree', tree, '--version', '0.7.0').status).toBe(0);
      expect(readFileSync(join(tree, 'package.json'), 'utf8')).toBe(
        text.replace(/^ {2}"version": "[^"]*"/m, '  "version": "0.7.0"'),
      );
      expect(run('prepare', '--tree', tree, '--version', 'v0.7.0').status).toBe(1);
    } finally {
      rmSync(tree, { recursive: true, force: true });
    }
  });
});
