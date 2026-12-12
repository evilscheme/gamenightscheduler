#!/usr/bin/env bash
# Render the landing-page demo video (marketing/demo-video) into public/demo/.
# Run `npm run demo:stills` first. Needs Node 22+, FFmpeg (with libsvtav1 and
# libx264, as Homebrew's has) and cwebp (brew install webp).
set -euo pipefail

for bin in ffmpeg cwebp; do
  command -v "$bin" >/dev/null || { echo "Missing $bin. Run: brew install ffmpeg webp" >&2; exit 1; }
done
ENCODERS=$(ffmpeg -hide_banner -encoders 2>/dev/null)
for enc in libsvtav1 libx264; do
  grep -q " $enc " <<<"$ENCODERS" || { echo "This ffmpeg lacks $enc." >&2; exit 1; }
done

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

# Render once, near-lossless, then encode the two web files from that master with
# slower settings than HyperFrames' own encoder uses (its WebM came out at 3.4 MB
# and looked worse than this one at 0.7 MB).
$HF render "$DIR" --format mp4 --crf 8 --quiet -o "$TMP/master.mp4"

# AV1 in WebM (~0.7 MB) for browsers that decode AV1; 10-bit keeps the dark
# gradients from banding. -g 300 = a keyframe every 10 s: the loop never seeks.
# The landing page must name the codec (av01.0.05M.10) on its <source> so
# browsers without AV1 skip to the MP4: see marketing/demo-video/README.md.
ffmpeg -y -loglevel error -i "$TMP/master.mp4" -an \
  -c:v libsvtav1 -preset 4 -crf 50 -g 300 -pix_fmt yuv420p10le \
  "$OUT/demo.webm" 2>"$TMP/av1.log" || { cat "$TMP/av1.log" >&2; exit 1; }

# H.264 fallback (~1.3 MB), which most iPhones will play. At crf 30 text blurs
# during the camera moves; 28 holds it. Lower a CRF for a sharper, bigger file.
ffmpeg -y -loglevel error -i "$TMP/master.mp4" -an \
  -c:v libx264 -preset veryslow -tune animation -crf 28 -g 300 -pix_fmt yuv420p \
  -movflags +faststart "$OUT/demo.mp4"

# Poster: the frame where the star lands on the calendar. Extract a lossless PNG
# and encode with cwebp: Homebrew's ffmpeg is built without libwebp.
ffmpeg -y -loglevel error -ss 25.5 -i "$OUT/demo.mp4" -frames:v 1 "$TMP/poster.png"
cwebp -quiet -q 80 "$TMP/poster.png" -o "$OUT/demo-poster.webp"

ls -lh "$OUT"
