'use client';

import { useEffect, useRef } from 'react';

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
    const setLight = (light: 'day' | 'dusk' | 'off') => {
      if (section.dataset.light !== light) section.dataset.light = light;
    };
    const syncStaticLight = () => {
      const bottom = section.dataset.state === 'static' ? stage.getBoundingClientRect().bottom : 1e4;
      setLight(bottom > 180 ? 'day' : 'off');
    };
    const goStatic = () => {
      if (gone) return;
      section.dataset.state = 'static';
      section.querySelectorAll<HTMLElement>('.snow-beat p').forEach((el) => {
        el.style.removeProperty('opacity');
        el.style.removeProperty('transform');
      });
      stage.querySelector<HTMLElement>('.snow-tagline')?.style.removeProperty('opacity');
      syncStaticLight();
      window.addEventListener('scroll', syncStaticLight, { passive: true });
    };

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
    };
  }, []);

  return <canvas ref={canvasRef} className="snow-canvas" aria-hidden="true" />;
}
