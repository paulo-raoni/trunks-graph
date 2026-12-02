import { execFileSync } from 'node:child_process';

import { defaultRange } from './commits.js';

/**
 * Which commit a pushed ref is compared with, for `budgets-paired.js` (`AGENTS.md`
 * §11, *Paired readings*).
 *
 * A lane branch (`<type>/<lane scope>[-<slug>]`, §5, or its `--probe-<n>` branch)
 * is compared with the first commit on its first-parent history whose
 * Conventional Commits scope is not its lane scope: every commit of a lane
 * carries the lane's scope (§9), and the commit it was cut from or rebased onto
 * is a `dev` commit made by the orchestrator. `dev`, `main`, a `review/` branch
 * and a pull request are compared with the previous promotion's tag, chosen by
 * `defaultRange` of `commits.js`, which is the comparison §11 asks of the
 * reviewer.
 *
 * `origin/dev` is not the Base: `dev` is pushed only when the owner asks (§2), so
 * it lags the commit a lane was cut from.
 */

/** The Conventional Commits types of `AGENTS.md` §5, which a lane branch starts with. */
const TYPES = 'feat|fix|refactor|perf|test|docs|build|ci|chore';

/** A lane branch, or the `--probe-<n>` branch of one: the lane scope is group 2. */
export const LANE_BRANCH = new RegExp(
  `^(${TYPES})/(e\\d{2}-m\\d{2}-(?:s\\d{2}|fix-\\d{2}))(?:-[a-z0-9-]+?)?(?:--probe-\\d+)?$`,
);

/** The lane scope a branch name or a `refs/heads/` ref holds, or `undefined`. */
export function laneScopeOf(ref) {
  return LANE_BRANCH.exec(ref.replace(/^refs\/heads\//, ''))?.[2];
}

/** The refs compared with the previous promotion's tag: not lanes. */
export function isPromotionRef(ref) {
  return /^refs\/(heads\/(dev|main|review\/.+)|pull\/.+)$/.test(ref);
}

/** The Conventional Commits scope of a subject, or `undefined`. */
export function scopeOfSubject(subject) {
  return /^[a-z]+\(([^)]+)\)!?: /.exec(subject)?.[1];
}

function git(directory, args) {
  return execFileSync('git', args, { cwd: directory, encoding: 'utf8' });
}

/**
 * The Base of a lane: the first commit of `git log --first-parent HEAD` whose
 * scope is not `scope`, and how many lane commits were walked to reach it.
 * Throws with the task's sentences when the walk finds none.
 */
export function laneBase(directory, scope) {
  const commits = git(directory, ['log', '--first-parent', '--format=%H%x09%s', 'HEAD'])
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => {
      const [hash = '', ...subject] = line.split('\t');
      return { hash, subject: subject.join('\t') };
    });
  let walked = 0;
  for (const commit of commits) {
    if (scopeOfSubject(commit.subject) !== scope) {
      if (walked === 0) {
        throw new Error(
          `no lane commit of ${scope} before the walk stopped: HEAD itself is "${commit.subject}"`,
        );
      }
      return { ...commit, walked };
    }
    walked += 1;
  }
  throw new Error(`no commit that is not of ${scope} on the first-parent history of HEAD`);
}

/** The previous promotion's tag, as `commits.js` chooses it, and its commit. */
export function promotionBase(directory) {
  const range = defaultRange(directory);
  if (range.refusal !== undefined) throw new Error(range.refusal);
  if (range.selected === 'HEAD') throw new Error(`no Base: ${range.why}`);
  const tag = range.selected.split('..')[0] ?? '';
  const hash = git(directory, ['rev-parse', `refs/tags/${tag}^{commit}`]).trim();
  const subject = git(directory, ['log', '-1', '--format=%s', hash]).trim();
  return { hash, subject, tag, why: range.why };
}

/** The Base of `ref` in `directory`, for `--print-base`. */
export function baseOfRef(directory, ref) {
  if (isPromotionRef(ref)) {
    const found = promotionBase(directory);
    return { ...found, how: `the previous promotion tag ${found.tag}` };
  }
  const scope = laneScopeOf(ref);
  if (scope === undefined) {
    throw new Error(
      `no Base: the branch name ${ref} holds no lane scope (<type>/e<ee>-m<mm>-s<ss>[-<slug>], AGENTS.md §5)`,
    );
  }
  const found = laneBase(directory, scope);
  return { ...found, how: `${String(found.walked)} lane commits of ${scope} walked` };
}
