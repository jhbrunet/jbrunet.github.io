'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRunStore, type Locale } from '@/data/runStore';
import { isCmdOrCtrlK, isEditableTarget } from '@/lib/keyboardGuards';
import { HUB_COPY, HUB_MODES } from './hubCopy';
import {
  useHubStore,
  type RaceSubTab,
  type TargetPrefill,
} from './hubStore';
import { LiveBoard } from './LiveBoard';
import { isFisPointsRace } from './raceTelemetryUtils';
import type { HealthResponse, InitialDailyBoardSnapshot } from './types';

const RaceTelemetry = dynamic(() =>
  import('./RaceTelemetry').then((m) => m.RaceTelemetry)
);
const CalcSuite = dynamic(() =>
  import('./CalcSuite').then((m) => m.CalcSuite)
);
const AthleteLookup = dynamic(() =>
  import('./AthleteLookup').then((m) => m.AthleteLookup)
);

export type { RaceSubTab, TargetPrefill };

interface HubShellProps {
  routeLocale?: Locale;
  initialDailyBoard?: InitialDailyBoardSnapshot;
}

export function HubShell({
  routeLocale,
  initialDailyBoard,
}: HubShellProps = {}) {
  const storeLocale = useRunStore((s) => s.locale);
  const setLocale = useRunStore((s) => s.setLocale);
  const shortcutsEnabled = useRunStore((s) => s.shortcutsEnabled);
  const toggleShortcuts = useRunStore((s) => s.toggleShortcuts);
  const hydrateShortcuts = useRunStore((s) => s.hydrateShortcuts);
  const locale: Locale = routeLocale ?? storeLocale;
  const basePath = routeLocale === 'fr' ? '/fr/chrono' : '/hub';
  const syncFromUrlParams = useHubStore((s) => s.syncFromUrlParams);
  const initializedFromUrlRef = useRef(false);
  const isApplyingPopstateRef = useRef(false);
  const lastNavSigRef = useRef<string>('');
  const t = HUB_COPY[locale];

  const mode = useHubStore((s) => s.mode);
  const setMode = useHubStore((s) => s.setMode);
  const health = useHubStore((s) => s.health);
  const healthErr = useHubStore((s) => s.healthErr);
  const setHealth = useHubStore((s) => s.setHealth);
  const hydrateLocalPrefs = useHubStore((s) => s.hydrateLocalPrefs);

  const myFisCode = useHubStore((s) => s.myFisCode);
  const setMyFisCode = useHubStore((s) => s.setMyFisCode);

  const liveRacesData = useHubStore((s) => s.liveRacesData);
  const liveFisOnly = useHubStore((s) => s.liveFisOnly);

  const selectedRace = useHubStore((s) => s.selectedRace);
  const selectRace = useHubStore((s) => s.selectRace);
  const openDemoMsa = useHubStore((s) => s.openDemoMsa);
  const raceSeasonOverride = useHubStore((s) => s.raceSeasonOverride);
  const setRaceSeasonOverride = useHubStore((s) => s.setRaceSeasonOverride);
  const raceCategoryOverride = useHubStore((s) => s.raceCategoryOverride);
  const setRaceCategoryOverride = useHubStore((s) => s.setRaceCategoryOverride);
  const raceSubTab = useHubStore((s) => s.raceSubTab);
  const setRaceSubTab = useHubStore((s) => s.setRaceSubTab);
  const cachedLiveData = useHubStore((s) => s.cachedLiveData);
  const cachedFisData = useHubStore((s) => s.cachedFisData);
  const cachedRaceKey = useHubStore((s) => s.cachedRaceKey);
  const setRaceDataLoaded = useHubStore((s) => s.setRaceDataLoaded);

  const prefillTarget = useHubStore((s) => s.prefillTarget);
  const openTargetCalc = useHubStore((s) => s.openTargetCalc);

  const athleteQuery = useHubStore((s) => s.athleteQuery);
  const lookupAthlete = useHubStore((s) => s.lookupAthlete);

  const [myFisOpen, setMyFisOpen] = useState(false);
  const [myFisDraft, setMyFisDraft] = useState('');
  const myFisInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    hydrateLocalPrefs();
    hydrateShortcuts();
  }, [hydrateLocalPrefs, hydrateShortcuts]);

  useEffect(() => {
    if (routeLocale) {
      setLocale(routeLocale);
    }
  }, [routeLocale, setLocale]);

  useEffect(() => {
    if (myFisOpen) {
      setMyFisDraft(myFisCode);
      requestAnimationFrame(() => myFisInputRef.current?.focus());
    }
  }, [myFisOpen, myFisCode]);

  const getSelectionSig = (sel: typeof selectedRace) => {
    if (!sel) return '';
    if (sel.kind === 'live') return `lt:${sel.ltId}`;
    if (sel.kind === 'fis-live') return `fislive:${sel.codex}`;
    if (sel.kind === 'feed') return `feed:${sel.provider}:${sel.raceId}`;
    if (sel.kind === 'startlist') return `startlist:${sel.dailyRaceId}`;
    return `fis:${sel.fisRaceId}`;
  };

  // Hydrate initial deep-linked URL state & wire browser Back/Forward popstate sync
  useEffect(() => {
    if (!initializedFromUrlRef.current) {
      initializedFromUrlRef.current = true;
      const initialParams = new URLSearchParams(window.location.search);
      if (initialParams.toString().length > 0) {
        isApplyingPopstateRef.current = true;
        syncFromUrlParams(initialParams);
      }
      const st = useHubStore.getState();
      lastNavSigRef.current = [
        st.mode,
        getSelectionSig(st.selectedRace),
        st.raceSeasonOverride ?? '',
        st.raceCategoryOverride ?? '',
      ].join('|');
    }

    const onPopState = () => {
      const nextParams = new URLSearchParams(window.location.search);
      isApplyingPopstateRef.current = true;
      syncFromUrlParams(nextParams);
      const st = useHubStore.getState();
      lastNavSigRef.current = [
        st.mode,
        getSelectionSig(st.selectedRace),
        st.raceSeasonOverride ?? '',
        st.raceCategoryOverride ?? '',
      ].join('|');
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncFromUrlParams]);

  // Keep URL search params synchronized: pushState for navigation, replaceState for ephemeral q typing
  useEffect(() => {
    if (typeof window === 'undefined' || !initializedFromUrlRef.current) return;

    const navSig = [
      mode,
      getSelectionSig(selectedRace),
      raceSeasonOverride ?? '',
      raceCategoryOverride ?? '',
    ].join('|');

    if (isApplyingPopstateRef.current) {
      isApplyingPopstateRef.current = false;
      lastNavSigRef.current = navSig;
      return;
    }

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
      } else if (selectedRace.kind === 'fis-live') {
        qs.set('fislive', selectedRace.codex);
        if (selectedRace.date) {
          qs.set('date', selectedRace.date);
        }
        if (raceSeasonOverride !== null) {
          qs.set('season', String(raceSeasonOverride));
        }
        if (raceCategoryOverride !== null) {
          qs.set('cat', raceCategoryOverride);
        }
      } else if (selectedRace.kind === 'feed') {
        qs.set('provider', selectedRace.provider);
        qs.set('race', selectedRace.raceId);
      } else if (selectedRace.kind === 'startlist') {
        if (selectedRace.dailyRaceId !== 'local') {
          qs.set('startlist', selectedRace.dailyRaceId);
        }
      } else {
        qs.set('fis', String(selectedRace.fisRaceId));
      }
    }
    if (mode === 'ATHLETES' && athleteQuery.trim()) {
      qs.set('q', athleteQuery.trim());
    }

    const nextUrl = qs.toString() ? `${basePath}?${qs.toString()}` : basePath;
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    const isNavChange = navSig !== lastNavSigRef.current;
    lastNavSigRef.current = navSig;

    if (currentUrl !== nextUrl) {
      const prevState =
        window.history.state && typeof window.history.state === 'object'
          ? window.history.state
          : {};
      const nextState = { ...prevState, hubNav: navSig };
      if (isNavChange) {
        window.history.pushState(nextState, '', nextUrl);
      } else {
        window.history.replaceState(nextState, '', nextUrl);
      }
    }
  }, [
    basePath,
    mode,
    selectedRace,
    raceSeasonOverride,
    raceCategoryOverride,
    athleteQuery,
  ]);

  // Fetch FIS list health once per mount (kept in store across transitions)
  useEffect(() => {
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
  }, [setHealth]);

  // Global keyboard shortcuts: Cmd/Ctrl+K always focuses search; '/' focuses search when jb_shortcuts_v1 is ON
  useEffect(() => {
    const focusHubSearch = () => {
      const searchEl = document.querySelector<HTMLInputElement>(
        '[data-hub-search="true"]'
      );
      if (searchEl) {
        searchEl.focus();
        searchEl.select();
        return true;
      }
      return false;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && myFisOpen) {
        e.preventDefault();
        setMyFisOpen(false);
        return;
      }

      if (isCmdOrCtrlK(e)) {
        e.preventDefault();
        if (!focusHubSearch()) {
          setMode('ATHLETES');
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              focusHubSearch();
            });
          });
        }
        return;
      }

      const isEditing = isEditableTarget(e.target);
      if (e.key === '/' && !isEditing && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (!useRunStore.getState().shortcutsEnabled) return;
        if (focusHubSearch()) {
          e.preventDefault();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [myFisOpen, setMode]);

  const isDegraded = Boolean(
    health?.upstream_sources &&
      (health.upstream_sources.live_timing !== 'ok' ||
        health.upstream_sources.fis_ski !== 'ok')
  );

  const liveNowCount = useMemo(
    () =>
      liveRacesData
        ? liveRacesData.races.filter(
            (r) => r.zone_status === 'L' && (!liveFisOnly || isFisPointsRace(r))
          ).length
        : 0,
    [liveRacesData, liveFisOnly]
  );

  const healthToneClass = healthErr
    ? 'is-danger'
    : isDegraded
    ? 'is-warning'
    : health
    ? 'is-positive'
    : '';

  const handleSaveMyFis = (e: React.FormEvent) => {
    e.preventDefault();
    setMyFisCode(myFisDraft);
    setMyFisOpen(false);
  };

  return (
    <div className="hub-container hub-cockpit">
      <header
        className={`hub-header hub-cockpit-header ${
          mode === 'RACE' ? 'is-race-compact' : ''
        }`}
      >
        <div className="hub-header-meta">
          <div className="hub-meta-left">
            <p className="hub-page-tag">{t.pageTag}</p>{' '}
            <button
              type="button"
              data-shortcuts-toggle="true"
              className={`hub-kbd-hint hub-kbd-toggle ${
                shortcutsEnabled ? '' : 'is-off'
              }`}
              aria-pressed={shortcutsEnabled}
              aria-label={`${
                shortcutsEnabled ? t.kbdHint : t.kbdHintOff
              } — ${t.shortcutsToggleAria}`}
              onClick={() => toggleShortcuts()}
            >
              {shortcutsEnabled ? t.kbdHint : t.kbdHintOff}
            </button>{' '}
            <span className="kbd-chip" aria-hidden="true">
              ⌘K
            </span>
          </div>{' '}
          <div className="hub-meta-right">
            <button
              type="button"
              className={`hub-myfis-trigger ${myFisCode ? 'is-set' : ''}`}
              aria-expanded={myFisOpen}
              onClick={() => setMyFisOpen((v) => !v)}
            >
              <span className="hub-myfis-label">
                {myFisCode ? `${t.myFisLabel} ${myFisCode}` : t.myFisSet}
              </span>
            </button>{' '}
            <span className={`hub-health-pill ${healthToneClass}`}>
              <span className="hub-status-sq" aria-hidden="true" />{' '}
              <span className="hub-health-text">
                {health
                  ? `${health.fis_list?.list_name || 'FIS 2026/27'}${
                      isDegraded ? ` · ${t.degradedTag}` : ''
                    }`
                  : healthErr
                  ? t.listOffline
                  : t.listLoading}
              </span>
            </span>
          </div>
        </div>

        {myFisOpen && (
          <form
            className="hub-myfis-bar"
            aria-label={t.myFisDialogAria}
            onSubmit={handleSaveMyFis}
          >
            <label htmlFor="hub-myfis-input" className="hub-field-label">
              {t.myFisLabel}
            </label>{' '}
            <input
              ref={myFisInputRef}
              id="hub-myfis-input"
              type="text"
              inputMode="numeric"
              className="hub-input hub-myfis-input"
              placeholder={t.myFisPlaceholder}
              value={myFisDraft}
              onChange={(e) => setMyFisDraft(e.target.value)}
            />{' '}
            <div className="hub-myfis-actions">
              <button type="submit" className="hub-btn hub-btn-accent hub-btn-sm">
                {t.myFisSave}
              </button>{' '}
              {myFisCode && (
                <button
                  type="button"
                  className="hub-btn hub-btn-secondary hub-btn-sm"
                  onClick={() => {
                    setMyFisCode('');
                    setMyFisDraft('');
                    setMyFisOpen(false);
                  }}
                >
                  {t.myFisClear}
                </button>
              )}{' '}
              <button
                type="button"
                className="hub-btn hub-btn-secondary hub-btn-sm"
                aria-label={t.race.inspectorCloseAria}
                onClick={() => setMyFisOpen(false)}
              >
                ×
              </button>
            </div>
          </form>
        )}

        <h1 className="hub-title">{t.pageTitle}</h1>

        {/* Architectural Underline Switchboard */}
        <div
          className="hub-switchboard hub-underline-switchboard"
          role="tablist"
          aria-label={t.modesAria}
        >
          {HUB_MODES.map((m) => {
            const isActive = mode === m.id;
            const showLiveDot = m.id === 'LIVE' && liveNowCount > 0;
            const showRaceLoaded = m.id === 'RACE' && selectedRace !== null;
            return (
              <span key={m.id} className="hub-mode-tab-wrap">
                <button
                  id={`hub-tab-${m.id}`}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-controls={`hub-panel-${m.id}`}
                  className={`hub-mode-btn ${isActive ? 'is-active' : ''}`}
                  onClick={() => setMode(m.id)}
                >
                  {showLiveDot && (
                    <span className="hub-tab-pulse-sq" aria-hidden="true" />
                  )}{' '}
                  {showRaceLoaded && !showLiveDot && (
                    <span className="hub-tab-loaded-sq" aria-hidden="true" />
                  )}{' '}
                  <span>{m.label[locale]}</span>{' '}
                  {showLiveDot && (
                    <span className="hub-tab-count tabular-nums">
                      {liveNowCount}
                    </span>
                  )}
                </button>{' '}
              </span>
            );
          })}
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
            initialDailyBoard={initialDailyBoard}
            onSelectRace={(sel) => selectRace(sel)}
            onLoadDemoMsa={openDemoMsa}
            onOpenCalc={() => setMode('CALC')}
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
            onRaceDataLoaded={setRaceDataLoaded}
            onSelectRace={(sel) => selectRace(sel)}
            onBackToLive={() => setMode('LIVE')}
            onLoadDemoMsa={openDemoMsa}
            onOpenTargetCalc={(params) => openTargetCalc(params)}
            onLookupAthlete={(fisCode) => lookupAthlete(fisCode)}
            onOpenCalc={() => setMode('CALC')}
          />
        )}

        {mode === 'CALC' && (
          <CalcSuite locale={locale} prefillTarget={prefillTarget} />
        )}

        {mode === 'ATHLETES' && (
          <AthleteLookup locale={locale} initialQuery={athleteQuery || null} />
        )}
      </div>
    </div>
  );
}
