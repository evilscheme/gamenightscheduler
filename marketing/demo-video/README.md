# Landing-page demo video

A 30-second muted loop for the hero section, in dark mode: a GM sets up a game,
shares the invite link, marks availability (yes, can't, maybe), sees on the group
calendar which nights work and which don't, picks the top-ranked night and confirms it.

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

## Embedding

`demo.webm` is AV1 and `demo.mp4` is H.264. List the WebM first **with its
codec string**: a browser that can't decode AV1 (Safari on older Apple
hardware) then skips it and plays the MP4. Without the `codecs` part, some
browsers pick the WebM just because they support WebM, and then fail to play it.

```html
<video autoplay muted loop playsinline preload="metadata" poster="/demo/demo-poster.webp">
  <source src="/demo/demo.webm" type='video/webm; codecs="av01.0.05M.10"' />
  <source src="/demo/demo.mp4" type="video/mp4" />
</video>
```

If you change the encode's resolution, bit depth or frame rate, update the
codec string as well (`ffprobe` shows the level).
