import { snapshotOf } from '../contracts/index';
import type { GraphPage } from '../contracts/index';

/** The text of the file: the snapshot of a page, with no address for an author. */

/** An author's name that is itself an e-mail address. */
const ADDRESS = /^[^\s@]+@[^\s@]+$/;

/** `page` with such a name cut at its `@`, because a snapshot holds no address. */
function withoutAddresses(page: GraphPage): GraphPage {
  const { people } = page.commits;
  const names = people.names.map((name) =>
    ADDRESS.test(name) ? name.slice(0, name.indexOf('@')) : name,
  );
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
