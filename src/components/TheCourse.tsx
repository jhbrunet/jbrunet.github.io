'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  COMEBACK_LOG_2026,
  COURSE_COPY,
  COURSE_TOTAL_RUN_SECONDS,
  DLS_SEASONS,
} from '@/data/careerData';
import {
  getMediaSlot,
  MOTION_CLIPS,
  type MediaSlotId,
} from '@/data/mediaManifest';
import {
  formatRunClock,
  publishCarveVelocity,
  publishRunTelemetry,
  subscribeRunTelemetry,
  useRunStore,
  type Locale,
} from '@/data/runStore';
import {
  BIB_IDENTITY,
  COURSE_GATE_STATUSES,
  HERO_COPY,
  RUN_EXPERIENCE_COPY,
} from '@/data/siteChromeData';
import {
  playFinishBeam,
  playGateSlap,
  playLatchClick,
  playSplitTick,
  playStartWand,
} from '@/lib/alpineAudio';
import { isEditableTarget } from '@/lib/keyboardGuards';
import { formatDecimal } from '@/lib/formatLocale';
import { CourseGateConnector } from './CourseGateConnector';
import { CourseTelemetryDeck } from './CourseTelemetryDeck';
import { GATE_08_EDITORIAL } from './homeEditorialData';

const SplitCurveD3 = dynamic(
  () => import('./SplitCurveD3').then((m) => m.SplitCurveD3)
);
const TelemetryContextBay = dynamic(
  () => import('./TelemetryContextBay').then((m) => m.TelemetryContextBay)
);

interface LenisLike {
  scrollTo: (
    target: HTMLElement | number,
    opts?: { offset?: number; immediate?: boolean }
  ) => void;
  start: () => void;
  stop: () => void;
  raf: (t: number) => void;
  on: (event: string, cb: () => void) => void;
  destroy: () => void;
}

function renderWithNorAmNowrap(text: string) {
  const parts = text.split(/(Nor-Am)/g);
  return parts.map((part, idx) =>
    part === 'Nor-Am' ? (
      <span key={`${part}-${idx}`} className="nowrap">
        {part}
      </span>
    ) : (
      <span key={`${part}-${idx}`}>{part}</span>
    )
  );
}

interface GateMediaFigureProps {
  slotId: MediaSlotId;
  ratioClass: 'ratio-3-2' | 'ratio-16-9' | 'ratio-1-1';
  locale: Locale;
  reducedMotion: boolean;
  engaged: boolean;
  placeholderLabel: string;
  useMotionLoop?: boolean;
}

