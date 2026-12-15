'use client';

import { Fragment, useEffect, useId, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRunStore, type Locale } from '@/data/runStore';
import {
  computeTargetTimeLocal,
  simulateNextListLocal,
} from '@/lib/fisMathClient';
import {
  formatDecimal,
  formatTimeDisplayLocale,
  parseLocaleNumber,
} from '@/lib/formatLocale';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { getHubCopy, HUB_COPY } from './hubCopy';
import {
  DEFAULT_PENALTY_ROWS,
  useHubStore,
  type CalcSubTab,
} from './hubStore';
import { PointsDeltaBadge } from './PointsDeltaBadge';
import type { PenaltyCalcResponse, TargetTimeResponse } from './types';

const PenaltyBreakdown = dynamic(() =>
  import('./PenaltyBreakdown').then((m) => m.PenaltyBreakdown)
);

interface CalcSuiteProps {
  locale: Locale;
  isStandaloneCalc?: boolean;
  prefillTarget?: {
    discipline: string;
    leaderDisplay: string;
    penalty: number;
    run1Display?: string;
    targetPts?: number;
    nonce?: number;
  } | null;
}

const PENALTY_STATUSES = ['QLF', 'DNF1', 'DNF2', 'DNS', 'DSQ'] as const;
const PENALTY_CATEGORIES = [
  'WC',
  'OWG',
  'WSC',
  'WJC',
  'NAC',
  'EC',
  'EQUA',
  'SAC',
  'ANC',
  'FEC',
  'NC',
  'FIS',
  'NJR',
  'NJC',
  'JUN',
  'UNI',
  'CHL',
  'CIT',
  'ENL',
] as const;

function parseOptionalNumber(raw: string): number | undefined {
  return parseLocaleNumber(raw);
}

/**
 * Compute the highest single new race score (centisecond precision) that,
 * when added to `existingScores`, yields a simulated list <= `desiredTarget`.
 */
