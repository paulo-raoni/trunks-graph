import type { Result } from './result';

/**
 * Text the window asks the main process to put on the clipboard (E05-M01-S01),
 * and the one place a request for it is checked before anything of it reaches the
 * clipboard, which only the main process may write.
 *
 * The window decides what the text is (`copiedTextOf` of `./context-menus.ts`);
 * this decides only that it is a text.
 */

/** Put `text` on the clipboard. */
export interface CopyTextRequest {
  readonly text: string;
}

/** What was written: the text, as the clipboard was handed it. */
export interface CopiedText {
  readonly text: string;
}

/** The text written, or why nothing was. */
export type CopyTextResponse = Result<CopiedText>;

/**
 * The request `value` is, or `null` when it is not one: an object whose `text` is
 * a string with at least one character. The answer is a new object holding `text`
 * alone, so a field the page added never travels on.
 */
export function copyTextRequestOf(value: unknown): CopyTextRequest | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const { text } = value as { readonly text?: unknown };
  return typeof text === 'string' && text !== '' ? { text } : null;
}
