import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

import { removeProfile } from './support/profile';

/**
 * A case that fails leaves no user-data directory behind (E07-M01's review, C-23: a failed
 * end-to-end case left an empty profile folder in the system's temporary directory).
 *
 * The failing cases are planted in `support/planted-failure.ts` and run here in a Playwright
 * run of their own, with the system's temporary directory pointed at a fresh directory of this
 * case's, so that nothing another run on the machine makes there is counted: two cases that
 * run out of their time, one under `withOwnProfile` and one after `launchBudgeted`, and one
 * that throws. That run must fail all three; then every directory they printed must be gone,
 * and the temporary directory must hold no `git-graphical-standalone-profile-` or
 * `-budgets-` directory. What removes the first two is the exit handler of
 * `support/profile.ts`, because a case that runs out never reaches its own `finally`.
 */

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const cli = join(repositoryRoot, 'node_modules', '@playwright', 'test', 'cli.js');

/** The planted run's configuration: the one file, one worker, no retries. */
function configuration(output: string): string {
  const options = {
    testDir: join(repositoryRoot, 'test', 'e2e', 'support'),
    testMatch: 'planted-failure.ts',
    outputDir: output,
    workers: 1,
    retries: 0,
    timeout: 120_000,
    reporter: 'list',
  };
  return `export default ${JSON.stringify(options)};\n`;
}

/** Run the planted cases with `temporary` as the system's temporary directory. */
function runPlanted(temporary: string): Promise<{ status: number | null; output: string }> {
  const config = join(temporary, 'planted.config.mjs');
  writeFileSync(config, configuration(join(temporary, 'results')));
  const child = spawn(process.execPath, [cli, 'test', '--config', config], {
    cwd: repositoryRoot,
    env: { ...process.env, TEMP: temporary, TMP: temporary },
    windowsHide: true,
  });
  let output = '';
  child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()));
  child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()));
  return new Promise((done) => {
    child.on('close', (status) => {
      done({ status, output });
    });
  });
}

test('a case that fails, by its time or by a throw, leaves no user-data directory behind', async () => {
  test.setTimeout(600_000);
  const temporary = mkdtempSync(join(tmpdir(), 'git-graphical-standalone-cleanup-'));
  try {
    const { status, output } = await runPlanted(temporary);
    // Indented, so that the planted run's own failures do not read as this run's.
    process.stdout.write(`  the planted run said:\n${output.replace(/^/gm, '    | ')}\n`);
    expect(status, output).toBe(1);
    expect(output).toContain('3 failed');
    const said = [...output.matchAll(/^planted profile: (.+)$/gm)].map((line) =>
      (line[1] ?? '').trim(),
    );
    expect(said, output).toHaveLength(3);
    for (const directory of said) {
      expect(directory.startsWith(temporary), directory).toBe(true);
      expect(existsSync(directory), directory).toBe(false);
    }
    const left = readdirSync(temporary).filter((name) =>
      /^git-graphical-standalone-(profile|budgets)-/.test(name),
    );
    expect(left).toEqual([]);
  } finally {
    await removeProfile(temporary);
  }
});
