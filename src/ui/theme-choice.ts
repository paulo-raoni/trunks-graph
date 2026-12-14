import { ThemeChoice } from '../contracts/index';

import { keeping, report } from './reporting';
import type { Shell } from './shell';

/**
 * Apply the colour scheme the control now shows, then tell the main process.
 *
 * The page changes first and at once, in the task of the `change` event, so the
 * whole window is in the new scheme in the next frame whatever the bridge takes.
 * The main process then moves what the page cannot — the frame, the menu bar
 * and the preference the page sees — and keeps the choice for the next start
 * (`src/app/theme.ts`). Its reply carries the choice back and is not shown: by
 * the time it arrives a person may have chosen again, and the control already
 * says what they chose last.
 *
 * Moved out of `./renderer.ts` unchanged by E01-M02-S05, to make room there under
 * the 300-line limit.
 */
export function chooseTheme(shell: Shell): void {
  const choice = Object.values(ThemeChoice).find((each) => each === shell.theme.value);
  if (choice === undefined) {
    return;
  }
  shell.showTheme(choice);
  keeping(shell, window.gitGraphical.chooseTheme({ choice }));
}

/** Show the colour scheme the main process applied before this window existed. */
export async function showStoredTheme(shell: Shell): Promise<void> {
  const reply = await window.gitGraphical.themeChoice();
  if (!reply.ok) {
    report(shell, reply);
    return;
  }
  shell.showTheme(reply.value.choice);
}
