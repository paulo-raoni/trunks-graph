/**
 * Which diff tool git would run for `git difftool --gui` (E04-M02-S11), read from
 * what `git config -z --get-regexp '^(diff|merge)\.(gui)?tool$'` printed.
 *
 * **What git prints.** One entry for each value of each of the four keys, in the
 * order the configuration files and the command line gave them, each ended by a NUL:
 * the key in lower case, a line feed and the value. A key written with no value
 * (`[diff]` then `guitool` alone) is printed as the key and the NUL, with no line
 * feed. Measured with git 2.56.0.windows.4 on 2026-12-04 (the slice document has the
 * method): `diff.guitool\ndg\0`, `diff.tool\ndt\0`, and `diff.guitool\0` for a key with
 * no value.
 *
 * **Which value of a key counts.** The last one printed, since every scope's value is
 * printed in order and git uses the last. A key whose last value is empty, or that
 * has none, counts as unset: with `diff.guitool` set in one file and emptied in a
 * later one, `git difftool --gui` ran `diff.tool`.
 *
 * **Which key wins.** Under `--gui`, git ran the first of `diff.guitool`,
 * `merge.guitool`, `diff.tool` and `merge.tool` that is set. Measured on 2026-12-04
 * by running `git difftool --gui --dir-diff` once under each of the 15 non-empty
 * combinations of the four keys, each naming a tool of its own: the order held in
 * all 15. The application passes the tool it found as `--tool=`, so git never
 * guesses one when none is configured.
 */

/** The four keys, in the order `git difftool --gui` reads them. */
const KEYS: readonly string[] = ['diff.guitool', 'merge.guitool', 'diff.tool', 'merge.tool'];

/**
 * The tool git's `--gui` would run, from the output of the command above, or `null`
 * when none of the four keys is set to a value.
 */
export function diffToolOf(output: string): string | null {
  const last = new Map<string, string>();
  for (const entry of output.split('\0')) {
    const lines = entry.split('\n');
    // `split` always answers a first element; a key with no value has no other.
    last.set(lines[0] as string, lines.slice(1).join('\n'));
  }
  for (const key of KEYS) {
    const value = last.get(key);
    if (value !== undefined && value !== '') {
      return value;
    }
  }
  return null;
}
