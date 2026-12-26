import { lstatSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import { folder } from './snapshot';

/**
 * What GitHub Pages asks of the uploaded files (E08-M01-S04): every file
 * readable by others, every folder readable and executable by others, and no
 * link. It needs no browser, and is declared only where the platform has such
 * modes.
 */

/** What is wrong with `path` and everything under it. */
function complaints(path: string): string[] {
  const entry = lstatSync(path);
  if (entry.isSymbolicLink()) return [`${path} is a link`];
  const needed = entry.isDirectory() ? 0o005 : 0o004;
  const own =
    (entry.mode & needed) === needed
      ? []
      : [`${path} has mode ${(entry.mode & 0o777).toString(8)}`];
  const under = entry.isDirectory()
    ? readdirSync(path).flatMap((name) => complaints(join(path, name)))
    : [];
  return [...own, ...under];
}

if (process.platform !== 'win32') {
  test('every file and folder of the built demo is open to readers, with no link', () => {
    expect(complaints(folder)).toEqual([]);
  });
}
