import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import type { Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll } from 'vitest';

import { FailureKind } from '../contracts/index';
import type { Result } from '../contracts/index';
import type { RepositoryReader } from '../ports/index';

/**
 * What the suites that hold what a read of a repository may run and reach share
 * (`./git-reading.spec.ts`, `./git-trust.spec.ts`, `./git-stable-path.spec.ts`,
 * `./git-file-diff.spec.ts`, `./git-file-place.spec.ts`): scratch repositories, a command
 * that writes a marker file when something runs it, and a listener that counts who
 * reaches it.
 */

/** A scratch folder with repositories of one case, and its marker. */
export interface Scratch {
  readonly folder: string;
  /** The user's global configuration of the case, empty to begin with. */
  readonly global: string;
  /** Whether anything has run {@link Scratch.command} since the last {@link Scratch.clear}. */
  readonly ran: () => boolean;
  readonly clear: () => void;
  /** A command for a setting of git's: it writes the marker and passes its input on. */
  readonly command: string;
  /** Run git in `where`, with the person's and the machine's configuration hidden. */
  readonly git: (where: string, ...args: string[]) => string;
  /** A repository `name` with one commit of the file `f`. */
  readonly repository: (name: string) => string;
  readonly remove: () => void;
}

/** `path` with forward slashes, which git and its shell read on every platform. */
export const slashed = (path: string): string => path.replaceAll('\\', '/');

/** Make a scratch folder, and hide the person's and the machine's configuration from every git. */
export function scratch(): Scratch {
  const folder = mkdtempSync(join(tmpdir(), 'git-graphical-reading-'));
  const global = join(folder, 'global.gitconfig');
  const marker = join(folder, 'ran');
  writeFileSync(global, '');
  process.env['GIT_CONFIG_NOSYSTEM'] = '1';
  process.env['GIT_CONFIG_GLOBAL'] = global;
  const git = (where: string, ...args: string[]): string =>
    execFileSync(
      'git',
      ['-C', where, '-c', 'user.name=a', '-c', 'user.email=a@example.invalid', ...args],
      { encoding: 'utf8', stdio: 'pipe' },
    ).trim();
  return {
    folder,
    global,
    git,
    command: `echo ran >> '${slashed(marker)}'; cat`,
    ran: (): boolean => existsSync(marker),
    clear: (): void => {
      rmSync(marker, { force: true });
    },
    repository: (name): string => {
      const where = join(folder, name);
      mkdirSync(where, { recursive: true });
      git(where, 'init', '--quiet', '--initial-branch=main');
      writeFileSync(join(where, 'f'), 'one\n');
      git(where, 'add', 'f');
      git(where, 'commit', '--quiet', '-m', 'one');
      return where;
    },
    remove: (): void => {
      rmSync(folder, { recursive: true, force: true });
    },
  };
}

/** The seconds `touch` has handed out, so that no two of them are the same. */
let touches = 0;

/**
 * Give `file` a modification time it has not had and the same bytes, so that git has
 * to run a clean filter to know whether it changed.
 */
export function touch(file: string): void {
  touches += 1;
  const then = new Date(2001, 0, 1, 0, 0, touches);
  utimesSync(file, then, then);
}

/** A listener on `127.0.0.1` that counts its connections. */
export async function listener(): Promise<{
  readonly address: string;
  readonly reached: () => number;
  readonly close: () => Promise<void>;
}> {
  let reached = 0;
  const open = new Set<Socket>();
  const server = createServer((socket) => {
    reached += 1;
    open.add(socket);
    socket.on('error', () => undefined);
    socket.on('data', () => {
      socket.end('HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');
    });
  });
  await new Promise<void>((settle) => server.listen(0, '127.0.0.1', settle));
  const bound = server.address();
  const port = typeof bound === 'object' && bound !== null ? bound.port : 0;
  return {
    address: `http://127.0.0.1:${String(port)}`,
    reached: () => reached,
    close: () =>
      new Promise((settle) => {
        server.close(() => {
          settle();
        });
        for (const socket of open) {
          socket.destroy();
        }
      }),
  };
}

/**
 * A scratch with a diff tool for the cases of one `describe`, which hides the
 * machine's configuration from then on; `use` is given it before they run.
 */
export function ofItsOwn(use: (made: Scratch) => void): void {
  let made: Scratch | undefined;
  beforeAll(() => {
    made = scratch();
    withDiffTool(made);
    use(made);
  });
  afterAll(() => {
    made?.remove();
  });
}

