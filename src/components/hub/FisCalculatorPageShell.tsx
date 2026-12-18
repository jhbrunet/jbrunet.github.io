'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRunStore, type Locale } from '@/data/runStore';
import { computeRacePointsLocal } from '@/lib/fisMathClient';
import {
  formatDecimal,
  formatTimeDisplayLocale,
  parseLocaleNumber,
} from '@/lib/formatLocale';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { scheduleIdle } from '@/lib/yieldToMain';
import { CALC_STATUS_COPY } from './calcCopy';
import { CalcDeepLinkHydrator } from './CalcDeepLinkHydrator';
import { CalcSuite } from './CalcSuite';
import { useHubStore } from './hubStore';
import type { HealthResponse } from './types';

export interface FisCalculatorHeaderCopy {
  pageTag: string;
  h1: string;
  subtitle: string;
  liveCta: string;
  switchLocaleLabel: string;
  switchLocaleHref: string;
  quickNavLabel: string;
  quickLinks: ReadonlyArray<{ href: string; label: string }>;
}

interface FisCalculatorPageShellProps {
  routeLocale: Locale;
  headerCopy: FisCalculatorHeaderCopy;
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
    invalidMsg: 'Enter valid times (e.g. 1:40.00 or 52.34) and penalty ≥ 0.',
  },
  fr: {
    kicker: 'CALCUL INSTANTANÉ · P = ((Tx / T0) − 1) × F + PÉNALITÉ',
    discLabel: 'DISCIPLINE',
    leaderLabel: 'TEMPS VAINQUEUR (T0)',
    racerLabel: 'VOTRE TEMPS (Tx)',
    penaltyLabel: 'PÉNALITÉ COURSE',
    racePtsLabel: 'PTS COURSE',
    totalPtsLabel: 'SCORE FIS TOTAL',
    diffLabel: 'ÉCART',
    invalidMsg: 'Entrez des temps valides (ex. 1:40,00 ou 52,34) et une pénalité ≥ 0.',
  },
} as const;

