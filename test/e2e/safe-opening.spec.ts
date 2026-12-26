import { mkdirSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import type { GitGraphicalBridge } from '../../src/contracts/index';

import { fixture, ownFixture, removeOwnFixtures } from './support/fixtures';
import {
  answer,
  boxesAsked,
  changeTime,
  choose,
  DO_NOT_OPEN,
  expectShown,
  filteredRepository,
  git,
  launched,
  nextBox,
  scratchOf,
  spellingAtEachWindow,
  TRUST,
} from './support/safe-opening';
import type { Scratch } from './support/safe-opening';

/**
 * A repository whose own settings name a program is opened only when the person
 * says so (E02-M04-S01). The settings that are asked about, and every read being
 * checked, are held by the suites of `src/adapters/` and `src/core/trust/`; here,
 * the question, the answer kept, and what the window shows.
 *
 * No case leaves a box on a screen: the application each case launches records
 * what would have been a box (`./support/safe-opening.ts`).
 */

test.describe.configure({ timeout: 180_000 });

const EMPTY = '.empty-state__message';
const HEADLINE = '.failure__headline';

let made: Scratch;

test.beforeEach(() => {
  made = scratchOf();
});

test.afterEach(async () => {
  await made.remove();
  removeOwnFixtures();
});

test('Don’t open is the default, runs nothing and keeps the repository that was open', async () => {
  const before = fixture('tags', 'tags', 3);
  const hostile = filteredRepository('asked-about', made.command);
  await launched(made, before, async (application, page) => {
    await expectShown(page, before, 'commit 3');
    await choose(application, page, hostile);
    const box = await nextBox(application);
    expect(box.owned).toBe(true);
    expect(box.message).toBe('This repository can run programs on your computer');
    expect(box.detail.split('\n\n')).toEqual([
      hostile,
      'Its own settings name programs that git would run, or files outside the folder that git ' +
        'would use, while Trunks Graph reads it:',
      `filter.x.clean = ${made.command}`,
      'Trust it only if you know where this folder came from.',
    ]);
    expect(box.buttons).toEqual(["Don't open", 'Trust and open']);
    expect([box.defaultId, box.cancelId]).toEqual([DO_NOT_OPEN, DO_NOT_OPEN]);
    await answer(application, DO_NOT_OPEN);
    await expectShown(page, before, 'commit 3');
    await expect(page.locator('.bar__open')).toBeEnabled();
    expect(made.ran()).toBe(false);
    await page.locator('.bar__refresh').click();
    await expectShown(page, before, 'commit 3');
  });
});

test('a repository named on the command line is asked about, and Don’t open leaves the window empty', async () => {
  const hostile = filteredRepository('named', made.command);
  await launched(made, hostile, async (application, page) => {
    await nextBox(application);
    expect(made.ran()).toBe(false);
    await answer(application, DO_NOT_OPEN);
    await expect(page.locator(EMPTY)).toBeVisible();
    await expect(page.locator('.opening')).toBeHidden();
    await expect(page.locator('.failure')).toBeHidden();
    expect(made.ran()).toBe(false);
  });
});

test('Trust and open opens, and is not asked again, after a restart neither', async () => {
  const hostile = filteredRepository('trusted', made.command);
  await launched(made, null, async (application, page) => {
    await choose(application, page, hostile);
    await nextBox(application);
    await answer(application, TRUST);
    await expectShown(page, hostile, 'commit 3');
    await choose(application, page, hostile);
    await expectShown(page, hostile, 'commit 3');
    await page.locator('.bar__refresh').click();
    await expectShown(page, hostile, 'commit 3');
    expect(await boxesAsked(application)).toBe(1);
  });
  await launched(made, hostile, async (application, page) => {
    await expectShown(page, hostile, 'commit 3');
    expect(await boxesAsked(application)).toBe(0);
  });
});

test('settings changed while open refuse every read, and opening asks with the new ones', async () => {
  const hostile = filteredRepository('changed', made.command);
  await launched(made, hostile, async (application, page) => {
    await nextBox(application);
    await answer(application, TRUST);
    await expectShown(page, hostile, 'commit 3');
    git(hostile, 'config', 'filter.x.clean', `${made.command} -`);
    changeTime(hostile);
    made.clear();
    await page.locator('.bar__refresh').click();
    await expect(page.locator(HEADLINE)).toHaveText(
      'The repository’s settings changed. Open it again.',
    );
    const refused = await page.evaluate(async () => {
      const bridge = (globalThis as unknown as { gitGraphical: GitGraphicalBridge }).gitGraphical;
      const reply = await bridge.loadMoreCommits({ count: 10 });
      return reply.ok ? 'read' : reply.message;
    });
    expect(refused).toBe(
      `The repository’s settings changed. Open it again.\nfilter.x.clean = ${made.command} -`,
    );
    expect(made.ran()).toBe(false);
    await choose(application, page, hostile);
    expect((await nextBox(application)).detail).toContain(`filter.x.clean = ${made.command} -\n`);
    await answer(application, DO_NOT_OPEN);
    expect(made.ran()).toBe(false);
  });
});

test('a long value and a long list are cut, and the box says so', async () => {
  const many = ownFixture('many', 'linear', 3);
  git(many, 'config', 'diff.tool', 'x'.repeat(400));
  for (let tool = 1; tool <= 10; tool += 1) {
    git(many, 'config', `difftool.t${String(tool)}.cmd`, 'true');
  }
  await launched(made, many, async (application, page) => {
    const { detail } = await nextBox(application);
    expect(detail).toContain(`diff.tool = ${'x'.repeat(108)}… (cut: 292 more characters)\n`);
    expect(detail).toContain('… and 3 more settings, not shown.\n\n');
    expect(detail).not.toContain('difftool.t8.cmd');
    await answer(application, DO_NOT_OPEN);
    await expect(page.locator(EMPTY)).toBeVisible();
  });
});

test('an open cancelled while the box is up opens nothing, whatever is then pressed', async () => {
  const before = fixture('tags', 'tags', 3);
  const hostile = filteredRepository('cancelled', made.command);
  await launched(made, before, async (application, page) => {
    await expectShown(page, before, 'commit 3');
    await choose(application, page, hostile);
    await nextBox(application);
    await expect(page.locator('.opening')).toBeVisible();
    await page.keyboard.press('Escape');
    await answer(application, TRUST);
    await expectShown(page, before, 'commit 3');
    await page.locator('.bar__refresh').click();
    await expectShown(page, before, 'commit 3');
    expect(made.ran()).toBe(false);
  });
  expect(readdirSync(made.profile)).not.toContain('trusted-repositories');
});

test('an open followed by another while the box is up opens nothing', async () => {
  const hostile = filteredRepository('superseded', made.command);
  const plain = fixture('tags', 'tags', 3);
  await launched(made, hostile, async (application, page) => {
    await nextBox(application);
    // The window's own button waits for the open under way, so the second open is
    // asked for over the bridge.
    const second = await page.evaluate(async (path) => {
      const bridge = (globalThis as unknown as { gitGraphical: GitGraphicalBridge }).gitGraphical;
      return (await bridge.openRepository({ path })).ok;
    }, plain);
    expect(second).toBe(true);
    await answer(application, TRUST);
    const more = await page.evaluate(async () => {
      const bridge = (globalThis as unknown as { gitGraphical: GitGraphicalBridge }).gitGraphical;
      const reply = await bridge.loadMoreCommits({ count: 10 });
      return reply.ok ? reply.value.commits.count : reply.message;
    });
    expect(more).toBe(3);
    expect(made.ran()).toBe(false);
  });
  expect(readdirSync(made.profile)).not.toContain('trusted-repositories');
});

test('a record that cannot be read is no answer, and one that cannot be written does not stop the open', async () => {
  const hostile = filteredRepository('records', made.command);
  const folder = join(made.profile, 'trusted-repositories');
  await launched(made, hostile, async (application, page) => {
    await nextBox(application);
    await answer(application, TRUST);
    await expectShown(page, hostile, 'commit 3');
  });
  const [record] = readdirSync(folder);
  writeFileSync(join(folder, record ?? ''), 'not a record');
  await launched(made, hostile, async (application, page) => {
    await nextBox(application);
    // A folder where the record is written from makes the write fail.
    const process = await application.evaluate(() => globalThis.process.pid);
    mkdirSync(join(folder, `${record ?? ''}.${String(process)}`));
    await answer(application, TRUST);
    await expectShown(page, hostile, 'commit 3');
  });
});

test('an ordinary repository, a clone, a submodule, a linked worktree and git lfs are not asked about', async () => {
  const origin = ownFixture('origin', 'linear', 3);
  const clone = join(made.folder, 'clone');
  git(made.folder, 'clone', '--quiet', origin, clone);
  const holder = ownFixture('holder', 'linear', 3);
  git(holder, '-c', 'protocol.file.allow=always', 'submodule', 'add', '--quiet', origin, 'module');
  const linked = join(made.folder, 'linked');
  git(origin, 'worktree', 'add', '--quiet', linked);
  const large = ownFixture('large-files', 'linear', 3);
  for (const [key, value] of [
    ['clean', 'git-lfs clean -- %f'],
    ['smudge', 'git-lfs smudge -- %f'],
    ['process', 'git-lfs filter-process'],
  ]) {
    git(large, 'config', `filter.lfs.${String(key)}`, String(value));
  }
  const others = [join(holder, 'module'), linked, large, ...otherOrdinaryRepositories(origin)];
  for (const repository of [clone, join(holder, 'module')]) {
    mkdirSync(join(repository, 'sub'));
    others.push(join(repository, 'sub'));
  }
  await launched(made, clone, async (application, page) => {
    await expectShown(page, clone, 'commit 3');
    for (const repository of others) {
      await choose(application, page, repository);
      await expectShown(page, repository, 'commit 3');
    }
    expect(await boxesAsked(application)).toBe(0);
  });
});

/**
 * Repositories with ordinary includes, a `.git` kept apart, and, where links can be
 * made, a `.git` and a `config` that are links.
 */
function otherOrdinaryRepositories(origin: string): string[] {
  const including = ownFixture('including', 'linear', 3);
  const absolute = join(made.folder, 'ordinary.gitconfig');
  for (const file of [absolute, join(including, '.git', 'more')]) {
    git(made.folder, 'config', '--file', file, 'user.name', 'b');
  }
  git(including, 'config', 'include.path', 'more');
  git(including, 'config', '--add', 'include.path', absolute.replaceAll('\\', '/'));
  git(including, 'config', 'includeIf.gitdir:**.path', 'more');
  git(including, 'config', 'includeIf.onbranch:main.path', 'more');
  const separate = ownFixture('separate', 'linear', 3);
  git(separate, 'init', '--quiet', `--separate-git-dir=${join(made.folder, 'the-store')}`);
  if (process.platform === 'win32') {
    return [including, separate];
  }
  const moved = ownFixture('git-elsewhere', 'linear', 3);
  renameSync(join(moved, '.git'), join(made.folder, 'elsewhere.git'));
  symlinkSync(join(made.folder, 'elsewhere.git'), join(moved, '.git'));
  const borrower = ownFixture('config-borrower', 'linear', 3);
  rmSync(join(borrower, '.git', 'config'));
  symlinkSync(join(origin, '.git', 'config'), join(borrower, '.git', 'config'));
  return [including, separate, moved, borrower];
}

test('no spell-checker language is set when the first window is made', async () => {
  await launched(made, null, async (application) => {
    expect(await spellingAtEachWindow(application)).toEqual([[]]);
  });
});
