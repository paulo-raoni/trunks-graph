import { app, BrowserWindow, session } from 'electron';

/**
 * The main process of the browser build's cases (E08-M01-S03): a plain window with
 * no preload, which is a browser as far as the page knows. The application's own
 * main script will not do, because it refuses navigation, which choosing a
 * snapshot is.
 *
 * Every request to a host but the one named on the command line is refused and
 * recorded in `refusedRequests`, which a case reads.
 */
const served = process.argv.find((argument) => argument.startsWith('--served='))?.slice(9);
if (served === undefined) {
  throw new Error('web-main: --served=<origin> is missing');
}

const refused: string[] = [];
(globalThis as unknown as { refusedRequests: string[] }).refusedRequests = refused;

const NETWORK = new Set(['http:', 'https:', 'ws:', 'wss:']);

void app.whenReady().then(() => {
  session.defaultSession.webRequest.onBeforeRequest((details, done) => {
    const { protocol, origin } = new URL(details.url);
    const cancel = NETWORK.has(protocol) && origin !== served;
    if (cancel) {
      refused.push(details.url);
    }
    done({ cancel });
  });
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  void window.loadURL('about:blank');
});
