import { existsSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

import { fixtureAt } from '../../src/adapters/fixtures.spec-support';

import { clone, exportOf, folder, git, run } from './support';

/** Clones as they are found: stored another way, naming a program, partial, shallow, bare. */

/** Store every reference of `repository` in a file of its own, and none packed. */
function looseReferences(repository: string): void {
  const listed = git(repository, [
    'for-each-ref',
    '--format=%(objectname) %(refname) %(symref)',
  ]).split('\n');
  rmSync(join(repository, '.git', 'packed-refs'), { force: true });
  for (const line of listed) {
    const [name = '', reference = '', symbolic = ''] = line.split(' ');
    if (reference !== '' && symbolic === '') {
      const file = join(repository, '.git', reference);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, `${name}\n`);
    }
  }
}

describe('two clones of one repository', () => {
  it('give the same bytes, in two runs, however the clone stores them', () => {
    const source = fixtureAt('remotes');
    const packed = clone(source);
    const loose = clone(source);
    git(packed, ['commit-graph', 'write', '--reachable']);
    git(packed, ['pack-refs', '--all']);
    looseReferences(loose);
    const graph = join('.git', 'objects', 'info', 'commit-graph');
    expect([existsSync(join(packed, graph)), existsSync(join(loose, graph))]).toEqual([
      true,
      false,
    ]);
    expect(existsSync(join(loose, '.git', 'packed-refs'))).toBe(false);
    const first = exportOf(packed, ['--name', 'same']).text;
    expect(exportOf(packed, ['--name', 'same']).text).toBe(first);
    expect(exportOf(loose, ['--name', 'same']).text).toBe(first);
  });
});

describe('a clone whose own settings name a program', () => {
  it('is refused with the settings, and the program does not run', () => {
    const cloned = clone(fixtureAt('linear'));
    const marker = join(folder(), 'ran');
    const command = `echo ran >"${marker.replaceAll('\\', '/')}"; cat`;
    git(cloned, ['config', 'filter.marking.clean', command]);
    writeFileSync(join(cloned, '.git', 'info', 'attributes'), '* filter=marking\n');
    // A file whose time has changed is one git reads again, through its filter.
    utimesSync(join(cloned, 'file.txt'), new Date(0), new Date(0));
    const done = run([cloned, '--out', join(folder(), 'a.json')]);
    expect(existsSync(marker)).toBe(false);
    expect(done.status).toBe(1);
    expect(done.error).toContain('filter.marking.clean = ');
    expect(done.error).toContain('A fresh clone of it can be exported');
    expect(exportOf(clone(cloned)).json.window.count).toBe(5);
  });
});

/** The objects `repository` names and does not hold. */
function missing(repository: string): string[] {
  return git(repository, ['rev-list', '--objects', '--all', '--missing=print'])
    .split('\n')
    .filter((line) => line.startsWith('?'))
    .sort();
}

describe('a partial clone that lacks what the page needs', () => {
  it('ends with git’s message, and fetches nothing', () => {
    const source = clone(fixtureAt('linear'));
    git(source, ['config', 'uploadpack.allowFilter', 'true']);
    const partial = clone(pathToFileURL(source).href, [
      '--no-local',
      '--filter=tree:0',
      '--no-checkout',
    ]);
    const before = missing(partial);
    expect(before.length).toBeGreaterThan(0);
    const out = join(folder(), 'a.json');
    writeFileSync(out, 'as before');
    const done = run([partial, '--out', out]);
    expect(missing(partial)).toEqual(before);
    expect(done.status).toBe(1);
    // git's own message, which one version opens with `fatal:` and another with `error:`.
    expect(done.error).toMatch(/^(?:fatal|error): /m);
    expect(readFileSync(out, 'utf8')).toBe('as before');
  });
});

describe('a shallow and a bare clone', () => {
  it('exports a shallow clone as deep as it was fetched, not marked truncated', () => {
    const source = pathToFileURL(fixtureAt('linear')).href;
    const shallow = clone(source, ['--depth', '2']);
    expect(exportOf(shallow).json.window).toEqual({ count: 2, truncated: false });
  });

  it('refuses a bare clone with git’s message', () => {
    const bare = clone(fixtureAt('linear'), ['--bare']);
    const done = run([bare, '--out', join(folder(), 'a.json')]);
    expect(done.status).toBe(1);
    expect(done.error).toContain('safe.bareRepository');
  });
});