function GateMediaFigure({
  slotId,
  ratioClass,
  locale,
  reducedMotion,
  engaged,
  placeholderLabel,
  useMotionLoop = false,
}: GateMediaFigureProps) {
  const slot = getMediaSlot(slotId);
  const ambientClip = useMotionLoop && !reducedMotion ? MOTION_CLIPS[0] : null;
  const figRef = useRef<HTMLElement | null>(null);
  const [videoReady, setVideoReady] = useState(false);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const hasVideo = Boolean(ambientClip || (slot.mediaType === 'video' && slot.src));

  useEffect(() => {
    if (!engaged || !hasVideo || reducedMotion) return;
    const el = figRef.current;
    if (!el || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVideoReady(true);
          observer.disconnect();
        }
      },
      { rootMargin: '240px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [engaged, hasVideo, reducedMotion]);

  if (slot.available && (slot.webpSrc || slot.src)) {
    const posterImageSrc =
      slot.webpSrc ?? ambientClip?.posterSrc ?? slot.posterSrc ?? slot.src ?? '';
    return (
      <figure
        ref={figRef}
        className={`gate-media-placeholder ${ratioClass} has-media`}
        aria-label={slot.caption[locale]}
        data-parallax-frame
      >
        <picture className="media-slot-picture">
          {slot.avifSrc && (
            <source srcSet={slot.avifSrc} type="image/avif" />
          )}
          <img
            src={posterImageSrc}
            alt={slot.alt[locale]}
            width={slot.width}
            height={slot.height}
            loading="lazy"
            decoding="async"
            className={`media-slot-img pos-${slotId} pos-${slot.objectPosition}`}
          />
        </picture>
        {ambientClip && videoReady && !reducedMotion && (
          <video
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
            poster={slot.webpSrc ?? ambientClip.posterSrc}
            width={slot.width}
            height={slot.height}
            aria-label={slot.alt[locale]}
            onPlaying={() => setVideoPlaying(true)}
            className={`media-slot-video ${videoPlaying ? 'is-playing' : ''}`}
          >
            <source src={ambientClip.src} type="video/mp4" />
          </video>
        )}
        {!ambientClip && slot.mediaType === 'video' && slot.src && videoReady && !reducedMotion && (
          <video
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
            poster={slot.posterSrc ?? undefined}
            width={slot.width}
            height={slot.height}
            aria-label={slot.alt[locale]}
            onPlaying={() => setVideoPlaying(true)}
            className={`media-slot-video ${videoPlaying ? 'is-playing' : ''}`}
          >
            <source src={slot.src} type="video/mp4" />
          </video>
        )}
        <figcaption className="media-slot-caption">
          {slot.caption[locale]}
        </figcaption>
      </figure>
    );
  }

  return (
    <figure
      className={`gate-media-placeholder ${ratioClass}`}
      aria-label={placeholderLabel}
    >
      <div className="placeholder-crosshair" aria-hidden="true" />
      <figcaption className="placeholder-tag">{placeholderLabel}</figcaption>
    </figure>
  );
}

interface TheCourseProps {
  routeLocale?: Locale;
}

export function TheCourse({ routeLocale }: TheCourseProps = {}) {
  // Atomic Zustand selectors — scrolling NEVER re-renders TheCourse!
  const storeLocale = useRunStore((s) => s.locale);
  const locale: Locale = routeLocale ?? storeLocale;
  const activeGate = useRunStore((s) => s.activeGate);
  const mobileNavOpen = useRunStore((s) => s.mobileNavOpen);
  const mobileCurveOpen = useRunStore((s) => s.mobileCurveOpen);
  const soundEnabled = useRunStore((s) => s.soundEnabled);
  const shortcutsEnabled = useRunStore((s) => s.shortcutsEnabled);
  const visitedGates = useRunStore((s) => s.visitedGates);
  const runFinishSec = useRunStore((s) => s.runFinishSec);
  const hoveredDlsSeason = useRunStore((s) => s.hoveredDlsSeason);
  const setActiveGate = useRunStore((s) => s.setActiveGate);
  const setMobileCurveOpen = useRunStore((s) => s.setMobileCurveOpen);
  const toggleSound = useRunStore((s) => s.toggleSound);
  const toggleShortcuts = useRunStore((s) => s.toggleShortcuts);
  const markGateVisited = useRunStore((s) => s.markGateVisited);
  const recordRunStart = useRunStore((s) => s.recordRunStart);
  const recordRunFinish = useRunStore((s) => s.recordRunFinish);
  const resetCourseRun = useRunStore((s) => s.resetCourseRun);
  const setHoveredDlsSeason = useRunStore((s) => s.setHoveredDlsSeason);

  const courseRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLElement | null>(null);
  const lenisRef = useRef<LenisLike | null>(null);
  const pbCounterRef = useRef<HTMLDivElement | null>(null);
  const gapCounterRef = useRef<HTMLDivElement | null>(null);
  const floatClockRef = useRef<HTMLSpanElement | null>(null);
  const floatCurveBtnRef = useRef<HTMLButtonElement | null>(null);
  const pbChimedRef = useRef<boolean>(false);
  const finishChimedRef = useRef<boolean>(false);
  const rerunningRef = useRef<boolean>(false);
  const rerunTimerRef = useRef<number | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [courseEngaged, setCourseEngaged] = useState(false);
  const [pastStage, setPastStage] = useState(false);
  const [footerInView, setFooterInView] = useState(false);
  const pastStageRef = useRef(false);
  const footerInViewRef = useRef(false);
  const [inspectedGate, setInspectedGate] = useState<string | null>(null);

  const syncDockVisibility = useCallback(() => {
    const stageRect = stageRef.current?.getBoundingClientRect();
    const nextPast = Boolean(
      stageRect && stageRect.bottom <= 0 && window.scrollY > 120
    );
    const footerEl = document.querySelector('[data-site-legal-footer="true"]');
    const footerRect = footerEl?.getBoundingClientRect();
    const nextFooter = Boolean(
      footerRect && footerRect.top <= (window.innerHeight || 900) + 80
    );
    if (nextPast !== pastStageRef.current) {
      pastStageRef.current = nextPast;
      setPastStage(nextPast);
    }
    if (nextFooter !== footerInViewRef.current) {
      footerInViewRef.current = nextFooter;
      setFooterInView(nextFooter);
    }
  }, []);

  const copy = COURSE_COPY[locale];
  const heroCopy = HERO_COPY[locale];
  const runCopy = RUN_EXPERIENCE_COPY[locale];
  const g08Editorial = GATE_08_EDITORIAL[locale];

  const effectiveGate = inspectedGate ?? activeGate;
  const activeGateStatus =
    COURSE_GATE_STATUSES.find((g) => g.gate === effectiveGate) ??
    COURSE_GATE_STATUSES[0];
  const floatDockVisible =
    pastStage && !footerInView && !mobileNavOpen && !mobileCurveOpen;

  useEffect(() => {
    return subscribeRunTelemetry(({ elapsedSeconds }) => {
      if (floatClockRef.current) {
        floatClockRef.current.textContent = formatRunClock(elapsedSeconds);
      }
    });
  }, []);

  // Show floating frosted scrubber pill once past Telemetry Stage; auto-hide over Law 25 footer
  useEffect(() => {
    syncDockVisibility();
    if (!('IntersectionObserver' in window)) return;
    const stageEl = stageRef.current;
    const footerEl = document.querySelector('[data-site-legal-footer="true"]');

    const stageObserver = stageEl
      ? new IntersectionObserver(
          (entries) => {
            const entry = entries[0];
            if (!entry) return;
            const nextPast =
              !entry.isIntersecting &&
              entry.boundingClientRect.bottom <= 0 &&
              window.scrollY > 120;
            if (nextPast !== pastStageRef.current) {
              pastStageRef.current = nextPast;
              setPastStage(nextPast);
            }
          },
          { threshold: 0 }
        )
      : null;

    if (stageEl && stageObserver) {
      stageObserver.observe(stageEl);
    }

    const footerObserver = footerEl
      ? new IntersectionObserver(
          (entries) => {
            const nextFooter = entries.some((e) => e.isIntersecting);
            if (nextFooter !== footerInViewRef.current) {
              footerInViewRef.current = nextFooter;
              setFooterInView(nextFooter);
            }
          },
          { rootMargin: '0px 0px 80px 0px', threshold: 0 }
        )
      : null;

    if (footerEl && footerObserver) {
      footerObserver.observe(footerEl);
    }

    return () => {
      stageObserver?.disconnect();
      footerObserver?.disconnect();
    };
  }, [syncDockVisibility]);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const isReduced = mediaQuery.matches;
    if (isReduced) {
      setReducedMotion(true);
    }

    const onMediaChange = (e: MediaQueryListEvent) => {
      setReducedMotion(e.matches);
    };
    mediaQuery.addEventListener('change', onMediaChange);

    const onGateActivated = (id: string) => {
      if (rerunningRef.current) return;
      setInspectedGate(null);
      setActiveGate(id);
      markGateVisited(id);
      if (id === '01') {
        recordRunStart();
      }
      if (id === '07' && !pbChimedRef.current) {
        pbChimedRef.current = true;
        playFinishBeam(useRunStore.getState().soundEnabled);
      }
      if (id === '08') {
        recordRunFinish();
        if (!finishChimedRef.current) {
          finishChimedRef.current = true;
          playFinishBeam(useRunStore.getState().soundEnabled);
        }
      }
    };

    if (isReduced) {
      setCourseEngaged(true);
      publishRunTelemetry(1, COURSE_TOTAL_RUN_SECONDS, 0);

      const gateNodes = Array.from(
        document.querySelectorAll<HTMLElement>('[data-gate-id]')
      );
      const startNode = document.getElementById('start-gate');
      const observed = startNode ? [startNode, ...gateNodes] : gateNodes;

      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const id = entry.target.getAttribute('data-gate-id');
            if (id) {
              onGateActivated(id);
            } else if (entry.target.id === 'start-gate') {
              setActiveGate('00');
              publishRunTelemetry(0, 0, 0);
            }
          }
        },
        { rootMargin: '-40% 0px -45% 0px', threshold: 0 }
      );

      observed.forEach((node) => observer.observe(node));

      const handleReducedScrollTo = (ev: Event) => {
        const href = (ev as CustomEvent<string>).detail;
        const targetEl = document.querySelector(href);
        if (targetEl) {
          document.documentElement.classList.remove('is-drawer-locked');
          document.body.classList.remove('is-drawer-locked');
          targetEl.scrollIntoView({ behavior: 'auto', block: 'start' });
        }
      };
      window.addEventListener('run:scroll-to', handleReducedScrollTo);
      window.addEventListener('scroll', syncDockVisibility, { passive: true });
      syncDockVisibility();

      if (window.location.hash && window.location.hash.startsWith('#')) {
        const initialTarget = document.querySelector(window.location.hash);
        if (initialTarget) {
          requestAnimationFrame(() => {
            initialTarget.scrollIntoView({ behavior: 'auto', block: 'start' });
          });
        }
      }

      return () => {
        mediaQuery.removeEventListener('change', onMediaChange);
        observer.disconnect();
        window.removeEventListener('run:scroll-to', handleReducedScrollTo);
        window.removeEventListener('scroll', syncDockVisibility);
      };
    }

    // Defer GSAP, ScrollTrigger, and desktop Lenis until interaction/scroll
    const isFinePointer =
      window.matchMedia('(pointer: fine)').matches && window.innerWidth >= 960;
    let cancelled = false;
    let triggerUpdate: (() => void) | null = null;
    let cleanupAnimations: (() => void) | null = null;

    const scrollToSelector = (href: string, immediate = false) => {
      const targetEl = document.querySelector<HTMLElement>(href);
      if (!targetEl) return;
      document.documentElement.classList.remove('is-drawer-locked');
      document.body.classList.remove('is-drawer-locked');
      lenisRef.current?.start();
      const offset = -84;
      if (lenisRef.current) {
        lenisRef.current.scrollTo(targetEl, { offset, immediate });
      } else {
        const top = Math.max(
          0,
          targetEl.getBoundingClientRect().top + window.scrollY + offset
        );
        window.scrollTo({
          top,
          behavior: immediate ? 'auto' : 'smooth',
        });
      }
    };

    const handleScrollTo = (ev: Event) => {
      const href = (ev as CustomEvent<string>).detail;
      scrollToSelector(href, false);
    };
    window.addEventListener('run:scroll-to', handleScrollTo);

    // Synchronous native scroll telemetry & real-time Edge-Load velocity bridge (zero React renders)
    let lastScrollY = window.scrollY;
    let lastScrollTs = performance.now();
    let smoothedVelocity = 0;
    let velocityDecayTimer: number | null = null;

    const scheduleVelocityDecay = () => {
      if (velocityDecayTimer !== null) {
        window.clearTimeout(velocityDecayTimer);
      }
      velocityDecayTimer = window.setTimeout(() => {
        smoothedVelocity *= 0.42;
        if (smoothedVelocity < 0.04) {
          smoothedVelocity = 0;
          publishCarveVelocity(0);
          velocityDecayTimer = null;
        } else {
          publishCarveVelocity(smoothedVelocity);
          scheduleVelocityDecay();
        }
      }, 85);
    };

    const syncActiveGateFromScroll = () => {
      if (rerunningRef.current) return;
      if (window.scrollY <= 120) {
        if (useRunStore.getState().activeGate !== '00') {
          setActiveGate('00');
        }
        return;
      }
      const gateEls = document.querySelectorAll<HTMLElement>('[data-gate-id]');
      const markerY = (window.innerHeight || 900) * 0.56;
      let matchedId: string | null = null;
      for (let i = 0; i < gateEls.length; i += 1) {
        const el = gateEls[i];
        const rect = el.getBoundingClientRect();
        if (rect.top <= markerY) {
          matchedId = el.dataset.gateId ?? null;
          if (rect.bottom >= markerY) break;
        }
      }
      if (matchedId && matchedId !== useRunStore.getState().activeGate) {
        onGateActivated(matchedId);
      }
    };

    const onNativeScroll = () => {
      const now = performance.now();
      const dy = Math.abs(window.scrollY - lastScrollY);
      const dt = Math.max(8, now - lastScrollTs);
      const rawSpeed = Math.min(1, (dy / dt) * 0.42);
      smoothedVelocity = Math.max(rawSpeed, smoothedVelocity * 0.72);
      lastScrollY = window.scrollY;
      lastScrollTs = now;

      const el = courseRef.current;
      if (el) {
        const rect = el.getBoundingClientRect();
        const vh = window.innerHeight || 900;
        const startPx = rect.top - vh * 0.62;
        const endPx = rect.bottom - vh * 0.88;
        const span = Math.max(1, endPx - startPx);
        const progress = Math.min(1, Math.max(0, -startPx / span));
        publishRunTelemetry(
          progress,
          progress * COURSE_TOTAL_RUN_SECONDS,
          smoothedVelocity
        );
      }
      scheduleVelocityDecay();
      syncDockVisibility();
      syncActiveGateFromScroll();
      triggerUpdate?.();
    };
    window.addEventListener('scroll', onNativeScroll, { passive: true });
    let mountSyncRaf: number | null = null;
    if (window.scrollY > 10) {
      onNativeScroll();
      mountSyncRaf = requestAnimationFrame(onNativeScroll);
    }

    if (window.location.hash && window.location.hash.startsWith('#')) {
      requestAnimationFrame(() => {
        scrollToSelector(window.location.hash, true);
      });
    }

    const initScrollPhysics = async () => {
      const [gsapMod, stMod, lenisMod] = await Promise.all([
        import('gsap'),
        import('gsap/ScrollTrigger'),
        isFinePointer ? import('lenis') : Promise.resolve(null),
      ]);
      if (cancelled) return;

      const gsap = gsapMod.default;
      const ScrollTrigger = stMod.ScrollTrigger;
      gsap.registerPlugin(ScrollTrigger);
      triggerUpdate = () => ScrollTrigger.update();

      let lenis: LenisLike | null = null;
      let onTick: ((time: number) => void) | null = null;

      if (lenisMod) {
        const LenisCtor = lenisMod.default;
        const inst = new LenisCtor({
          duration: 1.0,
          easing: (t: number) => 1 - Math.pow(1 - t, 3),
          smoothWheel: true,
        }) as LenisLike;
        lenis = inst;
        lenisRef.current = inst;
        inst.on('scroll', ScrollTrigger.update);
        onTick = (time: number) => {
          inst.raf(time * 1000);
        };
        gsap.ticker.add(onTick);
        gsap.ticker.lagSmoothing(0);
      }

      const ctx = gsap.context(() => {
        ScrollTrigger.create({
          trigger: courseRef.current,
          start: 'top 62%',
          end: 'bottom 88%',
          scrub: true,
          onUpdate: (self) => {
            publishRunTelemetry(
              self.progress,
              self.progress * COURSE_TOTAL_RUN_SECONDS
            );
          },
        });

        const startGateEl = document.getElementById('start-gate');
        if (startGateEl) {
          ScrollTrigger.create({
            trigger: startGateEl,
            start: 'top bottom',
            end: 'bottom 52%',
            onEnter: () => {
              rerunningRef.current = false;
              setActiveGate('00');
            },
            onEnterBack: () => {
              rerunningRef.current = false;
              setActiveGate('00');
            },
          });
        }

        const gateEls = gsap.utils.toArray<HTMLElement>('[data-gate-id]');
        gateEls.forEach((el) => {
          const id = el.dataset.gateId;
          if (!id) return;
          ScrollTrigger.create({
            trigger: el,
            start: 'top 56%',
            end: 'bottom 52%',
            onEnter: () => onGateActivated(id),
            onEnterBack: () => onGateActivated(id),
          });
        });

        const connectors = gsap.utils.toArray<HTMLElement>('[data-connector]');
        connectors.forEach((conn) => {
          const arc = conn.querySelector<SVGPathElement>('[data-scrub-arc]');
          const puck = conn.querySelector<SVGPolygonElement>('[data-edge-puck]');
          const markers = conn.querySelectorAll<HTMLElement>('[data-gate-marker]');
          const isOdd = conn.classList.contains('is-side-right');

          if (arc) {
            const arcTotalLen = arc.getTotalLength();
            gsap.fromTo(
              arc,
              { strokeDashoffset: 102 },
              {
                strokeDashoffset: 0,
                ease: 'none',
                scrollTrigger: {
                  trigger: conn,
                  start: 'top 78%',
                  end: 'bottom 42%',
                  scrub: 0.25,
                  onUpdate: (self) => {
                    if (!puck || arcTotalLen <= 0) return;
                    const pt = arc.getPointAtLength(self.progress * arcTotalLen);
                    puck.setAttribute(
                      'transform',
                      `translate(${pt.x.toFixed(2)} ${pt.y.toFixed(2)})`
                    );
                    puck.classList.toggle(
                      'is-carving',
                      self.progress > 0.03 && self.progress < 0.97
                    );
                  },
                },
              }
            );
          }

          if (markers.length > 0) {
            ScrollTrigger.create({
              trigger: conn,
              start: 'top 62%',
              onEnter: () => {
                if (!rerunningRef.current) {
                  playGateSlap(useRunStore.getState().soundEnabled, isOdd);
                }
                gsap.fromTo(
                  markers,
                  { rotate: 0, transformOrigin: 'bottom center' },
                  {
                    keyframes: [
                      { rotate: isOdd ? 15 : -15, duration: 0.13, ease: 'power2.out' },
                      { rotate: isOdd ? -5.5 : 5.5, duration: 0.17, ease: 'power2.inOut' },
                      { rotate: isOdd ? 1.8 : -1.8, duration: 0.14, ease: 'power1.inOut' },
                      { rotate: 0, duration: 0.16, ease: 'power2.out' },
                    ],
                    overwrite: 'auto',
                  }
                );
              },
            });
          }
        });

        if (isFinePointer && window.innerWidth >= 960) {
          const mediaFrames = gsap.utils.toArray<HTMLElement>(
            '[data-parallax-frame]'
          );
          mediaFrames.forEach((frame) => {
            const mediaEl = frame.querySelector<HTMLElement>(
              '.media-slot-img, .media-slot-video'
            );
            if (!mediaEl) return;
            gsap.fromTo(
              mediaEl,
              { scale: 1.07, yPercent: -3.5 },
              {
                scale: 1.07,
                yPercent: 3.5,
                ease: 'none',
                scrollTrigger: {
                  trigger: frame,
                  start: 'top bottom',
                  end: 'bottom top',
                  scrub: true,
                },
              }
            );
          });
        }

        if (gapCounterRef.current) {
          const gapObj = { val: 0 };
          ScrollTrigger.create({
            trigger: gapCounterRef.current,
            start: 'top 82%',
            once: true,
            onEnter: () => {
              const unit = useRunStore.getState().locale === 'fr' ? 'MOIS' : 'MO';
              gsap.to(gapObj, {
                val: 9,
                duration: 0.72,
                ease: 'power2.out',
                onUpdate: () => {
                  if (gapCounterRef.current) {
                    gapCounterRef.current.textContent = `${Math.round(gapObj.val)} ${unit}`;
                  }
                },
                onComplete: () => {
                  if (gapCounterRef.current) {
                    const finalUnit =
                      useRunStore.getState().locale === 'fr' ? 'MOIS' : 'MO';
                    gapCounterRef.current.textContent = `9 ${finalUnit}`;
                  }
                },
              });
            },
          });
        }

        if (pbCounterRef.current) {
          const counterObj = { val: 46.35 };
          ScrollTrigger.create({
            trigger: pbCounterRef.current,
            start: 'top 80%',
            once: true,
            onEnter: () => {
              const activeLocale: Locale =
                routeLocale ?? useRunStore.getState().locale;
              gsap.to(counterObj, {
                val: 34.95,
                duration: 0.95,
                ease: 'power3.out',
                onUpdate: () => {
                  if (pbCounterRef.current) {
                    pbCounterRef.current.textContent = formatDecimal(
                      counterObj.val,
                      activeLocale,
                      2
                    );
                  }
                },
                onComplete: () => {
                  if (pbCounterRef.current) {
                    pbCounterRef.current.textContent =
                      activeLocale === 'fr' ? '34,95' : '34.95';
                    pbCounterRef.current.classList.add('is-pb-locked');
                  }
                },
              });
            },
          });
        }
      }, courseRef);

      syncActiveGateFromScroll();

      cleanupAnimations = () => {
        triggerUpdate = null;
        ctx.revert();
        if (onTick) gsap.ticker.remove(onTick);
        lenis?.destroy();
        lenisRef.current = null;
      };
    };

    let physicsStarted = false;
    const detachTriggers = () => {
      window.removeEventListener('scroll', startPhysicsOnce);
      window.removeEventListener('wheel', startPhysicsOnce);
      window.removeEventListener('touchstart', startPhysicsOnce);
      window.removeEventListener('keydown', startPhysicsOnce);
      window.removeEventListener('run:scroll-to', startPhysicsOnce);
    };
    const startPhysicsOnce = () => {
      if (physicsStarted || cancelled) return;
      physicsStarted = true;
      detachTriggers();
      setCourseEngaged(true);
      void initScrollPhysics();
    };

    if (
      window.scrollY > 10 ||
      (window.location.hash && window.location.hash.startsWith('#'))
    ) {
      startPhysicsOnce();
    } else {
      window.addEventListener('scroll', startPhysicsOnce, {
        passive: true,
        once: true,
      });
      window.addEventListener('wheel', startPhysicsOnce, {
        passive: true,
        once: true,
      });
      window.addEventListener('touchstart', startPhysicsOnce, {
        passive: true,
        once: true,
      });
      window.addEventListener('keydown', startPhysicsOnce, {
        passive: true,
        once: true,
      });
      window.addEventListener('run:scroll-to', startPhysicsOnce, { once: true });
    }

    return () => {
      cancelled = true;
      detachTriggers();
      if (mountSyncRaf !== null) cancelAnimationFrame(mountSyncRaf);
      if (velocityDecayTimer !== null) window.clearTimeout(velocityDecayTimer);
      if (rerunTimerRef.current !== null) window.clearTimeout(rerunTimerRef.current);
      mediaQuery.removeEventListener('change', onMediaChange);
      window.removeEventListener('run:scroll-to', handleScrollTo);
      window.removeEventListener('scroll', onNativeScroll);
      cleanupAnimations?.();
    };
  }, [setActiveGate, markGateVisited, recordRunStart, recordRunFinish, syncDockVisibility]);

  // Keyboard Race Controls: press 0–8 to carve straight to a gate, or [ / ] to step gate-by-gate
  useEffect(() => {
    const gateOrder = ['00', '01', '02', '03', '04', '05', '06', '07', '08'];
    const onKeyDown = (e: KeyboardEvent) => {
      if (!useRunStore.getState().shortcutsEnabled) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;

      let nextGate: string | null = null;
      if (e.key >= '0' && e.key <= '8') {
        nextGate = `0${e.key}`;
      } else if (e.key === ']') {
        const curIdx = gateOrder.indexOf(useRunStore.getState().activeGate);
        nextGate =
          gateOrder[Math.min(gateOrder.length - 1, Math.max(0, curIdx) + 1)];
      } else if (e.key === '[') {
        const curIdx = gateOrder.indexOf(useRunStore.getState().activeGate);
        nextGate = gateOrder[Math.max(0, (curIdx < 0 ? 0 : curIdx) - 1)];
      }

      if (nextGate) {
        const hash = nextGate === '00' ? '#start-gate' : `#gate-${nextGate}`;
        playSplitTick(useRunStore.getState().soundEnabled);
        window.dispatchEvent(new CustomEvent('run:scroll-to', { detail: hash }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!lenisRef.current) return;
    if (mobileNavOpen) {
      lenisRef.current.stop();
    } else {
      lenisRef.current.start();
    }
  }, [mobileNavOpen]);

  useEffect(() => {
    if (!mobileCurveOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileCurveOpen(false);
        requestAnimationFrame(() => floatCurveBtnRef.current?.focus());
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileCurveOpen, setMobileCurveOpen]);

  const handleQuickJump = (gateId: string) => {
    setInspectedGate(null);
    setMobileCurveOpen(false);
    const hash = gateId === '00' ? '#start-gate' : `#gate-${gateId}`;
    playSplitTick(useRunStore.getState().soundEnabled);
    window.dispatchEvent(new CustomEvent('run:scroll-to', { detail: hash }));
  };

  const handleInspectGate = (gateId: string) => {
    setInspectedGate(gateId);
    playSplitTick(useRunStore.getState().soundEnabled);
  };

  const handleStepGate = (delta: -1 | 1) => {
    const gateOrder = ['00', '01', '02', '03', '04', '05', '06', '07', '08'];
    const curIdx = gateOrder.indexOf(effectiveGate);
    const nextIdx = Math.min(gateOrder.length - 1, Math.max(0, (curIdx < 0 ? 0 : curIdx) + delta));
    handleQuickJump(gateOrder[nextIdx]);
  };

  const handleRerunCourse = () => {
    rerunningRef.current = true;
    if (rerunTimerRef.current !== null) {
      window.clearTimeout(rerunTimerRef.current);
    }
    pbChimedRef.current = false;
    finishChimedRef.current = false;
    setInspectedGate(null);
    resetCourseRun();
    playStartWand(useRunStore.getState().soundEnabled);
    window.dispatchEvent(
      new CustomEvent('run:scroll-to', { detail: '#start-gate' })
    );
    rerunTimerRef.current = window.setTimeout(() => {
      rerunningRef.current = false;
      rerunTimerRef.current = null;
    }, 1250);
  };

  const finishPaceLabel =
    runFinishSec !== null && runFinishSec < 9
      ? runCopy.paceDownhill
      : runFinishSec !== null && runFinishSec <= 28
      ? runCopy.paceRace
      : runCopy.paceInspect;

  const jumpGateLabel =
    effectiveGate === '00'
      ? locale === 'fr'
        ? 'ALLER À LA PORTE 01 ↓'
        : 'JUMP TO GATE 01 ↓'
      : locale === 'fr'
      ? `ALLER À LA PORTE ${effectiveGate} ↓`
      : `JUMP TO GATE ${effectiveGate} ↓`;

  return (
    <section
      id="course-gates"
      ref={courseRef}
      className="course-section"
      aria-label={copy.boardTitle}
    >
      {/* Slide-Over Frosted Telemetry Drawer — mounted ONLY when open, zero duplicate DOM IDs */}
      {mobileCurveOpen && (
        <>
          <button
            type="button"
            className="telemetry-drawer-backdrop"
            aria-label={heroCopy.closeLabel}
            onClick={() => {
              setMobileCurveOpen(false);
              requestAnimationFrame(() => floatCurveBtnRef.current?.focus());
            }}
          />
          <div
            id="telemetry-drawer"
            className="telemetry-drawer"
            role="dialog"
            aria-modal="true"
            aria-label={copy.boardTitle}
            data-lenis-prevent
          >
            <div className="telemetry-drawer-head">
              <div className="telemetry-drawer-title-group">
                <span className="mobile-drawer-curve-title">{copy.boardTitle}</span>
                <div className="split-legend-inline">
                  <span className="legend-item legend-gs">
                    <span className="legend-swatch-gs" aria-hidden="true" />{' '}
                    {copy.curveLegendGs}
                  </span>{' '}
                  <span className="legend-item legend-sl">
                    <span className="legend-swatch-sl" aria-hidden="true" />{' '}
                    {copy.curveLegendSl}
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="mobile-drawer-close-btn"
                onClick={() => {
                  setMobileCurveOpen(false);
                  requestAnimationFrame(() => floatCurveBtnRef.current?.focus());
                }}
              >
                {heroCopy.closeLabel} ×
              </button>
            </div>

            <div className="telemetry-drawer-body">
              <SplitCurveD3
                locale={locale}
                activeGate={effectiveGate}
                reducedMotion={reducedMotion}
                compact
                idPrefix="drawer-"
              />

              <div className="telemetry-drawer-bay">
                <TelemetryContextBay
                  activeGate={effectiveGate}
                  locale={locale}
                  reducedMotion={reducedMotion}
                  compact
                  idPrefix="drawer-"
                />
              </div>

              <div className="mobile-curve-scrubber">
                <p className="mobile-drawer-scrubber-label">
                  {heroCopy.scrubberTitle}
                </p>
                <div className="mobile-scrubber-grid">
                  {COURSE_GATE_STATUSES.slice(1).map((g) => (
                    <button
                      key={g.gate}
                      type="button"
                      className={`mobile-scrubber-chip ${
                        effectiveGate === g.gate ? 'is-active' : ''
                      }`}
                      onClick={() => handleQuickJump(g.gate)}
                    >
                      <span className="scrubber-chip-num tabular-nums">G{g.gate}</span>{' '}
                      <span className="scrubber-chip-sub">
                        {g.mobileShort[locale].replace(/^[GP]\d{2}\s*·\s*/, '')}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="telemetry-drawer-actions">
                <button
                  type="button"
                  className={`rail-sfx-btn ${soundEnabled ? 'is-sound-on' : ''}`}
                  aria-pressed={soundEnabled}
                  onClick={() => {
                    const next = toggleSound();
                    if (next) playStartWand(true);
                  }}
                >
                  <span className="audio-dot" aria-hidden="true" />{' '}
                  {soundEnabled ? runCopy.sfxOn : runCopy.sfxOff}
                </button>
                <button
                  type="button"
                  className={`rail-keys-btn ${shortcutsEnabled ? 'is-on' : 'is-off'}`}
                  aria-pressed={shortcutsEnabled}
                  aria-label={`${
                    shortcutsEnabled ? runCopy.keysHint : runCopy.keysOffHint
                  } — ${runCopy.keysToggleAria}`}
                  onClick={() => toggleShortcuts()}
                >
                  {shortcutsEnabled ? runCopy.keysHint : runCopy.keysOffHint}
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Floating Frosted Bottom Scrubber Pill (visible past Stage, auto-hides over Law 25 footer) */}
      <div
        className={`course-float-dock ${floatDockVisible ? 'is-visible' : ''}`}
        aria-label={heroCopy.scrubberTitle}
        aria-hidden={!floatDockVisible}
      >
        <div className="float-dock-inner">
          <div className="float-dock-meta tabular-nums">
            <span className="float-dock-gate">
              {locale === 'fr' ? 'P' : 'G'}
              {effectiveGate}
            </span>
            <span
              ref={floatClockRef}
              className="float-dock-clock run-clock"
              aria-live="off"
            >
              00:00.00
            </span>
            <span className="float-dock-delta">{activeGateStatus.splitDelta[locale]}</span>
          </div>

          <div className="float-dock-steps">
            <button
              type="button"
              className="float-dock-step-btn"
              tabIndex={floatDockVisible ? 0 : -1}
              aria-label={locale === 'fr' ? 'Porte précédente' : 'Previous gate'}
              onClick={() => handleStepGate(-1)}
            >
              ←
            </button>
            <button
              type="button"
              className="float-dock-step-btn"
              tabIndex={floatDockVisible ? 0 : -1}
              aria-label={locale === 'fr' ? 'Porte suivante' : 'Next gate'}
              onClick={() => handleStepGate(1)}
            >
              →
            </button>
          </div>

          <button
            ref={floatCurveBtnRef}
            type="button"
            className={`float-dock-curve-btn ${mobileCurveOpen ? 'is-active' : ''}`}
            tabIndex={floatDockVisible ? 0 : -1}
            aria-pressed={mobileCurveOpen}
            aria-controls={mobileCurveOpen ? 'telemetry-drawer' : undefined}
            onClick={() => setMobileCurveOpen(!mobileCurveOpen)}
          >
            {mobileCurveOpen ? heroCopy.curveCloseLabel : heroCopy.curveLabel}
          </button>
        </div>
      </div>

      {/* FULL-WIDTH SWISS TELEMETRY BENCH + EDITORIAL MONOGRAPH CHAPTERS 01–08 */}
      <div className="course-layout">
        <div className="telemetry-stage-band">
          <aside
            ref={stageRef}
            id="course-telemetry-stage"
            className="telemetry-stage"
            aria-label={copy.boardTitle}
          >
            <CourseTelemetryDeck
              locale={locale}
              activeGate={effectiveGate}
              visitedGates={visitedGates}
              onJumpGate={handleQuickJump}
              onInspectGate={handleInspectGate}
            />

            <div className="telemetry-stage-head">
              <div className="telemetry-stage-title-wrap">
                <div id="course-heading" className="split-board-title">
                  {copy.boardTitle}
                </div>
                <div className="split-legend-inline">
                  <span className="legend-item legend-gs">
                    <span className="legend-swatch-gs" aria-hidden="true" />{' '}
                    {copy.curveLegendGs}
                  </span>{' '}
                  <span className="legend-item legend-sl">
                    <span className="legend-swatch-sl" aria-hidden="true" />{' '}
                    {copy.curveLegendSl}
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="stage-jump-btn"
                onClick={() =>
                  handleQuickJump(effectiveGate === '00' ? '01' : effectiveGate)
                }
              >
                {jumpGateLabel}
              </button>
            </div>

            <div className="telemetry-stage-grid">
              <div className="telemetry-stage-curve-pane">
                <SplitCurveD3
                  locale={locale}
                  activeGate={effectiveGate}
                  reducedMotion={reducedMotion}
                />
              </div>

              <div className="telemetry-stage-bay-pane">
                <TelemetryContextBay
                  activeGate={effectiveGate}
                  locale={locale}
                  reducedMotion={reducedMotion}
                />
              </div>
            </div>
          </aside>
        </div>

        {/* FULL-WIDTH EDITORIAL CHAPTERS 01–08 */}
        <div className="gates-track">
          <div className="connector-band-inner">
            <CourseGateConnector
              fromGate="00"
              toGate="01"
              activeGate={activeGate}
              variant="start"
              reducedMotion={reducedMotion}
            />
          </div>

          {/* GATE 01 — U12 to U16 DLS CIRCUIT */}
          <article
            id="gate-01"
            data-gate-id="01"
            className={`gate-block gate-01-ledger ${
              activeGate === '01' ? 'is-active-gate' : ''
            }`}
          >
            <header className="gate-header">
              <div className="gate-header-left">
                <span className="gate-chapter-giant" aria-hidden="true">
                  {copy.gates.g01.num}
                </span>
                <span className="gate-badge">
                  {copy.gatePrefix} {copy.gates.g01.num}
                </span>
              </div>
              <span className="gate-years">{copy.gates.g01.years}</span>
            </header>

            <div className="gate-01-split">
              <div className="gate-01-intro">
                <h2 className="gate-title">{copy.gates.g01.title}</h2>
                <p className="gate-copy">{copy.gates.g01.copy}</p>
              </div>

              <div className="gate-01-table-wrap">
                {/* Mobile Horizontal Snap-Scroll Telemetry Track */}
                <div className="mobile-snap-section">
                  <div className="mobile-snap-hint">{copy.swipeLedgerHint}</div>
                  <div className="dls-snap-track tabular-nums">
                    {DLS_SEASONS.map((s) => (
                      <div key={s.season} className="dls-snap-card">
                        <div className="dls-snap-top">
                          <span className="dls-season-yr">{s.season}</span>{' '}
                          <span className="dls-rank">{s.overallRank}</span>
                        </div>
                        <div className="dls-season-sub">{s.bracket[locale]}</div>
                        <div className="dls-snap-stats">
                          <span>2004: {s.cohortRank}</span>{' '}
                          <span>{s.points} PTS</span>
                        </div>
                        <div className="dls-snap-note">{s.meta[locale]}</div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Desktop Full Architectural Ledger Table */}
                <table className="dls-table tabular-nums">
                  <thead>
                    <tr>
                      {copy.gates.g01.cols.map((col, idx) => (
                        <th
                          key={col}
                          scope="col"
                          className={idx === 4 ? 'dls-col-notes-th' : ''}
                        >
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody onMouseLeave={() => setHoveredDlsSeason(null)}>
                    {DLS_SEASONS.map((s) => {
                      const isSynced = hoveredDlsSeason === s.ladderId;
                      return (
                        <tr
                          key={s.season}
                          className={`dls-interactive-row ${
                            isSynced ? 'is-synced' : ''
                          }`}
                          onMouseEnter={() => {
                            setHoveredDlsSeason(s.ladderId);
                            playSplitTick(useRunStore.getState().soundEnabled);
                          }}
                        >
                          <td>
                            <div className="dls-season-yr">{s.season}</div>
                            <div className="dls-season-sub">
                              {s.bracket[locale]}
                            </div>
                            <div className="dls-mobile-note">{s.meta[locale]}</div>
                          </td>
                          <td className="dls-rank">{s.overallRank}</td>
                          <td>{s.cohortRank}</td>
                          <td>{s.points}</td>
                          <td className="dls-meta">{s.meta[locale]}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </article>

          <div className="connector-band-inner">
            <CourseGateConnector
              fromGate="01"
              toGate="02"
              activeGate={activeGate}
              variant="bypass"
              reducedMotion={reducedMotion}
            />
          </div>

          {/* GATE 02 — 2020-2021 COVID ZERO STARTS */}
          <article
            id="gate-02"
            data-gate-id="02"
            className={`gate-block gate-02-sparse ${
              activeGate === '02' ? 'is-active-gate' : ''
            }`}
          >
            <header className="gate-header">
              <div className="gate-header-left">
                <span className="gate-chapter-giant" aria-hidden="true">
                  {copy.gates.g02.num}
                </span>
                <span className="gate-badge">
                  {copy.gatePrefix} {copy.gates.g02.num}
                </span>
              </div>
              <span className="gate-years">{copy.gates.g02.years}</span>
            </header>

            <div className="gate-02-body">
              <div className="gate-02-numeral-box">
                <span className="gate-02-big-zero">{copy.gates.g02.bigNum}</span>{' '}
                <span className="gate-02-big-unit">
                  {copy.gates.g02.bigUnit}
                </span>
              </div>{' '}
              <div>
                <h2 className="gate-title">{copy.gates.g02.title}</h2>
                <p className="gate-copy">{copy.gates.g02.copy}</p>
              </div>
            </div>
          </article>

          <div className="connector-band-inner">
            <CourseGateConnector
              fromGate="02"
              toGate="03"
              activeGate={activeGate}
              variant="standard"
              reducedMotion={reducedMotion}
            />
          </div>

          {/* GATE 03 — 2021-2022 U18 SUPER SERIES CHAMPION + 3:2 ACTION SPREAD */}
          <article
            id="gate-03"
            data-gate-id="03"
            className={`gate-block gate-03-champion ${
              activeGate === '03' ? 'is-active-gate' : ''
            }`}
          >
            <header className="gate-header">
              <div className="gate-header-left">
                <span className="gate-chapter-giant" aria-hidden="true">
                  {copy.gates.g03.num}
                </span>
                <span className="gate-badge">
                  {copy.gatePrefix} {copy.gates.g03.num}
                </span>
              </div>
              <span className="gate-years">{copy.gates.g03.years}</span>
            </header>

            <div className="gate-03-split">
              <div>
                <h2 className="gate-title">{copy.gates.g03.title}</h2>
                <p className="gate-copy">{copy.gates.g03.copy}</p>

                <ul className="gate-stat-ribbon tabular-nums">
                  {copy.gates.g03.highlights.map((chip) => (
                    <li key={chip} className="gate-stat-pill">
                      {chip}{' '}
                    </li>
                  ))}
                </ul>

                <details
                  className="gate-log-disclosure"
                  onToggle={(e) =>
                    playLatchClick(
                      useRunStore.getState().soundEnabled,
                      e.currentTarget.open
                    )
                  }
                >
                  <summary className="gate-log-summary">
                    {copy.gates.g03.logToggle}
                  </summary>{' '}
                  <div className="gate-log-body">
                    <dl className="gate-kv-list">
                      {copy.gates.g03.rows.map((item) => (
                        <div key={item.k} className="gate-kv-row">
                          <dt>{item.k}</dt>{' '}
                          <dd>{item.v}</dd>{' '}
                        </div>
                      ))}
                    </dl>
                  </div>
                </details>
              </div>

              <GateMediaFigure
                slotId="gate03SuperSeries"
                ratioClass="ratio-3-2"
                locale={locale}
                reducedMotion={reducedMotion}
                engaged={courseEngaged}
                placeholderLabel={copy.gates.g03.placeholderLabel}
              />
            </div>
          </article>

          <div className="connector-band-inner">
            <CourseGateConnector
              fromGate="03"
              toGate="04"
              activeGate={activeGate}
              variant="standard"
              reducedMotion={reducedMotion}
            />
          </div>

          {/* GATE 04 — 2022-2024 S1 RACING / EUROPE / 3 PODIUMS */}
          <article
            id="gate-04"
            data-gate-id="04"
            className={`gate-block gate-04-breakout ${
              activeGate === '04' ? 'is-active-gate' : ''
            }`}
          >
            <header className="gate-header">
              <div className="gate-header-left">
                <span className="gate-chapter-giant" aria-hidden="true">
                  {copy.gates.g04.num}
                </span>
                <span className="gate-badge">
                  {copy.gatePrefix} {copy.gates.g04.num}
                </span>
              </div>
              <span className="gate-years">{copy.gates.g04.years}</span>
            </header>

            <div className="gate-04-split">
              <div className="gate-04-intro">
                <h2 className="gate-title">{copy.gates.g04.title}</h2>
                <p className="gate-copy">{copy.gates.g04.copy}</p>
              </div>

              <ul className="gate-stat-ribbon tabular-nums">
                {copy.gates.g04.highlights.map((chip) => (
                  <li key={chip} className="gate-stat-pill">
                    {chip}{' '}
                  </li>
                ))}
              </ul>
            </div>

            <details
              className="gate-log-disclosure"
              onToggle={(e) =>
                playLatchClick(
                  useRunStore.getState().soundEnabled,
                  e.currentTarget.open
                )
              }
            >
              <summary className="gate-log-summary">
                {copy.gates.g04.logToggle}
              </summary>{' '}
              <div className="gate-log-body">
                <div className="gate-04-dual">
                  <div className="gate-04-podiums">
                    <div className="gate-subhead">{copy.gates.g04.leftHead}</div>
                    <ul className="podium-log-list tabular-nums">
                      {copy.gates.g04.leftRows.map((row) => (
                        <li key={row.d + row.r} className="podium-log-item">
                          <span className="podium-date">{row.d}</span>{' '}
                          <span className="podium-res">{row.r}</span>{' '}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="gate-04-europe">
                    <div className="gate-subhead">{copy.gates.g04.rightHead}</div>
                    <dl className="gate-kv-list">
                      {copy.gates.g04.rightRows.map((item) => (
                        <div key={item.k} className="gate-kv-row">
                          <dt>{item.k}</dt>{' '}
                          <dd>{item.v}</dd>{' '}
                        </div>
                      ))}
                    </dl>
                  </div>
                </div>
              </div>
            </details>
          </article>

          <div className="connector-band-inner">
            <CourseGateConnector
              fromGate="04"
              toGate="05"
              activeGate={activeGate}
              variant="standard"
              reducedMotion={reducedMotion}
            />
          </div>

          {/* GATE 05 — FULL-WIDTH CINEMA-SCALE 16:9 GLACIER SPREAD */}
          <article
            id="gate-05"
            data-gate-id="05"
            className={`gate-block gate-05-steep ${
              activeGate === '05' ? 'is-active-gate' : ''
            }`}
          >
            <div className="gate-05-inner">
              <header className="gate-header">
                <div className="gate-header-left">
                  <span className="gate-chapter-giant" aria-hidden="true">
                    {copy.gates.g05.num}
                  </span>
                  <span className="gate-badge">
                    {copy.gatePrefix} {copy.gates.g05.num}
                  </span>
                </div>
                <span className="gate-years">{copy.gates.g05.years}</span>
              </header>

              <div className="gate-05-header-row">
                <h2 className="gate-title">
                  {renderWithNorAmNowrap(copy.gates.g05.title)}
                </h2>
                <p className="gate-copy">
                  {renderWithNorAmNowrap(copy.gates.g05.copy)}
                </p>
              </div>

              <GateMediaFigure
                slotId="gate05EquipeQuebec"
                ratioClass="ratio-16-9"
                locale={locale}
                reducedMotion={reducedMotion}
                engaged={courseEngaged}
                placeholderLabel={copy.gates.g05.placeholderLabel}
                useMotionLoop
              />

              <dl className="gate-05-micro-strip tabular-nums">
                {copy.gates.g05.blocks.map((b) => (
                  <div key={b.k} className="gate-05-micro-cell">
                    <dt>{b.k}</dt>{' '}
                    <dd>{renderWithNorAmNowrap(b.v)}</dd>{' '}
                  </div>
                ))}
              </dl>
            </div>
          </article>

          <div className="connector-band-inner">
            <CourseGateConnector
              fromGate="05"
              toGate="06"
              activeGate={activeGate}
              variant="bypass"
              reducedMotion={reducedMotion}
            />
          </div>

          {/* GATE 06 — NINE MONTHS OFF GATES */}
          <article
            id="gate-06"
            data-gate-id="06"
            className={`gate-block gate-06-gap ${
              activeGate === '06' ? 'is-active-gate' : ''
            }`}
          >
            <header className="gate-header">
              <div className="gate-header-left">
                <span className="gate-chapter-giant" aria-hidden="true">
                  {copy.gates.g06.num}
                </span>
                <span className="gate-badge">
                  {copy.gatePrefix} {copy.gates.g06.num}
                </span>
              </div>
              <span className="gate-years">{copy.gates.g06.years}</span>
            </header>

            <div className="gate-06-inner">
              <div
                ref={gapCounterRef}
                data-gap-counter="true"
                className="gate-06-metric tabular-nums"
              >
                {copy.gates.g06.bigValue}
              </div>{' '}
              <div>
                <h2 className="gate-title">{copy.gates.g06.title}</h2>
                <p className="gate-copy">{copy.gates.g06.copy}</p>
              </div>
            </div>
          </article>

          <div className="connector-band-inner">
            <CourseGateConnector
              fromGate="06"
              toGate="07"
              activeGate={activeGate}
              variant="apex"
              reducedMotion={reducedMotion}
            />
          </div>

          {/* GATE 07 — FULL-BLEED INVERTED CONTRAST CLIMAX (34.95 PB) */}
          <div className="gate-07-band contrast-band">
            <article
              id="gate-07"
              data-gate-id="07"
              className={`gate-block gate-07-comeback ${
                activeGate === '07' ? 'is-active-gate' : ''
              }`}
            >
              <header className="gate-header">
                <div className="gate-header-left">
                  <span className="gate-chapter-giant" aria-hidden="true">
                    {copy.gates.g07.num}
                  </span>
                  <span className="gate-badge is-accent">
                    {copy.gatePrefix} {copy.gates.g07.num}
                  </span>
                </div>
                <span className="gate-years">{copy.gates.g07.years}</span>
              </header>

              <div className="gate-07-apex-row">
                <div className="gate-07-pb-col">
                  <div
                    ref={pbCounterRef}
                    data-pb-counter="true"
                    className="gate-07-pb-display tabular-nums"
                  >
                    {locale === 'fr' ? '34,95' : '34.95'}
                  </div>{' '}
                  <div className="gate-07-pb-sub tabular-nums">
                    {copy.gates.g07.pbSubLine}
                  </div>
                </div>{' '}
                <div>
                  <h2 className="gate-title">{copy.gates.g07.title}</h2>
                  <p className="gate-copy">{copy.gates.g07.copy}</p>
                  <Link
                    href={
                      locale === 'fr'
                        ? '/fr/chrono?mode=race&lt=309223&season=2026'
                        : '/hub?mode=race&lt=309223&season=2026'
                    }
                    prefetch={false}
                    className="gate-07-telemetry-bridge"
                  >
                    {copy.gates.g07.ctaInspectRace}
                  </Link>
                </div>
              </div>

              <details
                className="gate-log-disclosure"
                onToggle={(e) =>
                  playLatchClick(
                    useRunStore.getState().soundEnabled,
                    e.currentTarget.open
                  )
                }
              >
                <summary className="gate-log-summary">
                  {copy.gates.g07.logToggle}
                </summary>{' '}
                <div className="gate-log-body">
                  <table className="comeback-table tabular-nums">
                    <thead>
                      <tr>
                        {copy.gates.g07.cols.map((col, idx) => (
                          <th
                            key={col}
                            scope="col"
                            className={idx === 2 ? 'comeback-col-event' : ''}
                          >
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {COMEBACK_LOG_2026.map((race) => (
                        <tr
                          key={race.date.en + race.venue + race.points.en}
                          className={race.isBest ? 'is-best-row' : ''}
                        >
                          <td>{race.date[locale]}</td>
                          <td>
                            <div>{race.venue}</div>
                            <div className="comeback-mobile-event">
                              {race.event[locale]}
                            </div>
                          </td>
                          <td className="comeback-col-event">
                            {race.event[locale]}
                          </td>
                          <td>{race.result[locale]}</td>
                          <td className={race.isBest ? 'cell-best' : ''}>
                            {race.points[locale]}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>

              <div className="gate-07-totals tabular-nums">
                {copy.gates.g07.totalsCells.map((cell) => (
                  <span key={cell} className="gate-07-total-cell">
                    {cell}{' '}
                  </span>
                ))}
              </div>
            </article>
          </div>

          <div className="connector-band-inner">
            <CourseGateConnector
              fromGate="07"
              toGate="08"
              activeGate={activeGate}
              variant="standard"
              reducedMotion={reducedMotion}
            />
          </div>

          {/* GATE 08 — HEAD COACH U18 FIS MEN + ALPINE LAB + DENNIS INDEX + CONTACT ROUTER */}
          <article
            id="gate-08"
            data-gate-id="08"
            className={`gate-block gate-08-finish ${
              activeGate === '08' ? 'is-active-gate' : ''
            }`}
          >
            <header className="gate-header">
              <div className="gate-header-left">
                <span className="gate-chapter-giant" aria-hidden="true">
                  {copy.gates.g08.num}
                </span>
                <span className="gate-badge">
                  {copy.gatePrefix} {copy.gates.g08.num}
                </span>
              </div>
              <span className="gate-years">{copy.gates.g08.years}</span>
            </header>

            <div className="gate-08-grid">
              <div>
                <h2 className="gate-title">{copy.gates.g08.title}</h2>
                <p className="gate-copy">{copy.gates.g08.copy}</p>
                <p className="gate-08-coach-extra">{g08Editorial.coachExtra}</p>
                <div className="gate-08-lab-note">
                  <span className="gate-08-lab-badge">
                    {g08Editorial.labBadge}
                  </span>
                  <p className="gate-08-lab-text">{g08Editorial.labNote}</p>
                </div>
              </div>

              <GateMediaFigure
                slotId="gate08MontGarceau"
                ratioClass="ratio-1-1"
                locale={locale}
                reducedMotion={reducedMotion}
                engaged={courseEngaged}
                placeholderLabel={copy.gates.g08.placeholderLabel}
              />
            </div>

            {/* Finish Beam Telemetry Strip + Instant Re-Run */}
            <div
              className={`gate-08-finish-strip tabular-nums ${
                visitedGates.length >= 8 ? 'is-clean-sweep' : ''
              }`}
            >
              <div className="finish-strip-metrics">
                <span className="finish-strip-tag">{runCopy.finishBeam}</span>{' '}
                <span className="finish-strip-gates">
                  {visitedGates.length}/8 {runCopy.gatesUnit}
                </span>{' '}
                {runFinishSec !== null && (
                  <>
                    <span className="finish-strip-time">
                      {formatRunClock(runFinishSec)}
                    </span>{' '}
                    <span className="finish-strip-pace">{finishPaceLabel}</span>
                  </>
                )}
              </div>{' '}
              <button
                type="button"
                className="finish-rerun-btn"
                onClick={handleRerunCourse}
              >
                {runCopy.rerunBtn}
              </button>
            </div>

            {/* Dennis Snellenberg-Style Flat Editorial Ecosystem Index */}
            <div className="gate-08-handoff-wrap">
              <div className="gate-08-section-label">
                {g08Editorial.handoffHeading}
              </div>
              <div className="gate-08-handoff">
                {g08Editorial.handoffRows.map((row) => (
                  <Link
                    key={row.href}
                    href={row.href}
                    prefetch={false}
                    className={`course-handoff-link ${
                      row.primary ? 'is-primary' : ''
                    }`}
                  >
                    <span className="handoff-idx tabular-nums">
                      {row.index}
                    </span>
                    <span className="handoff-body">
                      <span className="handoff-title">{row.title}</span>
                      <span className="handoff-desc">{row.desc}</span>
                    </span>
                    <span className="handoff-tag">{row.tag}</span>
                  </Link>
                ))}
              </div>
            </div>

            {/* Segmented Contact Router (Law 25 clean, zero contact forms) */}
            <div id="contact" className="gate-08-contact-router">
              <div className="contact-router-head">
                <span className="gate-08-section-label">
                  {g08Editorial.contactHeading}
                </span>
                <span className="contact-router-note">
                  {g08Editorial.contactNote}
                </span>
              </div>
              <div className="contact-router-grid">
                {g08Editorial.contactRoutes.map((route) => (
                  <div key={route.email} className="contact-route-cell">
                    <span className="contact-route-label">{route.label}</span>
                    <a
                      href={`mailto:${route.email}`}
                      className="contact-route-email"
                    >
                      {route.email}
                    </a>
                    <span className="contact-route-detail">{route.detail}</span>
                  </div>
                ))}
              </div>
            </div>

            <footer
              className="gate-08-colophon"
              aria-label={
                locale === 'en'
                  ? 'Direct contact, identity, and socials'
                  : 'Contact direct, identité et réseaux'
              }
            >
              <span className="gate-08-colophon-id">
                JULIAN BRUNET · JULIAN HYUN BRUNET · JBRUNET.COM · FIS 6100596
              </span>{' '}
              <a
                href="mailto:coach@jbrunet.com"
                className="gate-08-colophon-link is-email"
              >
                COACH@JBRUNET.COM
              </a>{' '}
              <a
                href="https://www.linkedin.com/in/julian-hyun-brunet"
                target="_blank"
                rel="noopener noreferrer"
                className="gate-08-colophon-link"
              >
                LINKEDIN · JULIAN HYUN BRUNET
              </a>{' '}
              <a
                href="https://github.com/jhbrunet"
                target="_blank"
                rel="noopener noreferrer"
                className="gate-08-colophon-link"
              >
                GITHUB @JHBRUNET
              </a>{' '}
              <a
                href="https://www.instagram.com/julian.hyun.brunet/"
                target="_blank"
                rel="noopener noreferrer"
                className="gate-08-colophon-link"
              >
                IG @JULIAN.HYUN.BRUNET
              </a>{' '}
              <a
                href="https://www.instagram.com/kingjulianhq/"
                target="_blank"
                rel="noopener noreferrer"
                className="gate-08-colophon-link"
              >
                IG @KINGJULIANHQ
              </a>{' '}
              <a
                href="https://www.tiktok.com/@kingjulianhq"
                target="_blank"
                rel="noopener noreferrer"
                className="gate-08-colophon-link"
              >
                TIKTOK @KINGJULIANHQ
              </a>{' '}
              <Link
                href="/fis-points-calculator"
                prefetch={false}
                className="gate-08-colophon-link"
              >
                FIS POINTS CALCULATOR
              </Link>{' '}
              <Link
                href="/calculateur-points-fis"
                prefetch={false}
                className="gate-08-colophon-link"
              >
                CALCULATEUR POINTS FIS
              </Link>
            </footer>
          </article>

          <div className="connector-band-inner">
            <CourseGateConnector
              fromGate="08"
              toGate="FINISH"
              activeGate={activeGate}
              variant="finish"
              reducedMotion={reducedMotion}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
