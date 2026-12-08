'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRunStore, type Locale } from '@/data/runStore';
import { CALC_GUIDE_COPY } from '@/data/seoData';
import { CalcSuite } from './CalcSuite';
import { HUB_COPY } from './hubCopy';
import { useHubStore } from './hubStore';
import type { HealthResponse } from './types';

interface FisCalculatorPageShellProps {
  routeLocale: Locale;
}

export function FisCalculatorPageShell({
  routeLocale,
}: FisCalculatorPageShellProps) {
  const setLocale = useRunStore((s) => s.setLocale);
  const health = useHubStore((s) => s.health);
  const healthErr = useHubStore((s) => s.healthErr);
  const setHealth = useHubStore((s) => s.setHealth);

  const copy = CALC_GUIDE_COPY[routeLocale];
  const hubCopy = HUB_COPY[routeLocale];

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

            <span className={`hub-health-pill ${healthToneClass}`}>
              <span className="hub-status-sq" aria-hidden="true" />
              <span className="hub-health-text">
                {health
                  ? `${health.fis_list.list_name}${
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
            <h1 className="hub-title">{copy.h1}</h1>
            <p className="fis-calc-subtitle">{copy.subtitle}</p>
          </div>
          <Link href="/hub" className="hub-btn hub-btn-secondary fis-calc-live-cta">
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

      <div className="hub-workspace">
        <CalcSuite locale={routeLocale} />
      </div>
    </div>
  );
}
