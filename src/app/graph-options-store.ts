import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { DEFAULT_GRAPH_OPTIONS, keptGraphOptions } from '../contracts/index';
import type { GraphOptions } from '../contracts/index';
import { writeRecord } from './selections';

/**
 * What the graph keeps across restarts (E01-M02-S01): its options, which are the
 * application's and not a repository's.
 *
 * **One file `graph-options` under the user-data directory, written by this
 * process**, exactly as `./details-store.ts` keeps the Commit Details View's
 * options and for the reason `./selections.ts` argues: a second instance on the
 * same directory cannot read the renderer's storage, and the file calls are
 * synchronous because the first asynchronous one costs this process about 32 MiB
 * (E03-M01-S12's measurement, not reproduced here). The file holds the options as
 * JSON and nothing else.
 *
 * The options are read once, here, when the store is opened, and checked by
 * `src/contracts/graph-options.ts`: a record that is missing, unreadable or not
 * one this application wrote is nothing kept, and the defaults apply. Writes are
 * chained, so the record ends holding the last value this instance applied.
 */

const OPTIONS_FILE = 'graph-options';

/** The options in force. */
export interface GraphOptionsStore {
  /** The options in force: the kept ones, or the defaults. */
  readonly options: () => GraphOptions;
  /**
   * Apply `requested` when it is options this application writes, and keep it.
   * Answers the options in force, which are unchanged when it is refused.
   */
  readonly choose: (requested: unknown) => Promise<GraphOptions>;
}

function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as unknown;
  } catch {
    return null;
  }
}

/** @param directory the application's user-data directory */
export function openGraphOptionsStore(directory: string): GraphOptionsStore {
  const file = join(directory, OPTIONS_FILE);
  let options = keptGraphOptions(readJson(file)) ?? DEFAULT_GRAPH_OPTIONS;
  let saved: Promise<void> = Promise.resolve();

  return {
    options: (): GraphOptions => options,
    choose: async (requested: unknown): Promise<GraphOptions> => {
      const checked = keptGraphOptions(requested);
      if (checked === null) {
        return options;
      }
      options = checked;
      saved = saved.then(() => writeRecord(directory, file, checked, 'graph options'));
      await saved;
      return checked;
    },
  };
}