export function FisCalculatorPageShell({
  routeLocale,
  headerCopy,
}: FisCalculatorPageShellProps) {
  const setLocale = useRunStore((s) => s.setLocale);
  const health = useHubStore((s) => s.health);
  const healthErr = useHubStore((s) => s.healthErr);
  const setHealth = useHubStore((s) => s.setHealth);
  const calcDeepLinkMeta = useHubStore((s) => s.calcDeepLinkMeta);
  const storeTargetDisc = useHubStore((s) => s.targetDisc);
  const storeLeaderTime = useHubStore((s) => s.leaderTime);
  const storeTargetPenalty = useHubStore((s) => s.targetPenalty);

  const copy = headerCopy;
  const hubCopy = CALC_STATUS_COPY[routeLocale];
  const qc = QUICK_COPY[routeLocale];

  const [quickDisc, setQuickDisc] = useState<string>('GS');
  const [quickLeader, setQuickLeader] = useState<string>(() =>
    routeLocale === 'fr' ? '1:40,00' : '1:40.00'
  );
  const [quickRacer, setQuickRacer] = useState<string>(() =>
    routeLocale === 'fr' ? '1:41,00' : '1:41.00'
  );
  const [quickPenalty, setQuickPenalty] = useState<string>(() =>
    routeLocale === 'fr' ? '24,85' : '24.85'
  );

  useEffect(() => {
    if (!calcDeepLinkMeta) return;
    if (storeTargetDisc) setQuickDisc(storeTargetDisc);
    if (storeLeaderTime) {
      setQuickLeader(formatTimeDisplayLocale(storeLeaderTime, routeLocale));
    }
    if (storeTargetPenalty) {
      const parsed = parseLocaleNumber(storeTargetPenalty);
      setQuickPenalty(
        parsed !== undefined
          ? formatDecimal(parsed, routeLocale, 2)
          : storeTargetPenalty
      );
    }
  }, [
    calcDeepLinkMeta,
    storeTargetDisc,
    storeLeaderTime,
    storeTargetPenalty,
    routeLocale,
  ]);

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

  const quickAnnouncement = useMemo(() => {
    if (!quickOut) return qc.invalidMsg;
    return `${quickOut.discipline}: ${qc.racePtsLabel} ${formatDecimal(
      quickOut.racePoints,
      routeLocale,
      2
    )}, ${qc.totalPtsLabel} ${formatDecimal(
      quickOut.totalFisPoints,
      routeLocale,
      2
    )}`;
  }, [quickOut, qc.invalidMsg, qc.racePtsLabel, qc.totalPtsLabel, routeLocale]);

  const debouncedQuickAnnouncement = useDebouncedValue(quickAnnouncement, 350);

  // Align client shell chrome with the route's canonical SSR language
  useEffect(() => {
    setLocale(routeLocale);
  }, [routeLocale, setLocale]);

  // Fetch FIS list health badge during idle if not already loaded in store
  useEffect(() => {
    if (health) return;
    let cancelled = false;
    const controller = new AbortController();
    const cancelIdle = scheduleIdle(() => {
      if (cancelled) return;
      fetch('/api/hub/health', { cache: 'no-store', signal: controller.signal })
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.json() as Promise<HealthResponse>;
        })
        .then((json) => {
          if (!cancelled) setHealth(json, false);
        })
        .catch((err) => {
          if (cancelled || (err instanceof DOMException && err.name === 'AbortError')) return;
          setHealth(null, true);
        });
    }, 1500);
    return () => {
      cancelled = true;
      cancelIdle();
      controller.abort();
    };
  }, [health, setHealth]);

  const isDegraded = Boolean(
    health?.upstream_sources &&
      (health.upstream_sources.live_timing !== 'ok' ||
        health.upstream_sources.fis_ski !== 'ok')
  );

  const healthToneClass = healthErr
    ? 'is-danger'
    : isDegraded
    ? 'is-warning'
    : health
    ? 'is-positive'
    : '';

  const handleDiscKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      setQuickDisc(QUICK_DISCS[(idx + 1) % QUICK_DISCS.length]);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      setQuickDisc(
        QUICK_DISCS[(idx - 1 + QUICK_DISCS.length) % QUICK_DISCS.length]
      );
    }
  };

  return (
    <div className="hub-container hub-cockpit fis-calc-page">
      <CalcDeepLinkHydrator />
      <header className="hub-header hub-cockpit-header fis-calc-header">
        <div className="hub-header-meta">
          <div className="hub-meta-left">
            <p className="hub-page-tag">{copy.pageTag}</p>
          </div>{' '}
          <div className="hub-meta-right">
            <Link
              href={copy.switchLocaleHref}
              prefetch={false}
              hrefLang={routeLocale === 'en' ? 'fr-CA' : 'en-CA'}
              className="fis-calc-locale-link"
            >
              {copy.switchLocaleLabel}
            </Link>{' '}
            <span className={`hub-health-pill ${healthToneClass}`}>
              <span className="hub-status-sq" aria-hidden="true" />{' '}
              <span className="hub-health-text">
                {health
                  ? `${health.fis_list?.list_name || 'FIS 2026/27'}${
                      isDegraded ? ` · ${hubCopy.degradedTag}` : ''
                    }`
                  : healthErr
                  ? hubCopy.listOffline
                  : hubCopy.listLoading}
              </span>
            </span>
          </div>
        </div>

        <div className="fis-calc-hero-row">
          <div className="fis-calc-hero-copy">
            <h1 className="hub-title">{copy.h1}</h1>{' '}
            <p className="fis-calc-subtitle">{copy.subtitle}</p>
          </div>{' '}
          <Link
            href={routeLocale === 'fr' ? '/fr/chrono' : '/hub'}
            prefetch={false}
            className="hub-btn hub-btn-secondary fis-calc-live-cta"
          >
            {copy.liveCta}
          </Link>
        </div>

        <nav className="fis-calc-jump-bar" aria-label={copy.quickNavLabel}>
          {copy.quickLinks.map((item) => (
            <span key={item.href}>
              <a href={item.href} className="fis-calc-jump-link">
                {item.label}
              </a>{' '}
            </span>
          ))}
        </nav>
      </header>

      {/* Instant Forward FIS Race Points Calculator (T0 + Tx + Penalty -> Total FIS Score) */}
      <section className="fis-quick-card" aria-label={qc.kicker}>
        <div className="fis-quick-top">
          <p className="fis-guide-kicker">{qc.kicker}</p>{' '}
          {quickOut && (
            <span className="fis-quick-f-badge tabular-nums">
              {quickOut.discipline} · F = {quickOut.fValue}
            </span>
          )}
        </div>

        <div className="fis-quick-grid">
          <div className="fis-quick-field">
            <p id="quick-disc-label" className="hub-field-label">
              {qc.discLabel}
            </p>{' '}
            <div
              className="fis-quick-disc-row"
              role="radiogroup"
              aria-labelledby="quick-disc-label"
            >
              {QUICK_DISCS.map((d, idx) => (
                <Fragment key={d}>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={quickDisc === d}
                    className={`fis-quick-disc-btn ${quickDisc === d ? 'is-active' : ''}`}
                    onClick={() => setQuickDisc(d)}
                    onKeyDown={(e) => handleDiscKeyDown(e, idx)}
                  >
                    {d}
                  </button>{' '}
                </Fragment>
              ))}
            </div>
          </div>

          <label className="fis-quick-field">
            <span className="hub-field-label">{qc.leaderLabel}</span>{' '}
            <input
              type="text"
              inputMode="decimal"
              className="hub-input tabular-nums"
              value={quickLeader}
              onChange={(e) => setQuickLeader(e.target.value)}
            />
          </label>

          <label className="fis-quick-field">
            <span className="hub-field-label">{qc.racerLabel}</span>{' '}
            <input
              type="text"
              inputMode="decimal"
              className="hub-input tabular-nums"
              value={quickRacer}
              onChange={(e) => setQuickRacer(e.target.value)}
            />
          </label>

          <label className="fis-quick-field">
            <span className="hub-field-label">{qc.penaltyLabel}</span>{' '}
            <input
              type="text"
              inputMode="decimal"
              className="hub-input tabular-nums"
              value={quickPenalty}
              onChange={(e) => setQuickPenalty(e.target.value)}
            />
          </label>
        </div>

        {quickOut ? (
          <div className="fis-quick-readout tabular-nums">
            <div className="fis-quick-metric">
              <span className="hub-field-label">{qc.diffLabel}</span>{' '}
              <span className="fis-quick-val">
                {formatTimeDisplayLocale(quickOut.diffDisplay, routeLocale)}
              </span>
            </div>{' '}
            <div className="fis-quick-metric">
              <span className="hub-field-label">{qc.racePtsLabel}</span>{' '}
              <span className="fis-quick-val">
                {formatDecimal(quickOut.racePoints, routeLocale, 2)}
              </span>
            </div>{' '}
            <div className="fis-quick-metric is-total">
              <span className="hub-field-label">{qc.totalPtsLabel}</span>{' '}
              <span className="fis-quick-val is-accent">
                {formatDecimal(quickOut.totalFisPoints, routeLocale, 2)}
              </span>
            </div>
          </div>
        ) : (
          <p className="fis-quick-error">{qc.invalidMsg}</p>
        )}

        <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {debouncedQuickAnnouncement}
        </p>
      </section>

      <div className="hub-workspace">
        <CalcSuite locale={routeLocale} isStandaloneCalc />
      </div>
    </div>
  );
}
