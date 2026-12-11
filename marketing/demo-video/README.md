# Landing-page demo video

A 26-second muted loop for the hero section: a GM sets up a game, shares the
invite link, marks availability, picks the top-ranked night and confirms it.

It is built from real screenshots of the app, so it can be remade whenever the
UI changes:

```bash
npm run db:start      # local Supabase
npm run demo:stills   # seed the showcase game, sign in, capture the screens
npm run demo:render   # render public/demo/demo.webm, demo.mp4 and demo-poster.webp
```

It runs on your own machine and needs Docker (for Supabase), Playwright's
Chromium (`npx playwright install chromium`, already there if you run the E2E
tests), Node 22+ and FFmpeg.

## How it fits together

- `scripts/capture-demo-stills.ts` re-seeds the "Curse of Strahd" showcase game
  (`scripts/seed-showcase.ts`), clears a few of the GM's upcoming nights, signs in
  through `/dev-login` and walks the real UI with Playwright. It saves a 2x
  screenshot before and after each step into `assets/stills/`, plus
  `manifest.js`, which records where each button, calendar cell and row sat on
  screen (CSS px in a 1280x800 frame).
- `index.html` is the HyperFrames composition. It shows each "before" still and
  reveals the matching piece of the "after" still at the measured spot (cells
  turning green, the star landing), with a cursor and captions on top. Because
  the positions come from the manifest, layout changes only need a re-capture.
- `scripts/render-demo-video.sh` renders the composition with a pinned
  HyperFrames version and makes the poster frame.

Captions, timing and colours live in `index.html`. Preview it with
`npx hyperframes preview` from this folder after capturing stills.

The stills and renders are not committed; only the final files in
`public/demo/` are.
