import Image from 'next/image';
import { preload } from 'react-dom';
import { getMediaSlot } from '@/data/mediaManifest';
import type { Locale } from '@/data/runStore';
import { BIB_IDENTITY, HERO_COPY, RUN_EXPERIENCE_COPY } from '@/data/siteChromeData';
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
  const heroMedia = getMediaSlot('heroPortrait');

  return (
    <section
      id="start-gate"
      className="pitch-hero"
      aria-labelledby="hero-athlete-name"
    >
      {/* Subtle Full-Bleed Alpine Carve Atmospheric Layer (CSS background, zero extra <img>) */}
      <div className="pitch-hero-atmosphere" aria-hidden="true" />

      {/* Registration Corner Marks in Dedicated Perimeter Margins */}
      <div className="pitch-grid-trace" aria-hidden="true">
        <span className="reg-mark reg-mark-bl">+</span>{' '}
        <span className="reg-mark reg-mark-br">+</span>
      </div>

      {/* Horizontal Bisecting Timing Hairline */}
      <div className="pitch-horizon-rule" aria-hidden="true" />

      {/* Top Metadata Strip */}
      <div className="pitch-meta-top">
        <div className="meta-slash-group">
          <span>{copy.specLeft}</span>{' '}
          <span className="meta-slash-divider" aria-hidden="true">
            /
          </span>{' '}
          <span className="meta-bib-inline">
            {BIB_IDENTITY.nation}{' '}
            <span aria-hidden="true">·</span>{' '}
            FIS {BIB_IDENTITY.fisCode}
          </span>
        </div>{' '}
        <div className="meta-location">{copy.specRight}</div>
      </div>

      {/* Mobile Left Editorial Telemetry Column */}
      <div className="pitch-mobile-side-stats tabular-nums" aria-hidden="true">
        <div className="mobile-side-stat">
          <span className="mobile-side-k">GS PB</span>{' '}
          <span className="mobile-side-v is-accent">
            {locale === 'fr' ? '34,95' : '34.95'}
          </span>
        </div>{' '}
        <div className="mobile-side-stat">
          <span className="mobile-side-k">{locale === 'fr' ? 'MONDIAL' : 'WORLD'}</span>{' '}
          <span className="mobile-side-v">#459</span>
        </div>{' '}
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
            <Image
              src={heroMedia.webpSrc ?? heroMedia.src ?? ''}
              alt={heroMedia.alt[locale]}
              width={heroMedia.width}
              height={heroMedia.height}
              preload
              fetchPriority="high"
              decoding="sync"
              quality={75}
              sizes="(max-width: 767px) 60vw, (max-width: 1200px) 42vw, 480px"
              className={`media-slot-img pos-${heroMedia.objectPosition}`}
            />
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
          </div>{' '}
          <span className="pitch-cred-sep" aria-hidden="true">
            /
          </span>{' '}
          <span className="pitch-cred-item">{copy.worldPeakLabel}</span>{' '}
          <span className="pitch-cred-sep is-desktop-sep" aria-hidden="true">
            /
          </span>{' '}
          <span className="pitch-cred-item is-desktop-sep">
            {copy.coachRoleShort}
          </span>
        </div>
      </div>

      {/* Bottom Row: Statement + Direct Tools CTA + Clickable Vertical Fall Line */}
      <StartGateHeroActions
        locale={locale}
        statement={copy.statement}
        fallLineCta={copy.fallLineCta}
        toolsCta={copy.toolsCta}
        sfxHeroOn={runCopy.sfxHeroOn}
        sfxHeroOff={runCopy.sfxHeroOff}
      />
    </section>
  );
}
