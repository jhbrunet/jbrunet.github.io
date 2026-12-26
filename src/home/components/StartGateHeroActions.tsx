'use client';

import Link from 'next/link';
import { useRunStore, type Locale } from '@/home/data/runStore';
import { playStartWand } from '@/lib/alpineAudio';

interface StartGateHeroActionsProps {
  locale: Locale;
  statement: string;
  fallLineCta: string;
  toolsCta: string;
  calcCta: string;
  calcHref: string;
  sfxHeroOn: string;
  sfxHeroOff: string;
}

export function StartGateHeroActions({
  locale,
  statement,
  fallLineCta,
  toolsCta,
  calcCta,
  calcHref,
  sfxHeroOn,
  sfxHeroOff,
}: StartGateHeroActionsProps) {
  const soundEnabled = useRunStore((s) => s.soundEnabled);
  const toggleSound = useRunStore((s) => s.toggleSound);
  const recordRunStart = useRunStore((s) => s.recordRunStart);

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
    <div className="pitch-bottom-band">
      <div className="pitch-statement-wrap">
        <p className="pitch-statement">{statement}</p>
        <div className="pitch-cta-row">
          <a
            href="#course-gates"
            className="pitch-cta-btn is-primary"
            onClick={handleFallLineClick}
          >
            {fallLineCta}
          </a>{' '}
          <Link
            href={locale === 'fr' ? '/fr/chrono' : '/hub'}
            prefetch={false}
            className="pitch-cta-btn is-secondary"
          >
            {toolsCta}
          </Link>{' '}
          <Link
            href={calcHref}
            prefetch={false}
            className="pitch-cta-btn is-ghost is-desktop-only-cta"
          >
            {calcCta}
          </Link>{' '}
          <button
            type="button"
            className={`pitch-cta-btn pitch-audio-btn ${
              soundEnabled ? 'is-sound-on' : ''
            }`}
            aria-pressed={soundEnabled}
            onClick={handleToggleSound}
          >
            <span className="audio-dot" aria-hidden="true" />{' '}
            {soundEnabled ? sfxHeroOn : sfxHeroOff}
          </button>
        </div>
      </div>{' '}
      <a
        href="#course-gates"
        className="fall-line-anchor"
        onClick={handleFallLineClick}
      >
        <span className="fall-line-label">{fallLineCta}</span>{' '}
        <span className="fall-line-rule" aria-hidden="true" />
      </a>
    </div>
  );
}
