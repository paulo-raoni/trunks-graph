import { BRIDGE_GLOBAL_NAME } from '../contracts/index';
import { STARTUP_PATH_PARAMETER } from '../contracts/ipc';

import { mountHeader } from './header';
import { snapshotNamesOf, startingSearch } from './names';
import { createSnapshotBridge } from './snapshot-bridge';

/**
 * The browser build's first script (E08-M01-S03). It runs before the
 * renderer's, which reads the bridge and the address as it starts.
 */
function start(): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="snapshots"]');
  const names = snapshotNamesOf(meta?.content ?? null);
  const search = startingSearch(window.location.search, names);
  if (search !== null) {
    window.history.replaceState(null, '', search);
  }
  const current = new URLSearchParams(window.location.search).get(STARTUP_PATH_PARAMETER);
  const header = mountHeader(names, current);
  Object.defineProperty(window, BRIDGE_GLOBAL_NAME, {
    value: createSnapshotBridge({
      names,
      fetch: (address) => window.fetch(address),
      // The same limit as `./web.css`, read once: a page turned later keeps its options.
      narrowPage: window.matchMedia('(max-width: 719px)').matches,
      // Absent outside a secure context, whatever the DOM's types say.
      clipboard: window.navigator.clipboard,
      say: header.say,
    }),
  });
}

start();
