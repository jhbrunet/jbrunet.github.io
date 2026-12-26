'use client';

import { useEffect } from 'react';
import { COURSE_GATE_STATUSES } from '@/data/siteChromeData';
import { publishRunTelemetry, useRunStore } from '@/data/runStore';
import { playFinishBeam, playGateSlap, playSplitTick } from '@/lib/alpineAudio';
import { isEditableTarget } from '@/lib/keyboardGuards';

const HEADER_OFFSET = 84;
const GATE_ORDER = COURSE_GATE_STATUSES.map((g) => g.gate);
const RUN_SECONDS = COURSE_GATE_STATUSES[COURSE_GATE_STATUSES.length - 1].splitTargetSeconds;
const gateHash = (gate: string) => (gate === '00' ? '#start-gate' : `#gate-${gate}`);

interface Glide {
  scrollTo: (target: HTMLElement, opts: { offset: number; immediate?: boolean }) => void;
  raf: (time: number) => void;
  start: () => void;
  stop: () => void;
  destroy: () => void;
}

/** Everything on the home page that has to listen: scroll position, gate jumps and the 0–8 keys. Renders nothing. */
export function CourseRuntime() {
  useEffect(() => {
    const course = document.getElementById('course-gates');
    if (!course) return undefined;
    const gates = Array.from(course.querySelectorAll<HTMLElement>('[data-gate-id]'));
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const store = useRunStore.getState;
    let gone = false;
    let glide: Glide | null = null;
    let glideRaf = 0;

    // Browsers send at most one scroll event per frame, so this needs no throttle of its own.
    const read = () => {
      const vh = window.innerHeight || 900;
      const rect = course.getBoundingClientRect();
      const from = vh * 0.62;
      const span = Math.max(1, rect.height - vh * 0.26);
      const progress = Math.min(1, Math.max(0, (from - rect.top) / span));
      publishRunTelemetry(progress, progress * RUN_SECONDS);

      let gate = '00';
      for (const el of gates) {
        if (el.getBoundingClientRect().top > vh * 0.56) break;
        gate = el.dataset.gateId ?? gate;
      }
      const { activeGate, setActiveGate, soundEnabled } = store();
      if (gate === activeGate) return;
      setActiveGate(gate);
      if (gate === '00') return;
      if (gate === '08') playFinishBeam(soundEnabled);
      else playGateSlap(soundEnabled, Number(gate) % 2 === 1);
    };

    const go = (hash: string, immediate = false) => {
      let target: HTMLElement | null = null;
      try {
        target = document.querySelector<HTMLElement>(hash);
      } catch {
        return;
      }
      if (!target) return;
      document.documentElement.classList.remove('is-drawer-locked');
      document.body.classList.remove('is-drawer-locked');
      if (glide) {
        glide.start();
        glide.scrollTo(target, { offset: -HEADER_OFFSET, immediate });
        return;
      }
      window.scrollTo({
        top: Math.max(0, target.getBoundingClientRect().top + window.scrollY - HEADER_OFFSET),
        behavior: immediate || reduced.matches ? 'auto' : 'smooth',
      });
    };
    const onGo = (event: Event) => go((event as CustomEvent<string>).detail);

    const onKey = (event: KeyboardEvent) => {
      const { shortcutsEnabled, activeGate, soundEnabled } = store();
      if (!shortcutsEnabled || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isEditableTarget(event.target)) return;
      const at = Math.max(0, GATE_ORDER.indexOf(activeGate));
      let next: string | undefined;
      if (/^[0-8]$/.test(event.key)) next = `0${event.key}`;
      else if (event.key === ']') next = GATE_ORDER[Math.min(GATE_ORDER.length - 1, at + 1)];
      else if (event.key === '[') next = GATE_ORDER[Math.max(0, at - 1)];
      if (!next) return;
      playSplitTick(soundEnabled);
      go(gateHash(next));
      // Tab carries on from the season just reached, not from wherever the page was before.
      const season = document.getElementById(`gate-${next}`);
      season?.setAttribute('tabindex', '-1');
      season?.focus({ preventScroll: true });
    };

    // Smooth wheel scrolling: fine pointers on wide screens only, fetched once someone scrolls.
    const wake = ['wheel', 'keydown', 'run:scroll-to'] as const;
    const wakeGlide = async () => {
      wake.forEach((type) => window.removeEventListener(type, wakeGlide));
      if (
        gone ||
        reduced.matches ||
        window.innerWidth < 960 ||
        !window.matchMedia('(pointer: fine)').matches
      ) {
        return;
      }
      const { default: Lenis } = await import('lenis');
      if (gone) return;
      const next: Glide = new Lenis({
        duration: 1,
        easing: (t: number) => 1 - Math.pow(1 - t, 3),
        smoothWheel: true,
      });
      glide = next;
      if (store().mobileNavOpen) next.stop();
      const tick = (time: number) => {
        next.raf(time);
        glideRaf = requestAnimationFrame(tick);
      };
      glideRaf = requestAnimationFrame(tick);
    };
    const unsubscribe = useRunStore.subscribe((state, before) => {
      if (state.mobileNavOpen === before.mobileNavOpen) return;
      if (state.mobileNavOpen) glide?.stop();
      else glide?.start();
    });

    window.addEventListener('scroll', read, { passive: true });
    window.addEventListener('resize', read, { passive: true });
    window.addEventListener('run:scroll-to', onGo);
    window.addEventListener('keydown', onKey);
    wake.forEach((type) => window.addEventListener(type, wakeGlide, { passive: true }));
    if (window.location.hash.length > 1) {
      requestAnimationFrame(() => go(window.location.hash, true));
    } else if (window.scrollY > 10) {
      read();
    }

    return () => {
      gone = true;
      cancelAnimationFrame(glideRaf);
      glide?.destroy();
      unsubscribe();
      window.removeEventListener('scroll', read);
      window.removeEventListener('resize', read);
      window.removeEventListener('run:scroll-to', onGo);
      window.removeEventListener('keydown', onKey);
      wake.forEach((type) => window.removeEventListener(type, wakeGlide));
    };
  }, []);

  return null;
}

export function ShortcutsToggle({ on, off }: { on: string; off: string }) {
  const enabled = useRunStore((s) => s.shortcutsEnabled);
  const toggle = useRunStore((s) => s.toggleShortcuts);
  return (
    <button
      type="button"
      className="contact-keys"
      data-shortcuts-toggle="true"
      aria-pressed={enabled}
      onClick={() => toggle()}
    >
      {enabled ? on : off}
    </button>
  );
}
