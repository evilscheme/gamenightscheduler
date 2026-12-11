#!/usr/bin/env bash
# Render the landing-page demo video (marketing/demo-video) into public/demo/.
# Run `npm run demo:stills` first. Needs Node 22+ and FFmpeg.
set -euo pipefail

HF="npx --yes hyperframes@0.10.35"
DIR=marketing/demo-video
OUT=public/demo
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

if [ ! -f "$DIR/assets/stills/manifest.js" ]; then
  echo "No stills yet. Run: npm run demo:stills" >&2
  exit 1
fi
mkdir -p "$OUT"

# CRFs keep the hero loop small (aim: WebM ~1.5 MB, MP4 ~2.5 MB); lower them for a sharper file.
$HF render "$DIR" --format webm --crf 34 --quiet -o "$OUT/demo.webm"
$HF render "$DIR" --format mp4 --crf 26 --quiet -o "$TMP/demo.mp4"
ffmpeg -y -loglevel error -i "$TMP/demo.mp4" -c copy -movflags +faststart "$OUT/demo.mp4"

# Poster: the frame where the star lands on the calendar.
ffmpeg -y -loglevel error -ss 21.5 -i "$OUT/demo.mp4" -frames:v 1 -c:v libwebp -quality 80 "$OUT/demo-poster.webp"

ls -lh "$OUT"
