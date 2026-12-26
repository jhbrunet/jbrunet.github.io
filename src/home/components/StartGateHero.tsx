import { Fragment } from 'react';
import Image from 'next/image';
import { preload } from 'react-dom';
import { getMediaSlot } from '@/home/data/mediaManifest';
import type { Locale } from '@/home/data/runStore';
import { HERO_COPY, RUN_EXPERIENCE_COPY } from '@/home/data/siteChromeData';
import '@/home/styles/snow-hero.css';
import { BrandLogoMark } from '@/components/BrandLogoMark';
import { HOME_HERO_EDITORIAL } from './homeEditorialData';
import { SnowStageClient } from './snowHero/SnowStageClient';
import { StartGateHeroActions } from './StartGateHeroActions';

interface StartGateHeroProps {
  routeLocale?: Locale;
}

/* Runs before first paint: the full intro plays once per visit, never for reduced motion. */
const INTRO_GATE_SCRIPT =
  "try{var s=document.getElementById('start-gate');if(matchMedia('(prefers-reduced-motion: reduce)').matches){s.dataset.state='static';s.dataset.plate='1'}else if(sessionStorage.getItem('jb_run_seen')||location.hash)s.dataset.state='return';}catch(e){}";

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
      className="snow-hero"
      data-state="boot"
      data-light="day"
      aria-labelledby="hero-athlete-name"
      suppressHydrationWarning
    >
      <script dangerouslySetInnerHTML={{ __html: INTRO_GATE_SCRIPT }} />

      {/* First screen: the hill, the name dyed into it, the turn */}
      <div className="snow-stage">
        <span className="snow-unit" aria-hidden="true" />
        <h1 id="hero-athlete-name" className="snow-name">
          <span data-line="first">{copy.h1First}</span>{' '}
          <span data-line="last">{copy.h1Last}</span>
        </h1>
        <Image
          src="/media/hero/run-still.webp"
          alt={
            locale === 'fr'
              ? 'Julian Brunet, de dos, au sommet d’un virage de slalom géant'
              : 'Julian Brunet from behind at the apex of a giant slalom turn'
          }
          width={1410}
          height={660}
          priority
          fetchPriority="high"
          quality={85}
          sizes="(max-aspect-ratio: 5/4) 111vw, 54vw"
          className="snow-still"
        />
        <Image
          src="/media/hero/run-gate.webp"
          alt={locale === 'fr' ? 'Porte de slalom géant' : 'Giant slalom gate'}
          width={605}
          height={1334}
          loading="eager"
          quality={85}
          sizes="(max-aspect-ratio: 5/4) 48vw, 23vw"
          className="snow-gate"
        />
        <SnowStageClient />
        <p className="snow-tagline">
          {editorial.tagline.map((line) => (
            <span key={line}>{line} </span>
          ))}
        </p>
        <span className="snow-cue" aria-hidden="true">
          <span className="snow-cue-label">{editorial.scrollCue}</span>
          <i className="snow-cue-line" />
        </span>
        <div className="snow-cover" aria-hidden="true" />
        <div className="snow-mark" aria-hidden="true">
          <BrandLogoMark variant="splash" />
        </div>
      </div>

      {/* The light goes down: nine months, then the comeback */}
      <div className="snow-story">
        <div className="snow-beat">
          <p>
            <span className="snow-beat-line">{editorial.beats[0]}</span>{' '}
            <span className="snow-beat-row tabular-nums" data-late="">
              {editorial.beatRow.map((cell) => (
                <span key={cell}>{cell} </span>
              ))}
            </span>
          </p>
        </div>
        <div className="snow-beat is-result">
          <p>
            <span className="snow-beat-line">{editorial.beats[1]}</span>{' '}
            <b className="snow-beat-stat tabular-nums">{editorial.beatStat.value}</b>{' '}
            <span className="snow-beat-row tabular-nums">
              {editorial.beatStat.row.map((cell) => (
                <span key={cell}>{cell} </span>
              ))}
            </span>
          </p>
        </div>
      </div>

      {/* Who that was */}
      <div className="snow-dossier">
        <figure
          className={`pitch-portrait-frame ${heroMedia.available ? 'has-media' : ''}`}
          aria-label={heroMedia.available ? heroMedia.caption[locale] : copy.placeholderLabel}
        >
          {heroMedia.available && (heroMedia.webpSrc || heroMedia.src) ? (
            <Image
              src={heroMedia.webpSrc ?? heroMedia.src ?? ''}
              alt={heroMedia.alt[locale]}
              width={heroMedia.width}
              height={heroMedia.height}
              loading="lazy"
              quality={85}
              sizes="(max-aspect-ratio: 5/4) 100vw, 46vw"
              className={`media-slot-img pos-hero pos-${heroMedia.objectPosition}`}
            />
          ) : (
            <figcaption className="portrait-frame-tag">{copy.placeholderLabel}</figcaption>
          )}
        </figure>
        <div className="snow-dossier-copy">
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
          <p className="snow-dossier-id tabular-nums" translate="no">
            <span>{editorial.portraitCaption}</span> <span>{copy.bestGsLabel}</span>
          </p>
        </div>
        <dl
          className="pitch-proof-rail tabular-nums"
          aria-label={locale === 'fr' ? 'Repères vérifiés' : 'Verified benchmarks'}
        >
          {editorial.proofRail.map((item) => (
            <div key={item.label} className="pitch-proof-cell">
              <dt className="pitch-proof-k">{item.label}</dt>
              <dd className="pitch-proof-v">{item.value}</dd>
              <dd className="pitch-proof-sub">
                {item.sub.split(' · ').map((part, i) => (
                  <Fragment key={part}>
                    {i > 0 && <i> · </i>}
                    <span>{part}</span>
                  </Fragment>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
