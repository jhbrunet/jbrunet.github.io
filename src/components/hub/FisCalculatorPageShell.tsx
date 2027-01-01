'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRunStore, type Locale } from '@/data/runStore';
import { CALC_GUIDE_COPY } from '@/data/seoData';
import { computeRacePointsLocal, parseTypedTimeToMs } from '@/lib/fisMathClient';
import {
  formatDecimal,
  formatTimeDisplayLocale,
  parseLocaleNumber,
} from '@/lib/formatLocale';
import { CalcSuite } from './CalcSuite';
import { FisListBadge } from './FisListBadge';
import { useHubStore } from './hubStore';
import { TimeInput } from './TimeInput';
import type { HealthResponse } from './types';

interface FisCalculatorPageShellProps {
  routeLocale: Locale;
}

const QUICK_DISCS = ['SL', 'GS', 'SG', 'DH', 'AC'] as const;

const QUICK_COPY = {
  en: {
    kicker: 'INSTANT SCORE SOLVER · P = ((Tx / T0) − 1) × F + PENALTY',
    discLabel: 'DISCIPLINE',
    leaderLabel: 'WINNER TIME (T0)',
    racerLabel: 'YOUR TIME (Tx)',
    penaltyLabel: 'RACE PENALTY',
    racePtsLabel: 'RACE PTS',
    totalPtsLabel: 'TOTAL FIS SCORE',
    diffLabel: 'GAP',
    invalidMsg: 'Enter both times (14000 or 1:40.00) and a penalty of 0 or more.',
    fasterMsg: 'Your time is faster than the winner’s. Check both times.',
  },
  fr: {
    kicker: 'CALCUL INSTANTANÉ · P = ((Tx / T0) − 1) × F + PÉNALITÉ',
    discLabel: 'DISCIPLINE',
    leaderLabel: 'VAINQUEUR (T0)',
    racerLabel: 'VOTRE TEMPS (Tx)',
    penaltyLabel: 'PÉNALITÉ COURSE',
    racePtsLabel: 'PTS COURSE',
    totalPtsLabel: 'SCORE FIS TOTAL',
    diffLabel: 'ÉCART',
    invalidMsg: 'Entrez les deux temps (14000 ou 1:40,00) et une pénalité de 0 ou plus.',
    fasterMsg: 'Votre temps est plus rapide que celui du vainqueur. Vérifiez les deux temps.',
  },
} as const;

