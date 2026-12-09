'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { BrandLogoMark } from '@/components/BrandLogoMark';

type LoaderPhase = 'idle' | 'playing' | 'exiting' | 'done';

const SESSION_INTRO_KEY = 'jb_intro_played_v1';
const MIN_PLAY_MS = 280;
const MAX_WAIT_MS = 450;
const EXIT_DUR_MS = 200;

export function SiteLoader() {
  const pathname = usePathname();
  const [phase, setPhase] = useState<LoaderPhase>('idle');

  const isHomeRoute = pathname === '/' || pathname === '/fr';

  useEffect(() => {
    const emitReady = () => {
      window.dispatchEvent(new CustomEvent('jb:hero-ready'));
    };

    // Never block /hub, /coaching, /partners, /sig, or any sub-route
    if (!isHomeRoute) {
      setPhase('done');
      return;
    }

    // Preserve instant mobile LCP and respect reduced-motion preferences
    if (
      typeof window !== 'undefined' &&
      (window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
        window.matchMedia('(pointer: coarse)').matches ||
        window.innerWidth < 768)
    ) {
      setPhase('done');
      emitReady();
      return;
    }

    // Play full ski-gate carve splash strictly once per browser session on /
    try {
      if (window.sessionStorage.getItem(SESSION_INTRO_KEY) === '1') {
        setPhase('done');
        emitReady();
        return;
      }
      window.sessionStorage.setItem(SESSION_INTRO_KEY, '1');
    } catch {
      // Proceed normally if sessionStorage is unavailable
    }

    setPhase('playing');

    let cancelled = false;
    let exitTimer: ReturnType<typeof setTimeout> | null = null;
    let unmountTimer: ReturnType<typeof setTimeout> | null = null;

    const startExit = () => {
      if (cancelled) return;
      setPhase('exiting');
      emitReady();
      unmountTimer = setTimeout(() => {
        if (!cancelled) setPhase('done');
      }, EXIT_DUR_MS);
    };

    const startTime = performance.now();

    const waitReady = async () => {
      const fontsReady =
        typeof document !== 'undefined' && document.fonts?.ready
          ? document.fonts.ready.catch(() => undefined)
          : Promise.resolve();

      await Promise.race([
        fontsReady,
        new Promise((resolve) => setTimeout(resolve, MAX_WAIT_MS)),
      ]);

      if (cancelled) return;
      const elapsed = performance.now() - startTime;
      const remaining = Math.max(0, MIN_PLAY_MS - elapsed);

      exitTimer = setTimeout(startExit, remaining);
    };

    void waitReady();

    return () => {
      cancelled = true;
      if (exitTimer) clearTimeout(exitTimer);
      if (unmountTimer) clearTimeout(unmountTimer);
    };
  }, [isHomeRoute]);

  if (!isHomeRoute || phase === 'idle' || phase === 'done') {
    return null;
  }

  return (
    <div
      className={`site-loader ${phase === 'exiting' ? 'is-exiting' : ''}`}
      role="status"
      aria-live="polite"
      aria-label="Loading jbrunet.com"
    >
      <div className="site-loader-frame">
        <div className="site-loader-corner-bar" aria-hidden="true">
          <span>CAN · FIS 6100596</span>
          <span className="site-loader-status">START GATE</span>
        </div>

        <div className="site-loader-center">
          <BrandLogoMark
            variant="splash"
            showWordmark
            ariaLabel="J. Brunet alpine ski gate logo"
          />
        </div>

        <div className="site-loader-corner-bar is-bottom" aria-hidden="true">
          <span>+</span>
          <span className="site-loader-sector">MONT GARCEAU, QC</span>
          <span>+</span>
        </div>
      </div>
    </div>
  );
}
