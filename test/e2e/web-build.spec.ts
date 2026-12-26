import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

/** What `scripts/web.js` refuses to build from, writing nothing (E08-M01-S03). */

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

const REFUSED = [
  ['no .json file', { 'notes.txt': 'x' }, /holds no \.json file/],
  ["a name that is not a snapshot's", { 'Alpha.json': '{}' }, /a snapshot's name is/],
  ['a file that is not JSON', { 'alpha.json': '{' }, /alpha\.json is not JSON/],
  ['a file that is not a snapshot', { 'alpha.json': '{}' }, /not a snapshot this reads/],
] as const;

for (const [what, files, message] of REFUSED) {
  test(`the build refuses ${what}`, () => {
    test.setTimeout(120_000);
    const root = mkdtempSync(join(tmpdir(), 'trunks-graph-web-refused-'));
    try {
      const snapshots = join(root, 'snapshots');
      mkdirSync(snapshots);
      for (const [name, text] of Object.entries(files)) writeFileSync(join(snapshots, name), text);
      const out = join(root, 'site');
      const run = spawnSync(
        process.execPath,
        ['scripts/web.js', '--snapshots', snapshots, '--out', out],
        { cwd: repositoryRoot, encoding: 'utf8' },
      );
      expect(run.status).toBe(1);
      expect(run.stderr).toMatch(message);
      expect(existsSync(out)).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}