/** Give the diff of a whole commit a tool to start. */
export function withDiffTool(made: Scratch): void {
  made.git(made.folder, 'config', '--file', made.global, 'diff.tool', 't');
  made.git(made.folder, 'config', '--file', made.global, 'difftool.t.cmd', 'true');
}

/** What a read answered: `read`, the kind of its failure, or the settings it asks about. */
export function outcome(result: Result<unknown>): string {
  if (result.ok) {
    return 'read';
  }
  return result.kind === FailureKind.NeedsTrust ? result.message : result.kind;
}

/** What the page of `repositoryPath` answered. */
export const pageOutcome = async (
  reader: RepositoryReader,
  repositoryPath: string,
): Promise<string> => outcome(await reader.readPage({ repositoryPath, pageSize: 10 }));

const FILE = { path: 'f', oldPath: null, untracked: false, encoding: 'utf-8' } as const;

type Read = (at: { readonly repositoryPath: string }, hash: string) => Promise<Result<unknown>>;
type Reads = Readonly<Record<string, Read>>;

/** The reads made at the top level, the one of the uncommitted changes' file among them. */
const atTheTop = (made: Scratch, reader: RepositoryReader): Reads => ({
  place: (at, hash) =>
    reader.readFilePlace({ ...at, target: { kind: 'commit', hash }, path: 'f', follow: false }),
  uncommitted: (at) =>
    reader.readFileDiff({ ...at, ...FILE, target: { kind: 'uncommitted' }, compare: 'changes' }),
  'with the working file': (at, hash) =>
    reader.readFileDiff({
      ...at,
      ...FILE,
      target: { kind: 'commit', hash },
      compare: 'with-working-file',
    }),
  'the diff tool': (at, hash) =>
    reader.openDirectoryDiff({ ...at, target: { kind: 'commit', hash } }),
  archive: (at) =>
    reader.writeArchive({
      ...at,
      reference: 'refs/heads/main',
      format: 'tar',
      output: join(made.folder, 'archive.tar'),
    }),
});

/** What the reads answered, and whether anything ran the marker. */
export interface Answered {
  readonly answers: Readonly<Record<string, string>>;
  readonly ran: boolean;
}

/** Make the reads at the top level of the repository opened at `opened`. */
export async function readsOf(
  made: Scratch,
  reader: RepositoryReader,
  opened: string,
  hash: string,
): Promise<Answered> {
  const answers: Record<string, string> = {};
  for (const [name, read] of Object.entries(atTheTop(made, reader))) {
    answers[name] = outcome(await read({ repositoryPath: opened }, hash));
  }
  // The diff tool is started and not waited for, and so is what it runs.
  if (answers['the diff tool'] === 'read') {
    await new Promise((settle) => setTimeout(settle, 2000));
  }
  return { answers, ran: made.ran() };
}

/** The reads at the top level, each answering `answer`, and nothing run. */
export function every(made: Scratch, reader: RepositoryReader, answer: string): Answered {
  const names = Object.keys(atTheTop(made, reader));
  return { answers: Object.fromEntries(names.map((name) => [name, answer])), ran: false };
}

export const head = (made: Scratch, where: string): string => made.git(where, 'rev-parse', 'HEAD');

/** Name the marker's command as the clean and smudge filter in the settings file `file`. */
export function harmful(made: Scratch, file: string): void {
  made.git(made.folder, 'config', '--file', file, 'filter.x.clean', made.command);
  made.git(made.folder, 'config', '--file', file, 'filter.x.smudge', made.command);
}

/** Commit everything of `where`, the file `f` changed, and give `f` a time git has not seen. */
export function committed(made: Scratch, where: string): string {
  writeFileSync(join(where, 'f'), 'two\n');
  made.git(where, 'add', '-A');
  made.git(where, 'commit', '--quiet', '-m', 'two');
  const hash = head(made, where);
  touch(join(where, 'f'));
  return hash;
}

/** A repository `name` whose file `f` has the filter `x`, which no setting of its own names. */
export function filtering(made: Scratch, name: string): string {
  const where = made.repository(name);
  writeFileSync(join(where, '.gitattributes'), 'f filter=x\n');
  return where;
}

/** A repository `name` of two commits, and no setting of its own that is asked about. */
export function quiet(made: Scratch, name: string): [string, string] {
  const where = filtering(made, name);
  return [where, committed(made, where)];
}

/** A copy of the repository `where` at `name`, so with its commit, that names the marker's command. */
export function neighbour(made: Scratch, name: string, where: string): string {
  const copy = join(made.folder, name);
  cpSync(where, copy, { recursive: true });
  harmful(made, join(copy, '.git', 'config'));
  // So that git has to run the filter to know whether the file changed.
  touch(join(copy, 'f'));
  return copy;
}
