import type {
  BranchSelection,
  DetailsTarget,
  DirectoryDiffRequest,
  FileDiffRequest,
  Result,
} from '../contracts/index';
import type { ArchiveFormat } from '../ports/index';

/**
 * What crosses between the main process and the utility process that reads
 * repositories.
 *
 * It is **not** in `src/contracts/`, and that is the point of it being here.
 * `src/contracts/` is the vocabulary the renderer shares, carried over an
 * allow-listed bridge to a sandboxed page; this is an internal seam between two
 * processes of the same application, both of which are `src/app/`. Putting it in
 * the contract would widen the snapshot `gates:contract` records with something
 * no consumer of the contract can reach.
 *
 * Every request carries an `id` and every reply carries the `id` it answers,
 * because the port is one duplex channel and nothing about it says replies come
 * back in order. An open, a refresh and a load can all be in flight at once — the
 * renderer disables the control that started each one, not the others, and the
 * bridge can be called with no control at all — and a reply matched by arrival
 * order would hand one request's answer to another.
 *
 * Matching by `id` says which request a reply answers, not whether its answer
 * still applies. That is the utility process's to decide, and it decides it in
 * one place: a load or a refresh whose read returns after a different repository
 * was opened or another branch selection applied, an open overtaken by an open
 * asked for after it or cancelled, and a selection overtaken by a selection asked
 * for after it, is answered with a `FailureKind.Cancelled` failure and changes nothing
 * (`./repository-host.ts`, *What can be in flight at once*).
 */

/** One question for the process that owns the reader, the store and the layout. */
export type RepositoryQuestion =
  | {
      /** Open this repository and read its first page, discarding any other. */
      readonly kind: 'open';
      /** An absolute path to a working tree or to a directory inside one. */
      readonly path: string;
      /**
       * The branch selection the open reads under and keeps, which the main
       * process chose (`./handlers.ts`).
       */
      readonly selection: BranchSelection;
      /**
       * The digest of the settings the person has said to trust at this path, or
       * `null` when they have said so of none (`./trust.ts`).
       */
      readonly trust: string | null;
    }
  | {
      /**
       * Cancel the open asked for last, and every open asked before it that has
       * not answered: end the git reading for them, drop their replies, and put
       * back what that open replaced if it already had (E07-M01-S06). The main
       * process sends it only once that open has been asked here.
       */
      readonly kind: 'cancel-open';
    }
  | {
      /** Read `count` more commits of the open repository and append them. */
      readonly kind: 'load-more';
      readonly count: number;
    }
  | {
      /**
       * Read the open repository again from a fresh store and a fresh layout,
       * under `selection` when there is one, which is then the one kept.
       */
      readonly kind: 'refresh';
      /** The branch selection to apply, or absent to keep the one in force. */
      readonly selection?: BranchSelection;
    }
  | {
      /** Report which git this is, or why there is none. */
      readonly kind: 'describe';
    }
  | {
      /**
       * Read one commit's details, or the uncommitted changes', from the open
       * repository. Not checked here: it came from the page, and the reader
       * checks it before anything of it reaches git.
       */
      readonly kind: 'details';
      readonly target: DetailsTarget;
    }
  | {
      /**
       * Where a changed file is: the repository's top level and, with `follow`,
       * the path the working tree has it at now (E04-M01-S10). The main process
       * checked the request before it asked; the reader checks the target again.
       */
      readonly kind: 'file-place';
      readonly target: DetailsTarget;
      readonly path: string;
      readonly follow: boolean;
    }
  | ({
      /**
       * One file's changes, as lines grouped in hunks (E04-M02-S04). The main
       * process checked the request before it asked; the reader checks the target
       * again.
       */
      readonly kind: 'file-diff';
    } & FileDiffRequest)
  | ({
      /**
       * A commit's changes opened in the diff tool configured for git (E04-M02-S11). The
       * main process checked the request before it asked; the reader checks the target
       * again.
       */
      readonly kind: 'directory-diff';
    } & DirectoryDiffRequest)
  | {
      /**
       * An annotated tag's details (E05-M01-S03): the tag's name as its label shows it.
       * The main process checked the request before it asked; the host builds the full
       * reference name, and the reader checks it again.
       */
      readonly kind: 'tag-details';
      readonly name: string;
    }
  | {
      /**
       * An archive of one reference written to a file (E05-M01-S04). The main process checked
       * the request, and that the person chose the file; the host asks the reader, which
       * checks every field again because they reach a command line.
       */
      readonly kind: 'archive';
      /** A full reference name, under `refs/heads/`, `refs/remotes/` or `refs/tags/`. */
      readonly reference: string;
      readonly format: ArchiveFormat;
      /** The absolute path of the file to write. */
      readonly output: string;
    };

/**
 * A question with the number its answer will carry back.
 *
 * The intersection distributes over the union, so each arm keeps its own fields
 * and `kind` still narrows them.
 */
export type RepositoryRequest = RepositoryQuestion & { readonly id: number };

/**
 * One answer.
 *
 * The value's shape is decided by the request the `id` names — a `GraphPage` for
 * an open, a load and a refresh, a `CancelledOpen` for `cancel-open`, a
 * `ReaderDescription` for `describe`, a `CommitDetails` or an
 * `UncommittedDetails` for `details`, a `FilePlace` for `file-place`, a `FileDiff` for
 * `file-diff`, a `DirectoryDiffOpened` for `directory-diff`, a `TagDetails` for `tag-details`, an `ArchiveWritten` for `archive` — so it is `unknown` here
 * and is narrowed at the one place that knows which question it asked. A tagged
 * union would carry the tag over the wire and still be narrowed by a cast on
 * arrival, because nothing type-checks a structured clone.
 */
export interface RepositoryReply {
  readonly id: number;
  readonly result: Result<unknown>;
}
