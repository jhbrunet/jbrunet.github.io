'use client';

import Image from 'next/image';
import { useEffect, useRef } from 'react';
import { printOnCloth } from './clothPrint';

/** The run's gate, with a name printed on its cloth. A picture only: write the name beside it too. */
export function GateCloth({ name, sizes, priority = false }: { name: string; sizes: string; priority?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let live = true;
    const draw = () => {
      if (live && canvas.current) printOnCloth(canvas.current, name.trim());
    };
    draw();
    // The poster font is only fetched once something asks for it.
    void document.fonts?.ready.then(draw);
    return () => {
      live = false;
    };
  }, [name]);

  return (
    <>
      <Image
        src="/media/hero/run-gate.webp"
        alt=""
        width={605}
        height={1334}
        quality={90}
        sizes={sizes}
        priority={priority}
        className="named-gate-img"
      />
      <canvas ref={canvas} className="named-gate-print" />
    </>
  );
}
