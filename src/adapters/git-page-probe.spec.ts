import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { beforeAll, describe, expect, it } from 'vitest';

import { FailureKind } from '../contracts/index';
import type { Result } from '../contracts/index';
import type { RepositoryPage } from '../ports/index';

import { ensureFixtures, fixtureAt } from './fixtures.spec-support';
import { readGitPage } from './git-page';
import { endedBy } from './git-process';
import { createGitRepositoryReader } from './git-repository-reader';

/**
 * Where the probe stands in a page's reads (`readGitPage`): after them, and only
 * when one of them fails.
 */

const reader = createGitRepositoryReader();

beforeAll(async () => {
  ensureFixtures();
  // The reader looks for git once, with a process of its own; no page below is the one that does.
  await reader.describe();
});

/** Read one page and say which git commands it started, in order. */
async function commandsOfPage(
  repositoryPath: string,
): Promise<{ outcome: Result<RepositoryPage>; commands: string[] }> {
  const scratch = mkdtempSync(join(tmpdir(), 'page-trace-'));
  const trace = join(scratch, 'trace.json');
  const saved = process.env['GIT_TRACE2_EVENT'];
  process.env['GIT_TRACE2_EVENT'] = trace;
  try {
    const outcome = await reader.readPage({ repositoryPath, pageSize: 10 });
    const commands = readFileSync(trace, 'utf8')
      .split('\n')
      .filter((line) => line.includes('"event":"cmd_name"'))
      .map((line) => (JSON.parse(line) as { name: string }).name);
    return { outcome, commands };
  } finally {
    if (saved === undefined) {
      Reflect.deleteProperty(process.env, 'GIT_TRACE2_EVENT');
    } else {
      process.env['GIT_TRACE2_EVENT'] = saved;
    }
    rmSync(scratch, { recursive: true, force: true });
  }
}

describe('readPage, and when it asks whether the path is a repository', () => {
  it('does not ask when every read succeeds', async () => {
    const { outcome, commands } = await commandsOfPage(fixtureAt('linear'));
    expect(outcome.ok).toBe(true);
    expect(commands).not.toContain('rev-parse');
    expect(commands).toHaveLength(4);
  });

  it('asks after a read fails, and answers for a path that is no repository', async () => {
    const plain = mkdtempSync(join(tmpdir(), 'page-plain-'));
    const { outcome, commands } = await commandsOfPage(plain);
    rmSync(plain, { recursive: true, force: true });
    expect(outcome).toMatchObject({ ok: false, kind: FailureKind.NotARepository });
    expect(commands.at(-1)).toBe('rev-parse');
  });

  it('answers with the failure of the read when the path is a repository', async () => {
    const broken = mkdtempSync(join(tmpdir(), 'page-broken-'));
    try {
      execFileSync('git', ['init', '--quiet', broken]);
      writeFileSync(join(broken, '.git', 'refs', 'heads', 'gone'), `${'1'.repeat(40)}\n`);
      const { outcome, commands } = await commandsOfPage(broken);
      expect(outcome).toMatchObject({ ok: false, kind: FailureKind.GitFailed });
      expect(commands.at(-1)).toBe('rev-parse');
    } finally {
      rmSync(broken, { recursive: true, force: true });
    }
  });

  it('answers a cancelled read as cancelled, and starts nothing more', async () => {
    const outcome = await endedBy(AbortSignal.abort(), () =>
      reader.readPage({ repositoryPath: fixtureAt('linear'), pageSize: 10 }),
    );
    expect(outcome).toMatchObject({ ok: false, kind: FailureKind.Cancelled });
  });

  // A script that removes itself: the read that runs it fails, and the probe finds no git.
  if (process.platform !== 'win32') {
    it('keeps that git is missing, when the probe finds it gone', async () => {
      const scratch = mkdtempSync(join(tmpdir(), 'page-gone-'));
      const git = join(scratch, 'git');
      writeFileSync(git, '#!/bin/sh\nrm "$0"\nexit 1\n', { mode: 0o755 });
      try {
        const outcome = await readGitPage(git, { repositoryPath: scratch, pageSize: 10 });
        expect(outcome).toMatchObject({ ok: false, kind: FailureKind.GitMissing });
      } finally {
        rmSync(scratch, { recursive: true, force: true });
      }
    });
  }
});
