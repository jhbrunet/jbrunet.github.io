'use client';

import { useEffect, useRef, useState } from 'react';

interface RunClipProps {
  src: string;
  poster: string;
  label: string;
  caption: string;
  play: string;
  pause: string;
}

/** One silent run on repeat. It only runs while on screen, and waits for the button when reduced motion is on. */
export function RunClip({ src, poster, label, caption, play, pause }: RunClipProps) {
  const video = useRef<HTMLVideoElement>(null);
  const [wanted, setWanted] = useState(false);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) setWanted(true);
    const watcher = new IntersectionObserver(([entry]) => setSeen(entry.isIntersecting), { threshold: 0.3 });
    watcher.observe(el);
    return () => watcher.disconnect();
  }, []);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (wanted && seen) {
      el.play().catch((error: unknown) => {
        // Low-power phones refuse to start by themselves: the still stays, and the button says "Play"
        if (error instanceof DOMException && error.name === 'NotAllowedError') setWanted(false);
      });
    } else {
      el.pause();
    }
  }, [wanted, seen]);

  return (
    <figure className="run-clip">
      <video
        ref={video}
        src={src}
        poster={poster}
        width={900}
        height={600}
        aria-label={label}
        muted
        loop
        playsInline
        preload="none"
      />
      <figcaption>
        <span>{caption}</span>
        <button type="button" onClick={() => setWanted((on) => !on)}>
          {wanted ? pause : play}
        </button>
      </figcaption>
    </figure>
  );
}
