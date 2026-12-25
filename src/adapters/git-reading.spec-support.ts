import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import type { Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * What the suites that hold what a read of a repository may run and reach share
 * (`./git-reading.spec.ts`, `./git-trust.spec.ts`): scratch repositories, a command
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
