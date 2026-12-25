import Image from 'next/image';
import { preload } from 'react-dom';
import { getMediaSlot } from '@/data/mediaManifest';
import type { Locale } from '@/data/runStore';
import { BIB_IDENTITY, HERO_COPY, RUN_EXPERIENCE_COPY } from '@/data/siteChromeData';
import { HOME_HERO_EDITORIAL } from './homeEditorialData';
import { StartGateHeroActions } from './StartGateHeroActions';

interface StartGateHeroProps {
  routeLocale?: Locale;
}

export function StartGateHero({ routeLocale = 'en' }: StartGateHeroProps = {}) {
  preload('/fonts/Libron-Italic.woff2', {
    as: 'font',
    type: 'font/woff2',
    crossOrigin: 'anonymous',
  });
  const locale: Locale = routeLocale;
  const copy = HERO_COPY[locale];
  const runCopy = RUN_EXPERIENCE_COPY[locale];
  const editorial = HOME_HERO_EDITORIAL[locale];
  const heroMedia = getMediaSlot('heroPortrait');

  return (
    <section
      id="start-gate"
      className="pitch-hero"
      aria-labelledby="hero-athlete-name"
    >
      {/* Monumental Watermark Behind Portrait & Title (Poster Depth) */}
      <div className="pitch-hero-watermark" aria-hidden="true" translate="no">
        {editorial.watermark}
      </div>

      {/* Alpine Topographic Elevation Contours (subtle editorial depth, CSS var(--color-topo-stroke)) */}
      <svg
        className="pitch-topo-field"
        viewBox="0 0 1440 840"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          className="pitch-topo-path"
          d="M 0 185 C 180 95, 340 225, 520 145 C 700 65, 860 12, 1080 112 C 1220 176, 1330 122, 1440 142"
        />
        <path
          className="pitch-topo-path"
          d="M 0 312 C 165 215, 310 355, 500 255 C 710 148, 880 105, 1110 224 C 1255 300, 1355 240, 1440 262"
        />
        <path
          className="pitch-topo-path is-major"
          d="M 0 448 C 190 340, 360 486, 580 368 C 800 252, 970 225, 1170 338 C 1295 408, 1375 358, 1440 390"
        />
        <path
          className="pitch-topo-path"
          d="M 0 590 C 210 480, 385 616, 625 504 C 845 402, 1020 362, 1215 472 C 1320 532, 1390 492, 1440 520"
        />
        <path
          className="pitch-topo-path"
          d="M 0 726 C 235 618, 420 742, 685 636 C 905 550, 1080 518, 1280 622 C 1365 668, 1405 642, 1440 660"
        />
        <path
          className="pitch-topo-path is-ridge"
          d="M 885 0 C 860 155, 970 270, 1148 274 C 1295 278, 1380 185, 1440 85"
        />
        <path
          className="pitch-topo-path"
          d="M 970 0 C 950 112, 1030 206, 1165 212 C 1285 216, 1365 142, 1440 32"
        />
      </svg>

      {/* Subtle Full-Bleed Atmospheric Layer */}
      <div className="pitch-hero-atmosphere" aria-hidden="true" />

      <div className="pitch-hero-inner">
        {/* Top Swiss Coordinate Rule */}
        <div className="pitch-meta-top">
          <div className="pitch-meta-cell">
            <span className="pitch-meta-k">{copy.specLeft}</span>
            <span
              className="pitch-meta-v pitch-meta-bib is-desktop-only tabular-nums"
              translate="no"
            >
              <span>{BIB_IDENTITY.nation}</span>
              <span aria-hidden="true">·</span>
              <span>FIS {BIB_IDENTITY.fisCode}</span>
            </span>
          </div>
          <div className="pitch-meta-cell is-desktop-only">
            <span className="pitch-meta-k">
              {locale === 'fr' ? 'RECORD PERSO' : 'PERSONAL BEST'}
            </span>
            <span className="pitch-meta-v is-accent tabular-nums">
              {copy.bestGsLabel}
            </span>
          </div>
          <div className="pitch-meta-cell is-desktop-only">
            <span className="pitch-meta-k">
              {locale === 'fr' ? 'SOMMET MONDIAL' : 'WORLD PEAK'}
            </span>
            <span className="pitch-meta-v tabular-nums">
              {copy.worldPeakLabel}
            </span>
          </div>
          <div className="pitch-meta-cell is-right">
            <span className="pitch-meta-k is-desktop-only">
              {BIB_IDENTITY.disciplineRole[locale]}
            </span>
            <span className="pitch-meta-v tabular-nums">{copy.specRight}</span>
          </div>
        </div>

        {/* Monumental Poster Title — Single <h1> per route in Libron */}
        <div className="pitch-title-block">
          <p className="pitch-role-eyebrow is-desktop-only">{editorial.eyebrow}</p>
          <h1 id="hero-athlete-name" className="pitch-h1">
            <span className="pitch-h1-line">{copy.h1First}</span>{' '}
            <span className="pitch-h1-line pitch-h1-italic">{copy.h1Last}</span>
          </h1>
        </div>

        {/* Mobile Unboxed Hairline Metric Index beside 4:5 Portrait */}
        <dl className="pitch-mobile-side-stats tabular-nums">
          {editorial.mobileStats.map((stat) => (
            <div key={stat.k} className="mobile-side-stat">
              <dt className="mobile-side-k">{stat.k}</dt>
              <dd
                className={`mobile-side-v ${stat.accent ? 'is-accent' : ''}`}
                translate={stat.k === 'FIS' ? 'no' : undefined}
              >
                {stat.v}
              </dd>
            </div>
          ))}
        </dl>

        {/* Sharp Edge 4:5 Sculptural Portrait Plate */}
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
              <Image
                src={heroMedia.webpSrc ?? heroMedia.src ?? ''}
                alt={heroMedia.alt[locale]}
                width={heroMedia.width}
                height={heroMedia.height}
                preload
                fetchPriority="high"
                decoding="sync"
                quality={85}
                sizes="(max-width: 767px) 46vw, (max-width: 1200px) 38vw, 440px"
                className={`media-slot-img pos-hero pos-${heroMedia.objectPosition}`}
              />
              <figcaption className="media-slot-caption" translate="no">
                {editorial.portraitCaption}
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

        {/* Editorial Statement + Sharp Tactile CTAs */}
        <div className="pitch-stage-copy">
          <StartGateHeroActions
            locale={locale}
            statement={editorial.statement}
            fallLineCta={copy.fallLineCta}
            toolsCta={copy.toolsCta}
            calcCta={editorial.secondaryCalcCta}
            calcHref={editorial.secondaryCalcHref}
            sfxHeroOn={runCopy.sfxHeroOn}
            sfxHeroOff={runCopy.sfxHeroOff}
          />
        </div>

        {/* Desktop Unboxed 4-Column Monumental Proof Rail */}
        <dl
          className="pitch-proof-rail tabular-nums"
          aria-label={locale === 'fr' ? 'Repères vérifiés' : 'Verified benchmarks'}
        >
          {editorial.proofRail.map((item) => (
            <div key={item.label} className="pitch-proof-cell">
              <dt className="pitch-proof-k">{item.label}</dt>
              <dd className={`pitch-proof-v ${item.accent ? 'is-accent' : ''}`}>
                {item.value}
              </dd>
              <dd className="pitch-proof-sub">{item.sub}</dd>
            </div>
          ))}
        </dl>
      </div>

      {/* Bottom Horizon Rule */}
      <div className="pitch-horizon-rule" aria-hidden="true" />
    </section>
  );
}