function solveSingleRaceNeeded(params: {
  discipline: string;
  season: number;
  existingScores: number[];
  desiredTarget: number;
}): { state: 'achieved' | 'achievable' | 'impossible'; scoreNeeded: number | null } {
  const { discipline, season, existingScores, desiredTarget } = params;
  if (!Number.isFinite(desiredTarget) || desiredTarget < 0) {
    return { state: 'impossible', scoreNeeded: null };
  }

  const currentSim = simulateNextListLocal({
    discipline,
    season,
    results: existingScores,
  });
  if (
    currentSim.simulated_points !== null &&
    currentSim.simulated_points <= desiredTarget
  ) {
    return { state: 'achieved', scoreNeeded: null };
  }

  // Verify best possible single race (0.00)
  const bestPossible = simulateNextListLocal({
    discipline,
    season,
    results: [...existingScores, 0],
  });
  if (
    bestPossible.simulated_points === null ||
    bestPossible.simulated_points > desiredTarget
  ) {
    return { state: 'impossible', scoreNeeded: null };
  }

  // Binary search in centiseconds [0 .. 99900] for exact highest passing score
  let lo = 0;
  let hi = 99900;
  let bestCs = 0;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const candidate = mid / 100;
    const sim = simulateNextListLocal({
      discipline,
      season,
      results: [...existingScores, candidate],
    });
    if (sim.simulated_points !== null && sim.simulated_points <= desiredTarget) {
      bestCs = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  return {
    state: 'achievable',
    scoreNeeded: Number((bestCs / 100).toFixed(2)),
  };
}

export function CalcSuite({
  locale,
  isStandaloneCalc = false,
  prefillTarget,
}: CalcSuiteProps) {
  const fullCopy = getHubCopy(locale);
  const t = HUB_COPY[locale].calc;
  const hatchId = useId();
  const hubTheme = useRunStore((s) => s.hubTheme);
  const toggleHubTheme = useRunStore((s) => s.toggleHubTheme);

  const subTab = useHubStore((s) => s.calcSubTab);
  const setSubTab = useHubStore((s) => s.setCalcSubTab);
  const calcDeepLinkMeta = useHubStore((s) => s.calcDeepLinkMeta);

  // Target Time store fields
  const targetDisc = useHubStore((s) => s.targetDisc);
  const leaderTime = useHubStore((s) => s.leaderTime);
  const targetPenalty = useHubStore((s) => s.targetPenalty);
  const targetPts = useHubStore((s) => s.targetPts);
  const run1Time = useHubStore((s) => s.run1Time);
  const setTargetField = useHubStore((s) => s.setTargetField);

  // List Simulator store fields
  const simDisc = useHubStore((s) => s.simDisc);
  const setSimDisc = useHubStore((s) => s.setSimDisc);
  const simSeason = useHubStore((s) => s.simSeason);
  const setSimSeason = useHubStore((s) => s.setSimSeason);
  const simScores = useHubStore((s) => s.simScores);
  const setSimScores = useHubStore((s) => s.setSimScores);
  const simCurrentPts = useHubStore((s) => s.simCurrentPts);
  const setSimCurrentPts = useHubStore((s) => s.setSimCurrentPts);
  const simReverseTarget = useHubStore((s) => s.simReverseTarget);
  const setSimReverseTarget = useHubStore((s) => s.setSimReverseTarget);
  const simAthleteLabel = useHubStore((s) => s.simAthleteLabel);

  // Manual Penalty Sandbox store fields
  const penDisc = useHubStore((s) => s.penDisc);
  const penGender = useHubStore((s) => s.penGender);
  const penCat = useHubStore((s) => s.penCat);
  const setPenField = useHubStore((s) => s.setPenField);
  const penSeason = useHubStore((s) => s.penSeason);
  const setPenSeason = useHubStore((s) => s.setPenSeason);
  const penRows = useHubStore((s) => s.penRows);
  const setPenRows = useHubStore((s) => s.setPenRows);
  const penOut = useHubStore((s) => s.penOut);
  const setPenOut = useHubStore((s) => s.setPenOut);
  const penSourceLabel = useHubStore((s) => s.penSourceLabel);

  const [serverTargetOut, setServerTargetOut] =
    useState<TargetTimeResponse | null>(null);
  const [newScoreDraft, setNewScoreDraft] = useState<string>('');
  const [penErr, setPenErr] = useState<string | null>(null);
  const [penBusy, setPenBusy] = useState<boolean>(false);
  const [dismissedNonce, setDismissedNonce] = useState<number | null>(null);

  // Zero-latency instant client-side Target Time computation
  const liveTargetOut = useMemo(() => {
    const penVal = parseOptionalNumber(targetPenalty);
    const ptsVal = parseOptionalNumber(targetPts);
    if (penVal === undefined || ptsVal === undefined) return null;
    return computeTargetTimeLocal({
      discipline: targetDisc,
      leaderDisplay: leaderTime,
      penalty: penVal,
      targetFisPoints: ptsVal,
      run1Display: run1Time || undefined,
    });
  }, [targetDisc, leaderTime, targetPenalty, targetPts, run1Time]);

  const displayedTargetOut = liveTargetOut ?? serverTargetOut;

  // Silent server verification on prefill handoff from RACE
  useEffect(() => {
    if (!prefillTarget) return;
    let active = true;
    fetch('/api/hub/calc/target', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        discipline: prefillTarget.discipline,
        leader_time_display: prefillTarget.leaderDisplay.trim(),
        penalty: prefillTarget.penalty,
        target_fis_points:
          prefillTarget.targetPts ?? parseOptionalNumber(targetPts) ?? 0,
        run1_display: prefillTarget.run1Display?.trim() || undefined,
      }),
    })
      .then((res) => (res.ok ? (res.json() as Promise<TargetTimeResponse>) : null))
      .then((json) => {
        if (active && json) setServerTargetOut(json);
      })
      .catch(() => {
        // Client-side exact math remains primary
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefillTarget]);

  // Custom Swiss Precision Slider geometry (includes visible Below Penalty floor zone!)
  const penaltyNum = Math.max(0, parseOptionalNumber(targetPenalty) ?? 23);
  const targetNum = parseOptionalNumber(targetPts) ?? penaltyNum + 10;
  const domainMin = Math.max(0, Math.floor((penaltyNum - 12) / 5) * 5);
  const domainMax = Math.max(
    penaltyNum + 65,
    Math.ceil((Math.max(targetNum, penaltyNum + 45) + 15) / 5) * 5
  );
  const sliderVal = Math.min(domainMax, Math.max(domainMin, targetNum));
  const domainSpan = Math.max(1, domainMax - domainMin);

  const SVG_W = 400;
  const SVG_H = 40;
  const PAD_X = 10;
  const TRACK_W = SVG_W - PAD_X * 2;
  const valToX = (v: number) => PAD_X + ((v - domainMin) / domainSpan) * TRACK_W;
  const penaltyX = valToX(Math.min(domainMax, Math.max(domainMin, penaltyNum)));
  const thumbX = valToX(sliderVal);
  const isUnachievable = targetNum < penaltyNum;

  const sliderTicks = useMemo(() => {
    const step = domainSpan > 90 ? 20 : 10;
    const start = Math.ceil(domainMin / step) * step;
    const out: number[] = [];
    for (let v = start; v <= domainMax; v += step) {
      out.push(v);
    }
    return out;
  }, [domainMin, domainMax, domainSpan]);

  // Zero-latency instant client-side Next-List Simulator
  const liveSimOut = useMemo(() => {
    return simulateNextListLocal({
      discipline: simDisc,
      season: simSeason,
      results: simScores,
      currentListPoints: parseOptionalNumber(simCurrentPts),
      locale,
    });
  }, [simDisc, simSeason, simScores, simCurrentPts, locale]);

  const sortedIndexedScores = useMemo(() => {
    return simScores
      .map((val, origIdx) => ({ val, origIdx }))
      .sort((a, b) => a.val - b.val);
  }, [simScores]);

  const reverseOutcome = useMemo(() => {
    const desired = parseOptionalNumber(simReverseTarget);
    if (desired === undefined) return null;
    return solveSingleRaceNeeded({
      discipline: simDisc,
      season: simSeason,
      existingScores: simScores,
      desiredTarget: desired,
    });
  }, [simDisc, simSeason, simScores, simReverseTarget]);

  const parseScoresInput = (raw: string): number[] => {
    const tokens = raw.includes(';') || /\s/.test(raw.trim())
      ? raw.split(/[;\s]+/)
      : raw.split(/,(?!\d{1,2}\b)/);
    return tokens
      .map((s) => s.trim().replace(',', '.'))
      .filter(Boolean)
      .map((s) => Number(s))
      .filter((n) => Number.isFinite(n) && n >= 0 && n <= 999)
      .map((n) => Number(n.toFixed(2)));
  };

  const handleAddScores = (raw: string) => {
    const nums = parseScoresInput(raw);
    if (nums.length === 0) return;
    setSimScores([...simScores, ...nums]);
    setNewScoreDraft('');
  };

  const handlePasteScores = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted =
      e.clipboardData?.getData('text/plain') ||
      e.clipboardData?.getData('text') ||
      '';
    if (!/[,\s;]/.test(pasted)) return;
    const nums = parseScoresInput(pasted);
    if (nums.length === 0) return;
    e.preventDefault();
    setSimScores([...simScores, ...nums]);
    setNewScoreDraft('');
  };

  const handleRemoveScore = (origIdx: number) => {
    setSimScores(simScores.filter((_, i) => i !== origIdx));
  };

  const handlePenaltySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPenBusy(true);
    setPenErr(null);
    try {
      const res = await fetch('/api/hub/calc/penalty', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          discipline: penDisc,
          gender: penGender,
          category: penCat,
          season: penSeason,
          competitors: penRows.map((r) => ({
            bib: parseOptionalNumber(r.bib),
            name: r.name.trim() || 'RACER',
            list_points: parseOptionalNumber(r.list_points),
            time_display: r.time_display.trim() || undefined,
            status: r.status || 'QLF',
          })),
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `HTTP ${res.status}`);
      }
      setPenOut((await res.json()) as PenaltyCalcResponse);
    } catch (err) {
      setPenErr(err instanceof Error ? err.message : t.penError);
    } finally {
      setPenBusy(false);
    }
  };

  const penCompetitors = penOut
    ? penOut.competitor_results ?? penOut.competitors ?? []
    : [];

  const rawCalcStatus = useMemo(() => {
    if (subTab === 'TARGET') {
      if (!displayedTargetOut) return '';
      return `${t.targetTotalOut}: ${formatTimeDisplayLocale(
        displayedTargetOut.target_time_display,
        locale
      )} · ${t.targetRun2Out}: ${formatTimeDisplayLocale(
        displayedTargetOut.run2_needed_display,
        locale
      )} (${formatDecimal(sliderVal, locale, 2)} ${t.fisPtsUnit})`;
    }
    if (subTab === 'SIM') {
      return `${t.simOutPts}: ${formatDecimal(
        liveSimOut.simulated_points,
        locale,
        2
      )}`;
    }
    if (penOut?.penalty) {
      const val =
        penOut.penalty.applied_penalty ?? penOut.penalty.raw_calc ?? null;
      return typeof val === 'number'
        ? `${t.tabPenalty}: ${formatDecimal(val, locale, 2)} ${t.fisPtsUnit}`
        : '';
    }
    return '';
  }, [
    subTab,
    displayedTargetOut,
    liveSimOut.simulated_points,
    penOut,
    sliderVal,
    locale,
    t,
  ]);
  const debouncedCalcStatus = useDebouncedValue(rawCalcStatus, 350);

  const subTabsElement = (
    <div className="hub-subtabs" role="tablist" aria-label={t.subTabsAria}>
      {(
        [
          ['TARGET', t.tabTarget],
          ['SIM', t.tabSim],
          ['PENALTY', t.tabPenalty],
        ] as Array<[CalcSubTab, string]>
      ).map(([id, label]) => (
        <Fragment key={id}>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === id}
            className={`hub-subtab-btn ${subTab === id ? 'is-active' : ''}`}
            onClick={() => setSubTab(id)}
          >
            {label}
          </button>{' '}
        </Fragment>
      ))}
    </div>
  );

  return (
    <section className="hub-panel hub-calc-suite" aria-label={t.sectionAria}>
      {/* Segmented Hairline Sub-Tabs (+ mobile thumb-zone dock on standalone calculator route) */}
      {isStandaloneCalc ? (
        <div
          className="hub-thumb-dock is-calc-dock"
          role="region"
          aria-label={fullCopy.thumbDock.calcDockAria}
        >
          {subTabsElement}
          <button
            type="button"
            className={`hub-thumb-theme-btn ${
              hubTheme === 'snow' ? 'is-snow' : ''
            }`}
            aria-pressed={hubTheme === 'snow'}
            aria-label={
              hubTheme === 'snow' ? fullCopy.darkModeAria : fullCopy.snowModeAria
            }
            onClick={() => toggleHubTheme()}
          >
            <span aria-hidden="true">{hubTheme === 'snow' ? '◐' : '○'}</span>
            <span>
              {hubTheme === 'snow'
                ? fullCopy.darkModeLabel
                : fullCopy.snowModeLabel}
            </span>
          </button>
        </div>
      ) : (
        subTabsElement
      )}

      {/* ================= INSTRUMENT 1: TARGET TIME + RUN 2 ================= */}
      {subTab === 'TARGET' && (
        <article className="hub-instrument-panel">
          <div className="hub-instrument-head">
            <h2 className="hub-card-title">{t.targetTitle}</h2>
            <span className="hub-live-sync-pill">
              <span className="hub-sync-sq" aria-hidden="true" />
              {t.liveSyncedBadge}
            </span>
          </div>

          {calcDeepLinkMeta && calcDeepLinkMeta.nonce !== dismissedNonce && (
            <div className="hub-deeplink-banner" role="status">
              <span>
                {calcDeepLinkMeta.isRun1Doubled
                  ? fullCopy.calcDeepLink.bannerDoubled
                  : fullCopy.calcDeepLink.bannerStandard}
              </span>
              <button
                type="button"
                className="hub-btn hub-btn-sm hub-btn-secondary"
                onClick={() => setDismissedNonce(calcDeepLinkMeta.nonce)}
              >
                {fullCopy.calcDeepLink.clearBanner}
              </button>
            </div>
          )}

          <div className="hub-calc-split">
            {/* Left Column: Precision Inputs */}
            <form
              id="target-form"
              className="hub-calc-controls"
              onSubmit={(e) => e.preventDefault()}
            >
              <div className="hub-form-grid">
                <div className="hub-field">
                  <label htmlFor="target-disc" className="hub-field-label">
                    {t.targetDiscipline}
                  </label>
                  <select
                    id="target-disc"
                    className="hub-select"
                    value={targetDisc}
                    onChange={(e) => setTargetField('targetDisc', e.target.value)}
                  >
                    <option value="GS">GS</option>
                    <option value="SL">SL</option>
                    <option value="SG">SG</option>
                    <option value="DH">DH</option>
                    <option value="AC">AC</option>
                  </select>
                </div>

                <div className="hub-field">
                  <label htmlFor="target-leader" className="hub-field-label">
                    {t.targetLeader}
                  </label>
                  <input
                    id="target-leader"
                    type="text"
                    className="hub-input"
                    value={leaderTime}
                    onChange={(e) => setTargetField('leaderTime', e.target.value)}
                  />
                </div>

                <div className="hub-field">
                  <label htmlFor="target-penalty" className="hub-field-label">
                    {t.targetPenalty}
                  </label>
                  <input
                    id="target-penalty"
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    className="hub-input"
                    value={targetPenalty}
                    onChange={(e) => setTargetField('targetPenalty', e.target.value)}
                  />
                </div>

                <div className="hub-field">
                  <label htmlFor="target-pts" className="hub-field-label">
                    {t.targetPts}
                  </label>
                  <input
                    id="target-pts"
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    className="hub-input"
                    value={targetPts}
                    onChange={(e) => setTargetField('targetPts', e.target.value)}
                  />
                </div>

                <div className="hub-field hub-field-wide">
                  <label htmlFor="target-run1" className="hub-field-label">
                    {t.targetRun1}
                  </label>
                  <input
                    id="target-run1"
                    type="text"
                    inputMode="decimal"
                    className="hub-input"
                    value={run1Time}
                    onChange={(e) => setTargetField('run1Time', e.target.value)}
                  />
                </div>
              </div>
            </form>

            {/* Right Column: Oversized Live Readout + Custom Precision Swiss Slider */}
            <div className="hub-calc-readout tabular-nums">
              {displayedTargetOut && !displayedTargetOut.achievable ? (
                <div className="hub-state-box hub-state-error" role="status">
                  {t.targetUnachievable}
                </div>
              ) : displayedTargetOut ? (
                <div className="hub-hero-readout-grid">
                  <div className="hub-hero-kpi is-primary">
                    <span className="hub-stat-label">{t.targetTotalOut}</span>{' '}
                    <span className="hub-stat-value is-hero is-accent">
                      {formatTimeDisplayLocale(
                        displayedTargetOut.target_time_display,
                        locale
                      )}
                    </span>{' '}
                    <span className="hub-stat-sub">
                      {t.targetDiffOut}:{' '}
                      {formatTimeDisplayLocale(
                        displayedTargetOut.diff_behind_leader_display,
                        locale
                      )}
                    </span>
                  </div>{' '}

                  <div className="hub-hero-kpi">
                    <span className="hub-stat-label">{t.targetRun2Out}</span>{' '}
                    <span className="hub-stat-value is-hero is-positive">
                      {formatTimeDisplayLocale(
                        displayedTargetOut.run2_needed_display,
                        locale
                      )}
                    </span>{' '}
                    <span className="hub-stat-sub">
                      {t.targetRacePtsOut}:{' '}
                      {formatDecimal(
                        displayedTargetOut.target_race_points,
                        locale,
                        2
                      )}
                    </span>
                  </div>
                </div>
              ) : null}

              {/* Custom Precision Swiss SVG Track + Accessible Range Overlay */}
              <div className="hub-precision-slider-box">
                <div className="hub-slider-head">
                  <label htmlFor="target-pts-slider" className="hub-field-label">
                    {t.targetSliderLabel}
                  </label>{' '}
                  <span className="hub-slider-head-meta">
                    <span
                      className={`hub-slider-val ${
                        isUnachievable ? 'is-danger-text' : ''
                      }`}
                    >
                      {formatDecimal(sliderVal, locale, 2)} {t.fisPtsUnit}
                    </span>
                    {' · '}
                    <span className="hub-slider-floor-badge">
                      {t.targetFloorLabel} {formatDecimal(penaltyNum, locale, 2)}
                    </span>
                  </span>
                </div>

                <div className="hub-svg-slider-shell">
                  <svg
                    viewBox={`0 0 ${SVG_W} ${SVG_H}`}
                    className="hub-precision-slider-svg"
                    aria-hidden="true"
                  >
                    <defs>
                      <pattern
                        id={hatchId}
                        width="6"
                        height="6"
                        patternUnits="userSpaceOnUse"
                        patternTransform="rotate(45)"
                      >
                        <line
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="6"
                          className="hub-svg-floor-hatch"
                        />
                      </pattern>
                    </defs>

                    {/* Base recessed rail */}
                    <rect
                      x={PAD_X}
                      y={12}
                      width={TRACK_W}
                      height={14}
                      className="hub-svg-track-bg"
                    />

                    {/* Below Penalty Unachievable Floor Zone */}
                    {penaltyX > PAD_X && (
                      <>
                        <rect
                          x={PAD_X}
                          y={12}
                          width={Math.max(0, penaltyX - PAD_X)}
                          height={14}
                          className="hub-svg-floor-fill"
                        />
                        <rect
                          x={PAD_X}
                          y={12}
                          width={Math.max(0, penaltyX - PAD_X)}
                          height={14}
                          fill={`url(#${hatchId})`}
                        />
                      </>
                    )}

                    {/* Active Achievable Range Fill */}
                    {!isUnachievable && thumbX > penaltyX && (
                      <rect
                        x={penaltyX}
                        y={12}
                        width={Math.max(0, thumbX - penaltyX)}
                        height={14}
                        className="hub-svg-active-fill"
                      />
                    )}

                    {/* Tick Marks */}
                    {sliderTicks.map((tick) => {
                      const tx = valToX(tick);
                      return (
                        <line
                          key={tick}
                          x1={tx}
                          x2={tx}
                          y1={26}
                          y2={33}
                          className="hub-svg-tick"
                        />
                      );
                    })}

                    {/* Penalty Floor Vertical Marker */}
                    <line
                      x1={penaltyX}
                      x2={penaltyX}
                      y1={6}
                      y2={30}
                      className="hub-svg-floor-line"
                    />

                    {/* Razor-Sharp Square Swiss Thumb */}
                    <rect
                      x={thumbX - 5}
                      y={8}
                      width={10}
                      height={22}
                      className={`hub-svg-thumb ${
                        isUnachievable ? 'is-danger' : ''
                      }`}
                    />
                    <line
                      x1={thumbX}
                      x2={thumbX}
                      y1={11}
                      y2={27}
                      className="hub-svg-thumb-center"
                    />
                  </svg>

                  <input
                    id="target-pts-slider"
                    type="range"
                    className="hub-range-overlay"
                    min={domainMin}
                    max={domainMax}
                    step={0.05}
                    value={sliderVal}
                    onChange={(e) =>
                      setTargetField('targetPts', Number(e.target.value).toFixed(2))
                    }
                  />
                </div>

                <ol className="hub-slider-ticks tabular-nums" aria-hidden="true">
                  {sliderTicks.map((tick) => (
                    <li key={tick}>{tick}{' '}</li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        </article>
      )}

      {/* ================= INSTRUMENT 2: NEXT-LIST SIMULATOR ================= */}
      {subTab === 'SIM' && (
        <article className="hub-instrument-panel">
          <div className="hub-instrument-head">
            <div className="hub-instrument-title-group">
              <h2 className="hub-card-title">{t.simTitle}</h2>
              {simAthleteLabel && (
                <span className="hub-badge hub-badge-positive">
                  {t.simPreloadedFrom}: {simAthleteLabel}
                </span>
              )}
            </div>
            <span className="hub-live-sync-pill">
              <span className="hub-sync-sq" aria-hidden="true" />
              {t.liveSyncedBadge}
            </span>
          </div>

          <div className="hub-calc-split">
            {/* Left Column: Discipline/Season + Interactive Score Chips */}
            <form
              id="sim-form"
              className="hub-calc-controls"
              onSubmit={(e) => {
                e.preventDefault();
                handleAddScores(newScoreDraft);
              }}
            >
              <div className="hub-form-grid">
                <div className="hub-field">
                  <label htmlFor="sim-discipline" className="hub-field-label">
                    {t.simDiscipline}
                  </label>
                  <select
                    id="sim-discipline"
                    name="discipline"
                    className="hub-select"
                    value={simDisc}
                    onChange={(e) => setSimDisc(e.target.value)}
                  >
                    <option value="GS">GS</option>
                    <option value="SL">SL</option>
                    <option value="SG">SG</option>
                    <option value="DH">DH</option>
                    <option value="AC">AC</option>
                  </select>
                </div>

                <div className="hub-field">
                  <label htmlFor="sim-season" className="hub-field-label">
                    {t.simSeason}
                  </label>
                  <select
                    id="sim-season"
                    name="season"
                    className="hub-select"
                    value={simSeason}
                    onChange={(e) => setSimSeason(Number(e.target.value))}
                  >
                    <option value={2027}>2027</option>
                    <option value={2026}>2026</option>
                  </select>
                </div>

                <div className="hub-field hub-field-wide">
                  <label htmlFor="sim-results" className="hub-field-label">
                    {t.simResults}
                  </label>
                  <div className="hub-search-row">
                    <input
                      id="sim-results"
                      name="results"
                      type="text"
                      inputMode="decimal"
                      className="hub-input"
                      placeholder={t.simResultsHint}
                      value={newScoreDraft}
                      onChange={(e) => setNewScoreDraft(e.target.value)}
                      onPaste={handlePasteScores}
                    />
                    <button
                      type="submit"
                      className="hub-btn hub-btn-accent hub-btn-sm"
                      aria-label={t.simAddScoreAria}
                    >
                      {t.simAddScoreBtn}
                    </button>
                  </div>
                </div>

                <div className="hub-field hub-field-wide">
                  <label htmlFor="sim-current" className="hub-field-label">
                    {t.simCurrent}
                  </label>
                  <input
                    id="sim-current"
                    name="current_list_points"
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    className="hub-input"
                    value={simCurrentPts}
                    onChange={(e) => setSimCurrentPts(e.target.value)}
                  />
                </div>
              </div>

              {/* Interactive Score Chips (Counting vs Dropped + Missing Slot Gauges) */}
              <div className="hub-score-chips-wrap tabular-nums">
                <div className="hub-score-chips-head">
                  <span className="hub-field-label">
                    {t.simOutSlots}: {Math.min(simScores.length, liveSimOut.counting_slots)}/
                    {liveSimOut.counting_slots}
                  </span>
                  {simScores.length > 0 && (
                    <button
                      type="button"
                      className="hub-watchlist-clear"
                      onClick={() => setSimScores([])}
                    >
                      {t.simClearScores}
                    </button>
                  )}
                </div>

                <div className="hub-score-chips-list">
                  {sortedIndexedScores.map(({ val, origIdx }, rankIdx) => {
                    const isCounting = rankIdx < liveSimOut.counting_slots;
                    return (
                      <div
                        key={`${origIdx}-${val}`}
                        className={`hub-score-chip ${
                          isCounting ? 'is-counting' : 'is-dropped'
                        }`}
                      >
                        <div className="hub-score-chip-meta">
                          <span className="hub-score-chip-val">
                            {formatDecimal(val, locale, 2)}
                          </span>{' '}
                          <span className="hub-score-chip-tag">
                            {isCounting ? t.simCountingTag : t.simDroppedTag}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="hub-score-chip-remove"
                          aria-label={`${t.simRemoveScoreAria} ${formatDecimal(val, locale, 2)}`}
                          onClick={() => handleRemoveScore(origIdx)}
                        >
                          ×
                        </button>
                      </div>
                    );
                  })}

                  {Array.from({
                    length: Math.max(
                      0,
                      liveSimOut.counting_slots - simScores.length
                    ),
                  }).map((_, emptyIdx) => (
                    <div
                      key={`empty-${emptyIdx}`}
                      className="hub-score-slot-empty"
                      aria-hidden="true"
                    >
                      {t.simEmptySlotTag}
                    </div>
                  ))}
                </div>
              </div>
            </form>

            {/* Right Column: Projected List Readout + Reverse Target Simulator */}
            <div className="hub-calc-readout tabular-nums">
              <div className="hub-hero-readout-grid">
                <div className="hub-hero-kpi is-primary">
                  <span className="hub-stat-label">{t.simOutPts}</span>{' '}
                  <span className="hub-stat-value is-hero is-accent">
                    {formatDecimal(liveSimOut.simulated_points, locale, 2)}
                  </span>{' '}
                  <span className="hub-stat-sub">
                    {t.simOutAvg}:{' '}
                    {formatDecimal(liveSimOut.raw_average, locale, 2)} · ×
                    {formatDecimal(liveSimOut.multiplier, locale, 2)}
                  </span>
                </div>{' '}

                <div className="hub-hero-kpi">
                  <span className="hub-stat-label">{t.simOutDelta}</span>{' '}
                  {liveSimOut.delta_vs_current !== null ? (
                    <PointsDeltaBadge
                      delta={liveSimOut.delta_vs_current}
                      locale={locale}
                      variant="inline"
                      className="hub-stat-value is-hero"
                    />
                  ) : (
                    <span className="hub-stat-value is-hero">—</span>
                  )}{' '}
                  <span className="hub-stat-sub">
                    {t.simOutMult}: ×{formatDecimal(liveSimOut.multiplier, locale, 2)}
                  </span>
                </div>
              </div>

              {liveSimOut.penalty_note && (
                <div
                  className={`hub-note-bar ${
                    liveSimOut.multiplier > 1 ? 'is-warning' : 'is-positive'
                  }`}
                >
                  {liveSimOut.penalty_note}
                </div>
              )}

              {/* Reverse Target Simulator */}
              <div className="hub-reverse-box">
                <div className="hub-reverse-head">
                  <span className="hub-field-label">{t.simReverseTitle}</span>
                  <p className="hub-reverse-desc">{t.simReverseDesc}</p>
                </div>

                <div className="hub-reverse-row">
                  <div className="hub-field">
                    <label htmlFor="sim-reverse-target" className="hub-field-label">
                      {t.simReverseLabel}
                    </label>
                    <input
                      id="sim-reverse-target"
                      type="number"
                      inputMode="decimal"
                      step="0.5"
                      className="hub-input"
                      value={simReverseTarget}
                      onChange={(e) => setSimReverseTarget(e.target.value)}
                    />
                  </div>

                  <div className="hub-reverse-output">
                    <span className="hub-field-label">
                      {t.simReverseOutLabel}
                    </span>
                    {reverseOutcome?.state === 'achieved' ? (
                      <span className="hub-reverse-val is-positive">
                        {t.simReverseAchieved}
                      </span>
                    ) : reverseOutcome?.state === 'achievable' &&
                      reverseOutcome.scoreNeeded !== null ? (
                      <span className="hub-reverse-val is-positive">
                        ≤ {formatDecimal(reverseOutcome.scoreNeeded, locale, 2)} PTS
                      </span>
                    ) : (
                      <span className="hub-reverse-val is-danger">
                        {t.simReverseImpossible}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </article>
      )}

      {/* ================= INSTRUMENT 3: MANUAL PENALTY SANDBOX ================= */}
      {subTab === 'PENALTY' && (
        <article className="hub-instrument-panel">
          <div className="hub-instrument-head">
            <div className="hub-instrument-title-group">
              <h2 className="hub-card-title">{t.penTitle}</h2>
              {penSourceLabel && (
                <span className="hub-badge hub-badge-warning">
                  {t.penSourceTag}: {penSourceLabel}
                </span>
              )}
            </div>
            <button
              type="button"
              className="hub-btn hub-btn-sm hub-btn-secondary"
              onClick={() => {
                setPenRows(DEFAULT_PENALTY_ROWS);
                setPenOut(null);
              }}
            >
              {t.penResetBtn}
            </button>
          </div>

          <form className="hub-form" onSubmit={handlePenaltySubmit}>
            <div className="hub-form-grid hub-pen-meta-grid">
              <div className="hub-field">
                <label htmlFor="pen-disc" className="hub-field-label">
                  {t.targetDiscipline}
                </label>
                <select
                  id="pen-disc"
                  className="hub-select"
                  value={penDisc}
                  onChange={(e) => setPenField('penDisc', e.target.value)}
                >
                  <option value="GS">GS</option>
                  <option value="SL">SL</option>
                  <option value="SG">SG</option>
                  <option value="DH">DH</option>
                  <option value="AC">AC</option>
                </select>
              </div>

              <div className="hub-field">
                <label htmlFor="pen-gender" className="hub-field-label">
                  {t.penGender}
                </label>
                <select
                  id="pen-gender"
                  className="hub-select"
                  value={penGender}
                  onChange={(e) => setPenField('penGender', e.target.value)}
                >
                  <option value="M">{t.penGenderMen}</option>
                  <option value="W">{t.penGenderWomen}</option>
                </select>
              </div>

              <div className="hub-field">
                <label htmlFor="pen-cat" className="hub-field-label">
                  {t.penCategory}
                </label>
                <select
                  id="pen-cat"
                  className="hub-select"
                  value={penCat}
                  onChange={(e) => setPenField('penCat', e.target.value)}
                >
                  {(PENALTY_CATEGORIES.includes(
                    penCat as (typeof PENALTY_CATEGORIES)[number]
                  )
                    ? PENALTY_CATEGORIES
                    : [penCat, ...PENALTY_CATEGORIES]
                  ).map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="hub-field">
                <label htmlFor="pen-season" className="hub-field-label">
                  {t.simSeason}
                </label>
                <select
                  id="pen-season"
                  className="hub-select"
                  value={penSeason}
                  onChange={(e) => setPenSeason(Number(e.target.value))}
                >
                  <option value={2027}>2027</option>
                  <option value={2026}>2026</option>
                </select>
              </div>
            </div>

            <div className="hub-manual-rows">
              <div className="hub-sandbox-head" aria-hidden="true">
                <span>{t.penBibPlaceholder}</span>
                <span>{t.penNamePlaceholder}</span>
                <span>{t.penPtsPlaceholder}</span>
                <span>{t.penTimePlaceholder}</span>
                <span>{HUB_COPY[locale].race.drawerStatus}</span>
                <span />
              </div>
              {penRows.map((row, idx) => (
                <div key={idx} className="hub-sandbox-row">
                  <input
                    type="text"
                    inputMode="numeric"
                    aria-label={`${t.penBibAria} ${idx + 1}`}
                    className="hub-input hub-sandbox-input"
                    placeholder={t.penBibPlaceholder}
                    value={row.bib}
                    onChange={(e) => {
                      const next = [...penRows];
                      next[idx] = { ...next[idx], bib: e.target.value };
                      setPenRows(next);
                    }}
                  />
                  <input
                    type="text"
                    aria-label={`${t.penNameAria} ${idx + 1}`}
                    className="hub-input hub-sandbox-input"
                    placeholder={t.penNamePlaceholder}
                    value={row.name}
                    onChange={(e) => {
                      const next = [...penRows];
                      next[idx] = { ...next[idx], name: e.target.value };
                      setPenRows(next);
                    }}
                  />
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label={`${t.penPtsAria} ${idx + 1}`}
                    className="hub-input hub-sandbox-input"
                    placeholder={t.penPtsPlaceholder}
                    value={row.list_points}
                    onChange={(e) => {
                      const next = [...penRows];
                      next[idx] = { ...next[idx], list_points: e.target.value };
                      setPenRows(next);
                    }}
                  />
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label={`${t.penTimeAria} ${idx + 1}`}
                    className="hub-input hub-sandbox-input"
                    placeholder={t.penTimePlaceholder}
                    value={row.time_display}
                    onChange={(e) => {
                      const next = [...penRows];
                      next[idx] = { ...next[idx], time_display: e.target.value };
                      setPenRows(next);
                    }}
                  />
                  <select
                    aria-label={`${t.penStatusAria} ${idx + 1}`}
                    className={`hub-select hub-sandbox-input hub-status-select ${
                      row.status !== 'QLF' ? 'is-non-qlf' : ''
                    }`}
                    value={row.status || 'QLF'}
                    onChange={(e) => {
                      const next = [...penRows];
                      next[idx] = { ...next[idx], status: e.target.value };
                      setPenRows(next);
                    }}
                  >
                    {PENALTY_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="hub-btn hub-btn-sm hub-btn-secondary"
                    aria-label={`${t.penRemoveRowAria} ${idx + 1}`}
                    disabled={penRows.length <= 1}
                    onClick={() =>
                      setPenRows(penRows.filter((_, i) => i !== idx))
                    }
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>

            <div className="hub-empty-actions">
              <button
                type="button"
                className="hub-btn hub-btn-secondary"
                onClick={() =>
                  setPenRows([
                    ...penRows,
                    {
                      bib: String(penRows.length + 1),
                      name: `${t.penDefaultRacerPrefix} ${penRows.length + 1}`,
                      list_points: '40.00',
                      time_display: '1:45.50',
                      status: 'QLF',
                    },
                  ])
                }
              >
                {t.penAddRow}
              </button>
              <button
                type="submit"
                className="hub-btn hub-btn-accent"
                disabled={penBusy}
              >
                {t.penRunBtn}
              </button>
            </div>
          </form>

          {penErr && (
            <div className="hub-state-box hub-state-error" role="alert">
              {penErr}
            </div>
          )}

          {penOut && (
            <div className="hub-result-strip">
              <PenaltyBreakdown locale={locale} penalty={penOut.penalty} />
              {penCompetitors.length > 0 && (
                <div className="hub-table-wrap">
                  <table className="hub-table tabular-nums">
                    <thead>
                      <tr>
                        <th>{HUB_COPY[locale].race.colRank}</th>
                        <th>{HUB_COPY[locale].race.colBib}</th>
                        <th>{HUB_COPY[locale].race.colName}</th>
                        <th>{HUB_COPY[locale].race.drawerStatus}</th>
                        <th className="hub-col-num">
                          {HUB_COPY[locale].race.colTotal}
                        </th>
                        <th className="hub-col-num">
                          {HUB_COPY[locale].race.colRacePts}
                        </th>
                        <th className="hub-col-num">
                          {HUB_COPY[locale].race.colExpPts}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {penCompetitors.map((c, idx) => (
                        <tr key={`${c.bib ?? idx}-${c.name}`}>
                          <td className="hub-mono">{c.rank ?? '—'}</td>
                          <td className="hub-mono">{c.bib ?? '—'}</td>
                          <td>{c.name}</td>
                          <td className="hub-mono">{c.status}</td>
                          <td className="hub-mono hub-col-num">
                            {formatTimeDisplayLocale(c.total_display, locale)}
                          </td>
                          <td className="hub-mono hub-col-num">
                            {formatDecimal(c.race_points, locale, 2)}
                          </td>
                          <td className="hub-mono hub-col-num">
                            {formatDecimal(c.expected_fis_points, locale, 2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </article>
      )}

      {/* Compact Race Points vs List Points Reference Strip */}
      <article className="hub-card hub-explainer-card">
        <h2 className="hub-card-title">{t.explainerTitle}</h2>
        <p className="hub-explainer-body">{t.explainerBody}</p>
      </article>

      {/* Earned Contextual Utility-to-Lab Cross-Link */}
      <aside className="hub-shop-bridge" aria-label={t.shopBridgeCta}>
        <p className="hub-shop-bridge-lead">{t.shopBridgeLead}</p>
        <Link
          href={locale === 'fr' ? '/fr/coaching' : '/coaching'}
          className="hub-btn hub-btn-secondary"
        >
          {t.shopBridgeCta}
        </Link>
      </aside>

      <p
        className="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {debouncedCalcStatus}
      </p>
    </section>
  );
}
