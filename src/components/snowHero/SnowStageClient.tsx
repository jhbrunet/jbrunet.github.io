'use client';

import { useEffect, useRef } from 'react';
import type { HeroLight } from './stage';

/** Leaf that decides whether the piste moves. Renders only the canvas; all copy stays in server HTML. */
export function SnowStageClient() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const section = canvas?.closest<HTMLElement>('.snow-hero');
    const stage = canvas?.parentElement;
    if (!canvas || !section || !stage) return undefined;

    const bootAt = performance.now();
    let gone = false;
    let stop: (() => void) | undefined;
    const setLight = (light: HeroLight) => {
      if (section.dataset.light !== light) section.dataset.light = light;
    };
    const syncStaticLight = () => {
      if (section.dataset.state !== 'static') return;
      const day = stage.getBoundingClientRect().bottom > 180;
      setLight(day ? 'day' : section.getBoundingClientRect().bottom > 70 ? 'bio' : 'off');
    };
    // The rendered snow is a nicety: a device without a GPU only fetches it once someone is there.
    const wake = ['scroll', 'pointerdown', 'keydown'] as const;
    const lay = () => {
      section.dataset.plate = '1';
      wake.forEach((type) => window.removeEventListener(type, lay));
    };
    const goStatic = () => {
      if (gone) return;
      section.dataset.state = 'static';
      section.querySelectorAll<HTMLElement>('.snow-beat p, [data-late]').forEach((el) => {
        el.style.removeProperty('opacity');
        el.style.removeProperty('transform');
      });
      stage.querySelector<HTMLElement>('.snow-tagline')?.style.removeProperty('opacity');
      syncStaticLight();
      window.addEventListener('scroll', syncStaticLight, { passive: true });
      wake.forEach((type) => window.addEventListener(type, lay, { passive: true }));
    };

    // The portrait is lazy, and a reader who jumps past it before the hero has its final height leaves it
    // out of range for good. Once someone moves, it is asked for: after the page's own first images.
    const portrait = section.querySelector<HTMLImageElement>('.pitch-portrait-frame img');
    const askPortrait = () => {
      if (portrait) portrait.loading = 'eager';
    };
    const onMove = () => {
      if (window.scrollY <= 0) return;
      window.removeEventListener('scroll', onMove);
      if (document.readyState === 'complete') askPortrait();
      else window.addEventListener('load', askPortrait, { once: true });
    };
    window.addEventListener('scroll', onMove, { passive: true });
    onMove();

    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || conn?.saveData) {
      goStatic();
    } else {
      import('./stage')
        .then(({ runStage }) => {
          if (!gone) stop = runStage({ canvas, section, stage, setLight, goStatic, bootAt });
        })
        .catch(goStatic);
    }
    return () => {
      gone = true;
      stop?.();
      window.removeEventListener('scroll', syncStaticLight);
      window.removeEventListener('scroll', onMove);
      window.removeEventListener('load', askPortrait);
      wake.forEach((type) => window.removeEventListener(type, lay));
    };
  }, []);

  return <canvas ref={canvasRef} className="snow-canvas" aria-hidden="true" />;
}
