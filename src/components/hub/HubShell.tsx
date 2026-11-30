'use client';

import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useRunStore } from '@/data/runStore';
import { AthleteLookup } from './AthleteLookup';
import { CalcSuite } from './CalcSuite';
import { HUB_COPY, HUB_MODES } from './hubCopy';
import { LiveBoard } from './LiveBoard';
import { RaceTelemetry } from './RaceTelemetry';
import type {
  FisRaceResponse,
  HealthResponse,
  HubMode,
  LiveRaceResponse,
  RaceSelection,
} from './types';

export type RaceSubTab = 'SHEET' | 'PENALTY' | 'THREATS';

export interface TargetPrefill {
  discipline: string;
  leaderDisplay: string;
  penalty: number;
  run1Display?: string;
  targetPts?: number;
  nonce: number;
}

function parseModeParam(raw: string | null): HubMode | null {
  const up = (raw || '').trim().toUpperCase();
  if (up === 'LIVE' || up === 'RACE' || up === 'CALC' || up === 'ATHLETES') {
    return up;
  }
  return null;
}

export function HubShell() {
  const locale = useRunStore((s) => s.locale);
  const searchParams = useSearchParams();
  const initializedFromUrlRef = useRef(false);
  const t = HUB_COPY[locale];

  const [mode, setMode] = useState<HubMode>('LIVE');
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthErr, setHealthErr] = useState<boolean>(false);
  const [selectedRace, setSelectedRace] = useState<RaceSelection | null>(null);
  const [raceSeasonOverride, setRaceSeasonOverride] = useState<number | null>(null);
  const [raceCategoryOverride, setRaceCategoryOverride] = useState<string | null>(null);
  const [raceSubTab, setRaceSubTab] = useState<RaceSubTab>('SHEET');
  const [cachedLiveData, setCachedLiveData] = useState<LiveRaceResponse | null>(null);
  const [cachedFisData, setCachedFisData] = useState<FisRaceResponse | null>(null);
  const [cachedRaceKey, setCachedRaceKey] = useState<string | null>(null);
  const [prefillTarget, setPrefillTarget] = useState<TargetPrefill | null>(null);
  const [athleteQuery, setAthleteQuery] = useState<string | null>(null);

  // Hydrate deep-linked URL state (e.g. /hub?mode=race&lt=309223&season=2026)
  useEffect(() => {
    if (initializedFromUrlRef.current) return;
    initializedFromUrlRef.current = true;

    const urlMode = parseModeParam(searchParams.get('mode'));
    const ltParam = searchParams.get('lt') || searchParams.get('race');
    const fisParam = searchParams.get('fis');
    const seasonParam = searchParams.get('season');
    const catParam = searchParams.get('cat');
    const qParam = searchParams.get('q');

    if (ltParam && /^\d+$/.test(ltParam)) {
      const ltId = Number(ltParam);
      setSelectedRace({
        kind: 'live',
        ltId,
        sourceType: 'U',
        fisRaceId: ltId === 309223 ? 130671 : null,
        label:
          ltId === 309223
            ? 'Mont Sainte-Anne · GS (2026-04-11)'
            : `Live Race #${ltId}`,
      });
      if (seasonParam && /^\d{4}$/.test(seasonParam)) {
        setRaceSeasonOverride(Number(seasonParam));
      }
      if (catParam) {
        setRaceCategoryOverride(catParam.toUpperCase());
      }
      setMode('RACE');
      return;
    }

    if (fisParam && /^\d+$/.test(fisParam)) {
      const fisId = Number(fisParam);
      setSelectedRace({
        kind: 'fis',
        fisRaceId: fisId,
        label: `FIS Race #${fisId}`,
      });
      setMode('RACE');
      return;
    }

    if (qParam && qParam.trim()) {
      setAthleteQuery(qParam.trim());
      setMode('ATHLETES');
      return;
    }

    if (urlMode) {
      setMode(urlMode);
    }
  }, [searchParams]);

  // Keep URL search params cleanly synchronized for sharing
  useEffect(() => {
    if (typeof window === 'undefined' || !initializedFromUrlRef.current) return;
    const qs = new URLSearchParams();
    if (mode !== 'LIVE') {
      qs.set('mode', mode.toLowerCase());
    }
    if (mode === 'RACE' && selectedRace) {
      if (selectedRace.kind === 'live') {
        qs.set('lt', String(selectedRace.ltId));
        if (raceSeasonOverride !== null) {
          qs.set('season', String(raceSeasonOverride));
        }
        if (raceCategoryOverride !== null) {
          qs.set('cat', raceCategoryOverride);
        }
      } else {
        qs.set('fis', String(selectedRace.fisRaceId));
      }
    }
    if (mode === 'ATHLETES' && athleteQuery) {
      qs.set('q', athleteQuery);
    }
    const nextUrl = qs.toString() ? `/hub?${qs.toString()}` : '/hub';
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (currentUrl !== nextUrl) {
      window.history.replaceState(null, '', nextUrl);
    }
  }, [mode, selectedRace, raceSeasonOverride, raceCategoryOverride, athleteQuery]);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/hub/health', { cache: 'no-store', signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<HealthResponse>;
      })
      .then((json) => {
        setHealth(json);
        setHealthErr(false);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setHealthErr(true);
      });
    return () => {
      controller.abort();
    };
  }, []);

  const selectRace = (sel: RaceSelection) => {
    setSelectedRace(sel);
    setRaceSeasonOverride(null);
    setRaceCategoryOverride(null);
    setMode('RACE');
  };

  const handleLoadDemoMsa = () => {
    selectRace({
      kind: 'live',
      ltId: 309223,
      sourceType: 'U',
      fisRaceId: 130671,
      label: 'Mont Sainte-Anne · GS (2026-04-11)',
    });
  };

  const isDegraded = Boolean(
    health?.upstream_sources &&
      (health.upstream_sources.live_timing !== 'ok' ||
        health.upstream_sources.fis_ski !== 'ok')
  );

  return (
    <div className="hub-container">
      <header
        className={`hub-header ${mode === 'RACE' ? 'is-race-compact' : ''}`}
      >
        <div className="hub-header-meta">
          <span className="hub-page-tag">{t.pageTag}</span>
          <span
            className={`hub-health-pill ${
              isDegraded || healthErr ? 'is-degraded' : ''
            }`}
          >
            {health
              ? `${health.fis_list.list_name}${
                  isDegraded ? ` · ${t.degradedTag}` : ''
                }`
              : healthErr
              ? t.listOffline
              : t.listLoading}
          </span>
        </div>
        <h1 className="hub-title">{t.pageTitle}</h1>

        {/* Single-Mode Switchboard */}
        <div className="hub-switchboard" role="tablist" aria-label={t.modesAria}>
          {HUB_MODES.map((m) => (
            <button
              key={m.id}
              id={`hub-tab-${m.id}`}
              type="button"
              role="tab"
              aria-selected={mode === m.id}
              aria-controls={`hub-panel-${m.id}`}
              className={`hub-mode-btn ${mode === m.id ? 'is-active' : ''}`}
              onClick={() => setMode(m.id)}
            >
              {m.label[locale]}
            </button>
          ))}
        </div>
      </header>

      <div
        className="hub-workspace"
        role="tabpanel"
        id={`hub-panel-${mode}`}
        aria-labelledby={`hub-tab-${mode}`}
      >
        {mode === 'LIVE' && (
          <LiveBoard
            locale={locale}
            onSelectRace={selectRace}
            onLoadDemoMsa={handleLoadDemoMsa}
          />
        )}

        {mode === 'RACE' && (
          <RaceTelemetry
            locale={locale}
            selection={selectedRace}
            seasonOverride={raceSeasonOverride}
            onSeasonChange={setRaceSeasonOverride}
            categoryOverride={raceCategoryOverride}
            onCategoryChange={setRaceCategoryOverride}
            subTab={raceSubTab}
            onSubTabChange={setRaceSubTab}
            liveData={cachedLiveData}
            fisData={cachedFisData}
            loadedRaceKey={cachedRaceKey}
            onRaceDataLoaded={(key, live, fis) => {
              setCachedRaceKey(key);
              setCachedLiveData(live);
              setCachedFisData(fis);
            }}
            onBackToLive={() => setMode('LIVE')}
            onLoadDemoMsa={handleLoadDemoMsa}
            onOpenTargetCalc={(params) => {
              setPrefillTarget({ ...params, nonce: Date.now() });
              setMode('CALC');
            }}
            onLookupAthlete={(fisCode) => {
              setAthleteQuery(fisCode);
              setMode('ATHLETES');
            }}
          />
        )}

        {mode === 'CALC' && (
          <CalcSuite locale={locale} prefillTarget={prefillTarget} />
        )}

        {mode === 'ATHLETES' && (
          <AthleteLookup locale={locale} initialQuery={athleteQuery} />
        )}
      </div>
    </div>
  );
}
