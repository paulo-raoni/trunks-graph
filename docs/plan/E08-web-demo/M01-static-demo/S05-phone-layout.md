# E08-M01-S05 · The demo on a phone

**Milestone:** E08-M01 · Static demo
**Lane:** `feat/e08-m01-s05-phone-layout`

The demo is a public page that people open on a phone. With the desktop's starting options the text columns of its
table were cut to a few characters there, and at 320 pixels wide the Graph Options panel began outside the left edge.

## What a narrow page starts with

A page narrower than 720 pixels when it loads starts with no Author and no Commit column, the Date column showing the
date alone, 112 pixels wide. Everything else starts as on a wide page.

- `src/web/bridge.ts` asks the browser once, with `(max-width: 719px)`, the limit `web.css` uses, and hands the answer
  to the bridge as `SnapshotHost.narrowPage`. `src/web/snapshot-bridge.ts` decides the options from it.
- It is a start and not a lock. The panel, the head's menu and the dividers change these options as they do any other,
  and a choice lives as long as the page. A page turned or resized after it loaded keeps what it has.
- The desktop application does not change.

### Why 112

The widest date of every day from 1970 to 2059, as `D Mon YYYY`, was measured on 2026-12-27 in the Date cell of the
built demo, in the container's Chromium, with `getBoundingClientRect` on the text. With the cell's 16 pixels of
padding:

| font | widest | with padding |
| --- | --- | --- |
| Inter, the container's font for the page | 30 May 2044 | 104.98 |
| DejaVu Sans | 10 May 1970 | 107.30 |
| Liberation Sans | 10 May 1970 | 96.95 |

112 is the smallest multiple of 4 that leaves over 4 pixels in each, for a browser that rounds glyph widths.

## The panel

Under the same limit, `web.css` keeps the panel 8 pixels from both edges of the page:

- the panel is at most the page's width less 16 pixels;
- the column of the lists is `minmax(0, 1fr)`, and a list may be narrower than its longest choice, whose text is then
  cut in the closed list;
- a label may take a second line.

In the container's Chromium, at 320, 360 and 390, in Inter and in DejaVu Sans, no label took a second line, nothing
left the panel and the panel did not scroll sideways. In that engine either the column rule or the lists' `min-width`
and `max-width` holds the lists inside when the other is removed; both are kept.

## What stays as it is

- A date is cut at 320.
- A person who chooses the time back sees it cut at 112 until the divider is dragged.
- Description is 24 pixels wider at 390 than with the desktop's options and no wider at 360, so a long subject is
  still read in the details.
- On a browser that opens no menu on a long press, the hidden columns cannot be shown. The author and the hash are in
  the details of every commit.

## How it is checked

- `src/web/snapshot-bridge.test.ts`: what a narrow and a wide page start with, and that a choice is kept.
- `test/web/demo.spec.ts`, in the three browsers: the columns at 390, with a commit tapped open; no date cut at 600;
  the limit at 719, 720 and 1280.
- `test/e2e/web-controls.spec.ts`: the panel's box and its controls at 320 and 390, and no date cut at 360 and 390 on
  that file's snapshot.
