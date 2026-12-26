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
      wake.forEach((type) => window.removeEventListener(type, lay));
    };
  }, []);

  return <canvas ref={canvasRef} className="snow-canvas" aria-hidden="true" />;
}
