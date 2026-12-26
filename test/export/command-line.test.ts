import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { fixtureAt } from '../../src/adapters/fixtures.spec-support';

import { clone, exportOf, folder, packageFolder, run } from './support';

/** The command line: what is refused before git runs, the paths, and the file written. */

const linear = fixtureAt('linear');

/** Whether any git was started by a run of `args`, read from git's own trace. */
function refused(args: readonly string[]): { status: number | null; error: string; ran: boolean } {
  const trace = join(folder(), 'trace');
  const done = run(args, packageFolder, { GIT_TRACE: trace });
  return { status: done.status, error: done.error, ran: existsSync(trace) };
}

const OUT = ['--out', 'never-written.json'];

describe('a command line that cannot be run', () => {
  it.each([
    [['repository', ...OUT, '--unknown'], '--unknown'],
    [['repository', ...OUT, '--name'], '--name'],
    [['repository', '--out'], '--out'],
    [['repository', '--out='], '--out needs a value'],
    [['repository'], '--out'],
    [[...OUT], 'path to one clone'],
    [['one', 'two', ...OUT], 'path to one clone'],
    [['repository', ...OUT, '--max-commits', '0'], 'from 1 to 100000'],
    [['repository', ...OUT, '--max-commits', '100001'], 'from 1 to 100000'],
    [['repository', ...OUT, '--max-commits', '1e3'], 'from 1 to 100000'],
    [['repository', ...OUT, '--max-commits', '2.5'], 'from 1 to 100000'],
    [['repository', ...OUT, '--branches', 'main,'], 'an empty name'],
    [['repository', ...OUT, '--commit-url', 'ftp://host/{hash}'], '--commit-url'],
    [['repository', ...OUT, '--commit-url', 'https://host/'], '--commit-url'],
  ])('ends before git runs: %j', (args, sentence) => {
    const done = refused(args);
    expect(done.status).toBe(1);
    expect(done.error).toContain(sentence);
    expect(done.ran).toBe(false);
  });

  it('is told apart by a trace that a run which reads does write', () => {
    expect(refused([linear, '--out', join(folder(), 'a.json')]).ran).toBe(true);
  });

  it('shows git’s own message for a folder that is no repository', () => {
    const empty = folder();
    const done = run([empty, '--out', join(folder(), 'a.json')]);
    expect(done.status).toBe(1);
    expect(done.error).toContain('not a git repository');
  });
});

describe('a path', () => {
  it('is taken from the folder npm says the command was typed in', () => {
    const elsewhere = folder();
    const cloned = clone(linear, [], 'here');
    const parent = join(cloned, '..');
    const done = run(['here', '--out', 'a.json'], elsewhere, { INIT_CWD: parent });
    expect(done.error).toBe('');
    expect(existsSync(join(parent, 'a.json'))).toBe(true);
    expect(readdirSync(elsewhere)).toEqual([]);
  });

  it('is taken from the working directory without npm', () => {
    const parent = join(clone(linear, [], 'here'), '..');
    const done = run(['here', '--out', 'a.json'], parent);
    expect(done.error).toBe('');
    expect(existsSync(join(parent, 'a.json'))).toBe(true);
  });
});

describe('the file written', () => {
  it('is minified with a final newline, and says so on standard output', () => {
    const written = exportOf(linear);
    expect(written.text).toBe(`${JSON.stringify(written.json)}\n`);
    expect(written.said).toContain('snapshot.json: 5 commits, no older commit left out, ');
    expect(written.said).toContain(`${String(Buffer.byteLength(written.text))} bytes.`);
  });

  it('has two spaces under --pretty, and the same value', () => {
    const written = exportOf(linear, ['--pretty']);
    expect(written.text).toBe(`${JSON.stringify(written.json, null, 2)}\n`);
    expect(written.json).toEqual(exportOf(linear).json);
  });

  it('names its generator, the clone’s top folder and the commit address given', () => {
    const { version } = JSON.parse(readFileSync(join(packageFolder, 'package.json'), 'utf8')) as {
      version: string;
    };
    const cloned = clone(linear, [], 'a-top-folder');
    mkdirSync(join(cloned, 'inside'));
    const url = 'https://example.invalid/{hash}';
    const written = exportOf(join(cloned, 'inside'), ['--commit-url', url]);
    expect(written.json.generator).toBe(`trunks-graph ${version}`);
    expect(written.json.repository).toEqual({ name: basename(cloned), commitUrl: url });
    expect(exportOf(cloned, ['--name', 'Shown name']).json.repository).toEqual({
      name: 'Shown name',
    });
  });

  it('is left as it was by a run that fails, with nothing beside it', () => {
    const parent = folder();
    const out = join(parent, 'a.json');
    writeFileSync(out, 'as before');
    expect(run([folder(), '--out', out]).status).toBe(1);
    expect(run([linear, '--out', out, '--branches', 'none-such']).status).toBe(1);
    expect(readFileSync(out, 'utf8')).toBe('as before');
    expect(readdirSync(parent)).toEqual(['a.json']);
  });

  it('leaves nothing beside a file that cannot be put in place', () => {
    const parent = folder();
    mkdirSync(join(parent, 'a.json'));
    const done = run([linear, '--out', join(parent, 'a.json')]);
    expect(done.status).toBe(1);
    expect(done.error).not.toBe('');
    expect(statSync(join(parent, 'a.json')).isDirectory()).toBe(true);
    expect(readdirSync(parent)).toEqual(['a.json']);
  });
});
