import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { fixtureAt } from '../../src/adapters/fixtures.spec-support';

import {
  clone,
  commitsLogged,
  commitsRead,
  EVERY_BRANCH,
  exportOf,
  folder,
  git,
  run,
} from './support';

/** What a snapshot holds, read back and compared with git on the same repository. */

describe('the commits of a snapshot', () => {
  it.each(['linear', 'branch-and-merge', 'two-roots', 'tags', 'detached-head'])(
    'are those git lists, newest first: %s',
    (name) => {
      const repository = fixtureAt(name);
      const written = exportOf(repository);
      expect(commitsRead(written)).toEqual(commitsLogged(repository, EVERY_BRANCH));
      expect(written.json.window.truncated).toBe(false);
    },
  );

  it('hold no stash and no commit only a stash reaches', () => {
    const repository = fixtureAt('stashes');
    const written = exportOf(repository);
    expect(git(repository, ['stash', 'list'])).not.toBe('');
    expect(commitsRead(written)).toEqual(commitsLogged(repository, EVERY_BRANCH));
  });

  it('say nothing of a working tree with changes', () => {
    const repository = fixtureAt('dirty-working-tree');
    const written = exportOf(repository);
    expect(git(repository, ['status', '--porcelain'])).not.toBe('');
    expect(commitsRead(written)).toEqual(commitsLogged(repository, EVERY_BRANCH));
  });

  it('are the newest ones of the window, and say that older ones were left out', () => {
    const repository = fixtureAt('remotes');
    const written = exportOf(repository, ['--max-commits', '60']);
    expect(commitsRead(written)).toEqual(commitsLogged(repository, EVERY_BRANCH).slice(0, 60));
    expect(written.json.window).toEqual({ count: 60, truncated: true });
    expect(written.said).toContain('60 commits, older commits left out');
  });

  it('are none in a repository with no commit yet', () => {
    const empty = folder();
    git(empty, ['init', '--quiet', '--initial-branch=main']);
    const written = exportOf(empty);
    expect(written.json.head).toEqual({ n: 'main', c: -1 });
    expect(commitsRead(written)).toEqual([]);
  });
});

describe('a selection of branches', () => {
  const repository = fixtureAt('remotes');

  it('takes a local and a remote-tracking branch by their short names', () => {
    const written = exportOf(repository, ['--branches', 'feature,origin/only-remote']);
    const revisions = ['refs/heads/feature', 'refs/remotes/origin/only-remote'];
    expect(commitsRead(written)).toEqual(commitsLogged(repository, revisions).slice(0, 1000));
  });

  it('takes a local branch before a remote-tracking one of the same name', () => {
    const cloned = clone(fixtureAt('branch-and-merge'));
    git(cloned, ['branch', 'origin/main', 'HEAD~1']);
    const written = exportOf(cloned, ['--branches', 'origin/main']);
    expect(commitsRead(written)).toEqual(commitsLogged(cloned, ['refs/heads/origin/main']));
  });

  it.each(['none-such', 'light', 'refs/heads/feature'])(
    'is refused for a name that is no branch: %s',
    (name) => {
      const done = run([
        repository,
        '--out',
        join(folder(), 'a.json'),
        '--branches',
        `main,${name}`,
      ]);
      expect(done.status).toBe(1);
      expect(done.error).toContain(`no branch named "${name}"`);
    },
  );
});

describe('an author’s name that is an e-mail address', () => {
  it('is written as the part before the @', () => {
    const repository = folder();
    git(repository, ['init', '--quiet', '--initial-branch=main']);
    git(repository, ['commit', '--quiet', '--allow-empty', '-m', 'one'], {
      GIT_AUTHOR_NAME: 'someone@example.invalid',
      GIT_AUTHOR_EMAIL: 'someone@example.invalid',
    });
    git(repository, ['commit', '--quiet', '--allow-empty', '-m', 'two']);
    const written = exportOf(repository);
    expect(written.json.authors).toEqual(['Fixture Author', 'someone']);
    expect(written.text).not.toContain('example.invalid');
  });
});
