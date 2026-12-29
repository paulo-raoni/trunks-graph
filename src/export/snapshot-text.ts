import { snapshotOf } from '../contracts/index';
import type { GraphPage } from '../contracts/index';

/** The text of the file: the snapshot of a page, with no address for an author. */

/**
 * What follows the name of the mailbox in an address: from an `@` inside a run to
 * the run's end. White space and `<>()[]{},;:"` end a run. It looks behind the
 * `@` and does not match what is before it, so a long run without one stays cheap.
 */
const FROM_AT_SIGN = /(?<=[^\s<>()[\]{},;:"@])@[^\s<>()[\]{},;:"]+/g;

/** `page` with every address in an author's name cut to the part before its `@`. */
function withoutAddresses(page: GraphPage): GraphPage {
  const { people } = page.commits;
  const names = people.names.map((name) => name.replace(FROM_AT_SIGN, ''));
  return { ...page, commits: { ...page.commits, people: { ...people, names } } };
}

export interface TextOptions {
  readonly generator: string;
  readonly name: string;
  readonly commitUrl: string | null;
  readonly pretty: boolean;
}

/** The snapshot of `page` as JSON with a final newline, minified unless `pretty`. */
export function snapshotText(page: GraphPage, options: TextOptions): string {
  const { generator, name, commitUrl, pretty } = options;
  const snapshot = snapshotOf(withoutAddresses(page), {
    generator,
    name,
    ...(commitUrl === null ? {} : { commitUrl }),
  });
  return `${JSON.stringify(snapshot, null, pretty ? 2 : undefined)}\n`;
}
