'use client';

import { useContext, useEffect, useRef, useState } from 'react';
import { GateNameContext } from '../GateName';
import type { RunStage } from './stage';

/** Within this distance of the screen the run starts to load. */
const NEAR = '700px 0px';

/**
 * The moving picture of the supporters' run, over its still. Loads its code and its clip only when the
 * reader gets close, and lights the name of the gate that is coming up in the list beside it.
 */
export function SupportersRun({ free, pause, play }: { free: string; pause: string; play: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<RunStage | null>(null);
  const { name } = useContext(GateNameContext);
  const text = name.trim() || free;
  const typed = useRef(text);
  /** null until there is something to pause. */
  const [moving, setMoving] = useState<boolean | null>(null);

  useEffect(() => {
    const el = canvas.current;
    const view = el?.parentElement;
    const section = el?.closest('section');
    if (!el || !view || !section) return undefined;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData) return undefined;

    let gone = false;
    const light = (id: string | null) =>
      section.querySelectorAll<HTMLElement>('[data-gate]').forEach((item) => {
        item.toggleAttribute('data-next', item.dataset.gate === id);
      });
    const toStill = () => {
      stage.current = null;
      delete view.dataset.live;
      light(null);
      setMoving(null);
    };
    const near = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      near.disconnect();
      void import('./stage')
        .then(({ openRun }) => openRun({ canvas: el, view, free: typed.current, onGate: light, onFail: toStill }))
        .then((run) => {
          if (!run) return;
          if (gone) {
            run.destroy();
            return;
          }
          stage.current = run;
          run.setFree(typed.current);
          view.dataset.live = '';
          // Less motion was asked for: the run waits on its first frame until someone starts it.
          const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          setMoving(!calm);
          if (!calm) run.play();
        })
        .catch(toStill);
    }, { rootMargin: NEAR });
    near.observe(view);
    return () => {
      gone = true;
      near.disconnect();
      stage.current?.destroy();
      stage.current = null;
    };
  }, []);

  useEffect(() => {
    typed.current = text;
    stage.current?.setFree(text);
  }, [text]);

  return (
    <>
      <canvas ref={canvas} className="run-canvas" aria-hidden="true" />
      {moving !== null && (
        <button
          type="button"
          className="run-toggle"
          onClick={() => {
            if (moving) stage.current?.pause();
            else stage.current?.play();
            setMoving(!moving);
          }}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d={moving ? 'M3 2h3.5v12H3zM9.5 2H13v12H9.5z' : 'M4 1.5 14 8 4 14.5z'} />
          </svg>
          {moving ? pause : play}
        </button>
      )}
    </>
  );
}
