'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * The 30-second demo loop in the hero (built by marketing/demo-video).
 *
 * It starts from script rather than the autoplay attribute so it can respect
 * prefers-reduced-motion: those visitors get the poster frame and the player
 * controls, and the video only plays if they press play.
 * `muted` is also set on the element itself, because React does not render the
 * attribute on the server, and browsers only let a muted video start on its own.
 */
export function HeroVideo() {
  const ref = useRef<HTMLVideoElement>(null);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    video.muted = true;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      setReducedMotion(query.matches);
      if (query.matches) {
        video.pause();
      } else {
        // A browser may still refuse (data saver, low power); the poster stays up.
        video.play().catch(() => {});
      }
    };
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);

  return (
    <video
      ref={ref}
      muted
      loop
      playsInline
      preload="metadata"
      poster="/demo/demo-poster.webp"
      width={1280}
      height={800}
      controls={reducedMotion}
      aria-label="Demo: a GM sets up a game, shares the invite link, players mark the nights they can play, and the best night is confirmed"
      className="w-full h-auto rounded-xl border border-border shadow-lg"
    >
      {/* AV1 first, with its codec string, so browsers that can't decode AV1 skip to
          the H.264 file. See marketing/demo-video/README.md before changing the encode. */}
      <source src="/demo/demo.webm" type='video/webm; codecs="av01.0.05M.10"' />
      <source src="/demo/demo.mp4" type="video/mp4" />
    </video>
  );
}