export function FisCalculatorPageShell({
  routeLocale,
}: FisCalculatorPageShellProps) {
  const setLocale = useRunStore((s) => s.setLocale);
  const health = useHubStore((s) => s.health);
  const setHealth = useHubStore((s) => s.setHealth);

  const copy = CALC_GUIDE_COPY[routeLocale];
  const qc = QUICK_COPY[routeLocale];

  const [quickDisc, setQuickDisc] = useState<string>('GS');
  const [quickLeader, setQuickLeader] = useState<string>('1:40.00');
  const [quickRacer, setQuickRacer] = useState<string>('1:41.00');
  const [quickPenalty, setQuickPenalty] = useState<string>('24.85');

  const quickOut = useMemo(() => {
    const pen = parseLocaleNumber(quickPenalty);
    if (pen === undefined || pen < 0) return null;
    return computeRacePointsLocal({
      discipline: quickDisc,
      leaderDisplay: quickLeader,
      racerDisplay: quickRacer,
      penalty: pen,
    });
  }, [quickDisc, quickLeader, quickRacer, quickPenalty]);

  const isFasterThanWinner =
    (parseTypedTimeToMs(quickRacer) ?? Infinity) <
    (parseTypedTimeToMs(quickLeader) ?? 0);

  // Align client shell chrome (TimingRail) with the route's canonical SSR language
  useEffect(() => {
    setLocale(routeLocale);
  }, [routeLocale, setLocale]);

  // Fetch FIS list health badge if not already loaded in store
  useEffect(() => {
    if (health) return;
    const controller = new AbortController();
    fetch('/api/hub/health', { cache: 'no-store', signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<HealthResponse>;
      })
      .then((json) => {
        setHealth(json, false);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setHealth(null, true);
      });
    return () => {
      controller.abort();
    };
  }, [health, setHealth]);

  return (
    <div className="hub-container hub-cockpit fis-calc-page">
      <header className="hub-header hub-cockpit-header fis-calc-header">
        <div className="hub-header-meta">
          <div className="hub-meta-left">
            <span className="hub-page-tag">{copy.pageTag}</span>
          </div>

          <div className="hub-meta-right">
            <Link
              href={copy.switchLocaleHref}
              hrefLang={routeLocale === 'en' ? 'fr' : 'en'}
              className="fis-calc-locale-link"
            >
              {copy.switchLocaleLabel}
            </Link>

            <FisListBadge locale={routeLocale} />
          </div>
        </div>

        <div className="fis-calc-hero-row">
          <div className="fis-calc-hero-copy">
            <h1 className="hub-title">{copy.h1}</h1>
            <p className="fis-calc-subtitle">{copy.subtitle}</p>
          </div>
          <Link
            href={routeLocale === 'fr' ? '/fr/chrono' : '/hub'}
            className="hub-btn hub-btn-secondary fis-calc-live-cta"
          >
            {copy.liveCta}
          </Link>
        </div>

        <nav className="fis-calc-jump-bar" aria-label={copy.quickNavLabel}>
          {copy.quickLinks.map((item) => (
            <a key={item.href} href={item.href} className="fis-calc-jump-link">
              {item.label}
            </a>
          ))}
        </nav>
      </header>

      {/* Instant Forward FIS Race Points Calculator (T0 + Tx + Penalty -> Total FIS Score) */}
      <section className="fis-quick-card" aria-label={qc.kicker}>
        <div className="fis-quick-top">
          <span className="fis-guide-kicker">{qc.kicker}</span>
          {quickOut && (
            <span className="fis-quick-f-badge tabular-nums">
              {quickOut.discipline} · F = {quickOut.fValue}
            </span>
          )}
        </div>

        <div className="fis-quick-grid">
          <div className="fis-quick-field">
            <span className="hub-field-label">{qc.discLabel}</span>
            <div className="fis-quick-disc-row" role="group" aria-label={qc.discLabel}>
              {QUICK_DISCS.map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={quickDisc === d}
                  className={`fis-quick-disc-btn ${quickDisc === d ? 'is-active' : ''}`}
                  onClick={() => setQuickDisc(d)}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          <label className="fis-quick-field">
            <span className="hub-field-label">{qc.leaderLabel}</span>
            <TimeInput
              locale={routeLocale}
              className="hub-input tabular-nums"
              value={quickLeader}
              onChange={setQuickLeader}
            />
          </label>

          <label className="fis-quick-field">
            <span className="hub-field-label">{qc.racerLabel}</span>
            <TimeInput
              locale={routeLocale}
              className="hub-input tabular-nums"
              value={quickRacer}
              onChange={setQuickRacer}
              hint=""
            />
          </label>

          <label className="fis-quick-field">
            <span className="hub-field-label">{qc.penaltyLabel}</span>
            <input
              type="text"
              inputMode="decimal"
              className="hub-input tabular-nums"
              value={quickPenalty}
              onChange={(e) => setQuickPenalty(e.target.value)}
            />
          </label>
        </div>

        {quickOut && !isFasterThanWinner ? (
          <div className="fis-quick-readout tabular-nums" aria-live="polite">
            <div className="fis-quick-metric">
              <span className="hub-field-label">{qc.diffLabel}</span>
              <span className="fis-quick-val">
                {formatTimeDisplayLocale(quickOut.diffDisplay, routeLocale)}
              </span>
            </div>
            <div className="fis-quick-metric">
              <span className="hub-field-label">{qc.racePtsLabel}</span>
              <span className="fis-quick-val">
                {formatDecimal(quickOut.racePoints, routeLocale, 2)}
              </span>
            </div>
            <div className="fis-quick-metric is-total">
              <span className="hub-field-label">{qc.totalPtsLabel}</span>
              <span className="fis-quick-val is-accent">
                {formatDecimal(quickOut.totalFisPoints, routeLocale, 2)}
              </span>
            </div>
          </div>
        ) : (
          <p className="fis-quick-error" role="status">
            {isFasterThanWinner ? qc.fasterMsg : qc.invalidMsg}
          </p>
        )}
      </section>

      <div className="hub-workspace">
        <CalcSuite locale={routeLocale} />
      </div>
    </div>
  );
}
