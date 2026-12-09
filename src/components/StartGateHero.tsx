'use client';

import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import Link from 'next/link';
import { BIB_IDENTITY, HERO_COPY, RUN_EXPERIENCE_COPY } from '@/data/careerData';
import { getMediaSlot } from '@/data/mediaManifest';
import { useRunStore, type Locale } from '@/data/runStore';
import { playStartWand } from '@/lib/alpineAudio';

interface StartGateHeroProps {
  routeLocale?: Locale;
}

export function StartGateHero({ routeLocale }: StartGateHeroProps = {}) {
  const storeLocale = useRunStore((s) => s.locale);
  const locale: Locale = routeLocale ?? storeLocale;
  const soundEnabled = useRunStore((s) => s.soundEnabled);
  const toggleSound = useRunStore((s) => s.toggleSound);
  const recordRunStart = useRunStore((s) => s.recordRunStart);
  const heroRef = useRef<HTMLElement | null>(null);
  const copy = HERO_COPY[locale];
  const runCopy = RUN_EXPERIENCE_COPY[locale];
  const heroMedia = getMediaSlot('heroPortrait');

  useEffect(() => {
    const root = heroRef.current;
    if (!root) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    let played = false;
    const runEntrance = () => {
      if (played) return;
      played = true;

      const ctx = gsap.context(() => {
        const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });

        tl.fromTo(
          '.pitch-horizon-rule',
          { scaleX: 0, transformOrigin: 'left center' },
          { scaleX: 1, duration: 0.72 },
          0
        )
          .fromTo(
            '.pitch-portrait-frame .media-slot-img',
            { scale: 1.07 },
            { scale: 1, duration: 0.95, ease: 'power2.out' },
            0.04
          )
          .fromTo(
            '.pitch-h1-line',
            { yPercent: 18, clipPath: 'inset(0 0 100% 0)' },
            {
              yPercent: 0,
              clipPath: 'inset(0 0 0% 0)',
              duration: 0.68,
              stagger: 0.09,
            },
            0.06
          )
          .fromTo(
            '.pitch-telemetry-strip, .pitch-bottom-band',
            { y: 12 },
            { y: 0, duration: 0.56, stagger: 0.08 },
            0.18
          )
          .fromTo(
            '.fall-line-rule',
            { scaleY: 0, transformOrigin: 'top center' },
            { scaleY: 1, duration: 0.52 },
            0.28
          );
      }, root);

      return () => ctx.revert();
    };

    const onReady = () => {
      runEntrance();
    };

    window.addEventListener('jb:hero-ready', onReady, { once: true });
    // Safety fallback if intro already completed before mount
    const fallbackTimer = window.setTimeout(() => {
      runEntrance();
    }, 1150);

    return () => {
      window.removeEventListener('jb:hero-ready', onReady);
      window.clearTimeout(fallbackTimer);
    };
  }, []);

  const handleFallLineClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    recordRunStart();
    playStartWand(soundEnabled);
    const target = document.querySelector('#course-gates');
    if (target) {
      e.preventDefault();
      window.dispatchEvent(
        new CustomEvent('run:scroll-to', { detail: '#course-gates' })
      );
    }
  };

  const handleToggleSound = () => {
    const next = toggleSound();
    if (next) playStartWand(true);
  };

  return (
    <section
      id="start-gate"
      ref={heroRef}
      className="pitch-hero"
      aria-labelledby="hero-athlete-name"
    >
      {/* Subtle Full-Bleed Alpine Carve Atmospheric Layer (CSS background, zero extra <img>) */}
      <div className="pitch-hero-atmosphere" aria-hidden="true" />

      {/* Registration Corner Marks in Dedicated Perimeter Margins */}
      <div className="pitch-grid-trace" aria-hidden="true">
        <span className="reg-mark reg-mark-bl">+</span>
        <span className="reg-mark reg-mark-br">+</span>
      </div>

      {/* Horizontal Bisecting Timing Hairline */}
      <div className="pitch-horizon-rule" aria-hidden="true" />

      {/* Top Metadata Strip */}
      <div className="pitch-meta-top">
        <div className="meta-slash-group">
          <span>{copy.specLeft}</span>
          <span className="meta-slash-divider" aria-hidden="true">
            /
          </span>
          <span className="meta-bib-inline">
            {BIB_IDENTITY.nation} · FIS {BIB_IDENTITY.fisCode}
          </span>
        </div>
        <div className="meta-location">{copy.specRight}</div>
      </div>

      {/* Mobile Left Editorial Telemetry Column (Eliminates mobile 163x223px dead void) */}
      <div className="pitch-mobile-side-stats tabular-nums" aria-hidden="true">
        <div className="mobile-side-stat">
          <span className="mobile-side-k">GS PB</span>{' '}
          <span className="mobile-side-v is-accent">
            {locale === 'fr' ? '34,95' : '34.95'}
          </span>
        </div>
        <div className="mobile-side-stat">
          <span className="mobile-side-k">{locale === 'fr' ? 'MONDIAL' : 'WORLD'}</span>{' '}
          <span className="mobile-side-v">#459</span>
        </div>
        <div className="mobile-side-stat">
          <span className="mobile-side-k">{locale === 'fr' ? 'RÔLE' : 'ROLE'}</span>{' '}
          <span className="mobile-side-v">{locale === 'fr' ? 'U18 EC' : 'U18 HC'}</span>
        </div>
      </div>

      {/* 4:5 Graded Borderless Portrait Slot (Melts seamlessly into obsidian) */}
      <figure
        className={`pitch-portrait-frame ${
          heroMedia.available ? 'has-media' : ''
        }`}
        aria-label={
          heroMedia.available
            ? heroMedia.caption[locale]
            : copy.placeholderLabel
        }
      >
        {heroMedia.available && (heroMedia.webpSrc || heroMedia.src) ? (
          <>
            <picture className="media-slot-picture">
              {heroMedia.avifSrc && (
                <source srcSet={heroMedia.avifSrc} type="image/avif" />
              )}
              {heroMedia.webpSrc && (
                <source srcSet={heroMedia.webpSrc} type="image/webp" />
              )}
              <img
                src={heroMedia.webpSrc ?? heroMedia.src ?? ''}
                alt={heroMedia.alt[locale]}
                width={heroMedia.width}
                height={heroMedia.height}
                loading="eager"
                fetchPriority="high"
                decoding="async"
                className={`media-slot-img pos-${heroMedia.objectPosition}`}
              />
            </picture>
            <figcaption className="sr-only">
              {heroMedia.caption[locale]}
            </figcaption>
          </>
        ) : (
          <>
            <div className="portrait-crosshair" aria-hidden="true" />
            <figcaption className="portrait-frame-tag">
              {copy.placeholderLabel}
            </figcaption>
          </>
        )}
      </figure>

      {/* Oversized H1 Display Statement + Swiss Tabular Credential Callout */}
      <div className="pitch-title-block">
        <h1 id="hero-athlete-name" className="pitch-h1">
          <span className="pitch-h1-line">{copy.h1First}</span>{' '}
          <span className="pitch-h1-line pitch-h1-italic">{copy.h1Last}</span>
        </h1>

        <div className="pitch-telemetry-strip tabular-nums">
          <div className="pitch-best-gs">
            <span className="pitch-best-gs-value">{copy.bestGsLabel}</span>
          </div>
          <span className="pitch-cred-sep" aria-hidden="true">
            /
          </span>
          <span className="pitch-cred-item">{copy.worldPeakLabel}</span>
          <span className="pitch-cred-sep is-desktop-sep" aria-hidden="true">
            /
          </span>
          <span className="pitch-cred-item is-desktop-sep">
            {copy.coachRoleShort}
          </span>
        </div>
      </div>

      {/* Bottom Row: Statement + Direct Tools CTA + Clickable Vertical Fall Line */}
      <div className="pitch-bottom-band">
        <div className="pitch-statement-wrap">
          <p className="pitch-statement">{copy.statement}</p>
          <div className="pitch-cta-row">
            <a
              href="#course-gates"
              className="pitch-cta-btn is-primary"
              onClick={handleFallLineClick}
            >
              {copy.fallLineCta}
            </a>
            <Link
              href={locale === 'fr' ? '/fr/chrono' : '/hub'}
              className="pitch-cta-btn is-secondary"
            >
              {copy.toolsCta}
            </Link>
            <button
              type="button"
              className={`pitch-cta-btn pitch-audio-btn ${
                soundEnabled ? 'is-sound-on' : ''
              }`}
              aria-pressed={soundEnabled}
              onClick={handleToggleSound}
            >
              <span className="audio-dot" aria-hidden="true" />
              {soundEnabled ? runCopy.sfxHeroOn : runCopy.sfxHeroOff}
            </button>
          </div>
        </div>

        <a
          href="#course-gates"
          className="fall-line-anchor"
          onClick={handleFallLineClick}
        >
          <span className="fall-line-label">{copy.fallLineCta}</span>
          <span className="fall-line-rule" aria-hidden="true" />
        </a>
      </div>
    </section>
  );
}
