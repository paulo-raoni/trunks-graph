import { addressOf } from './names';

/**
 * The page's own header above the application (E08-M01-S03): the list of the
 * snapshots when the build ships more than one, and the line a refused copy is
 * said in. Its words and its link are in `./index.html`.
 */
export interface Header {
  readonly say: (message: string) => void;
}

/** A link to each snapshot: choosing one loads the page at its address. */
function listSnapshots(into: HTMLElement, names: readonly string[], current: string | null): void {
  if (names.length < 2) {
    return;
  }
  into.append(
    'Snapshots:',
    ...names.map((name) => {
      const link = document.createElement('a');
      link.href = addressOf(name);
      link.textContent = name;
      if (name === current) link.ariaCurrent = 'page';
      return link;
    }),
  );
  into.hidden = false;
}

function found(selector: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(selector);
  if (element === null) {
    throw new Error(`The page has no ${selector} element.`);
  }
  return element;
}

/**
 * Fill the header, and keep its height in `--web-header-height`, which
 * `./web.css` takes from the height the Graph Options panel may have.
 */
export function mountHeader(names: readonly string[], current: string | null): Header {
  const header = found('.web-header');
  const status = found('.web-header__status');
  listSnapshots(found('.web-header__snapshots'), names, current);
  new ResizeObserver(() => {
    const height = `${String(header.offsetHeight)}px`;
    document.documentElement.style.setProperty('--web-header-height', height);
  }).observe(header);
  return {
    say: (message: string): void => {
      status.textContent = message;
    },
  };
}
