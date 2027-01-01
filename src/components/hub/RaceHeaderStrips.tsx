'use client';

import { memo, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { Locale } from '@/data/runStore';
import { buildCalcDeepLinkHref } from '@/lib/calcDeepLink';
import { formatDecimal, formatTimeDisplayLocale } from '@/lib/formatLocale';
import type { Run1DoubledEstimate } from '@/lib/timing/timingEngine';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { CacheStalenessBadge } from './CacheStalenessBadge';
import { getHubCopy, type HUB_COPY } from './hubCopy';
import type {
  RaceCacheOrigin,
  RaceSubTab,
  TimeDisplayMode,
} from './hubStore';
import { PointsDeltaBadge } from './PointsDeltaBadge';
import {
  formatCompactElapsed,
  formatRacerStatus,
  getTimeGapLevel,
  type ActiveOnCourseItem,
  type NormalizedRacer,
  type SafePdfReport,
  type SyncStatusPill,
} from './raceTelemetryUtils';
import { RankDeltaBadge } from './RankDeltaBadge';
import type {
  FisRaceResponse,
  LiveRaceResponse,
  PenaltyBreakdownData,
  RaceSelection,
} from './types';

interface RaceHeaderBarProps {
  locale: Locale;
  t: (typeof HUB_COPY)[Locale]['race'];
  selection: RaceSelection;
  liveData: LiveRaceResponse | null;
  raceTitle: string;
  raceMetaLine: string;
  runPhaseCode?: string | null;
  runPhaseBadge: { label: string; tone: string } | null;
  sourceBadgeLabel: string;
  altSourceAction: { label: string; onClick: () => void } | null;
  syncAgeText: string;
  syncPill: SyncStatusPill | null;
  pollLabel: string;
  pollError: string | null;
  displayedSeason: number;
  displayedCategory: string;
  seasonOptions: number[];
  categoryOptions: string[];
  displayPenaltyValue: number | null;
  leaderDisplay: string;
  disciplineForCalc: string;
  canSendToSandbox: boolean;
  showRuleControls: boolean;
  pdfReports: SafePdfReport[];
  reportsOpen: boolean;
  copiedLink: boolean;
  isOfflineArchived: boolean;
  isFinalizedDb: boolean;
  cacheOrigin: RaceCacheOrigin;
  cachedAt: number | null;
  run1Doubled?: boolean;
  doubledLeaderDisplay?: string | null;
  polling: boolean;
  loading: boolean;
  onBackToLive: () => void;
  onOpenTargetCalc: (params: {
    discipline: string;
    leaderDisplay: string;
    penalty: number;
  }) => void;
  onSendToSandbox: () => void;
  onToggleReports: () => void;
  onCloseReports: () => void;
  onCopyLink: () => void;
  onTogglePolling: () => void;
  onManualRefresh: () => void;
  onSeasonChange: (season: number) => void;
  onCategoryChange: (cat: string) => void;
}

export const RaceHeaderBar = memo(function RaceHeaderBar({
  locale,
  t,
  selection,
  liveData,
  raceTitle,
  raceMetaLine,
  runPhaseCode,
  runPhaseBadge,
  sourceBadgeLabel,
  altSourceAction,
  syncAgeText,
  syncPill,
  pollLabel,
  pollError,
  displayedSeason,
  displayedCategory,
  seasonOptions,
  categoryOptions,
  displayPenaltyValue,
  leaderDisplay,
  disciplineForCalc,
  canSendToSandbox,
  showRuleControls,
  pdfReports,
  reportsOpen,
  copiedLink,
  isOfflineArchived,
  isFinalizedDb,
  cacheOrigin,
  cachedAt,
  run1Doubled = false,
  doubledLeaderDisplay = null,
  polling,
  loading,
  onBackToLive,
  onOpenTargetCalc,
  onSendToSandbox,
  onToggleReports,
  onCloseReports,
  onCopyLink,
  onTogglePolling,
  onManualRefresh,
  onSeasonChange,
  onCategoryChange,
}: RaceHeaderBarProps) {
  const fullCopy = getHubCopy(locale);
  const effectiveLeader =
    run1Doubled && doubledLeaderDisplay ? doubledLeaderDisplay : leaderDisplay;
  const isLiveSourceKind =
    selection.kind === 'live' ||
    selection.kind === 'fis-live' ||
    selection.kind === 'feed';

  const actionStripRef = useRef<HTMLDivElement | null>(null);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const syncScrollFade = useCallback(() => {
    const el = actionStripRef.current;
    if (!el) return;
    const remaining = el.scrollWidth - el.clientWidth - el.scrollLeft;
    setCanScrollRight(remaining > 4);
  }, []);

  const hasAltSourceAction = Boolean(altSourceAction);

  useEffect(() => {
    const el = actionStripRef.current;
    if (!el) return;
    const rafId = requestAnimationFrame(syncScrollFade);
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => syncScrollFade())
        : null;
    ro?.observe(el);
    window.addEventListener('resize', syncScrollFade);
    return () => {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', syncScrollFade);
    };
  }, [
    syncScrollFade,
    hasAltSourceAction,
    displayPenaltyValue,
    canSendToSandbox,
    pdfReports.length,
    isOfflineArchived,
    pollLabel,
  ]);

  return (
    <div className="hub-race-header is-compact">
      <div className="hub-action-strip-wrap">
        <div
          ref={actionStripRef}
          className={`hub-race-header-top ${
            canScrollRight ? 'has-right-fade' : ''
          }`}
          onScroll={syncScrollFade}
        >
          <button
            type="button"
            className="hub-btn hub-btn-secondary hub-btn-compact"
            onClick={onBackToLive}
          >
            {t.backToLive}
          </button>

          <div className="hub-poll-controls">
            {altSourceAction && (
              <button
                type="button"
                className="hub-btn hub-btn-secondary hub-btn-compact hub-source-switch-btn"
                onClick={altSourceAction.onClick}
              >
                {altSourceAction.label} ⇄
              </button>
            )}

            {displayPenaltyValue !== null && effectiveLeader !== '—' && (
              <>
                <button
                  type="button"
                  className="hub-btn hub-btn-secondary hub-btn-compact"
                  onClick={() =>
                    onOpenTargetCalc({
                      discipline: disciplineForCalc,
                      leaderDisplay: effectiveLeader,
                      penalty: displayPenaltyValue,
                    })
                  }
                >
                  {t.targetShortcut}
                </button>
                <Link
                  data-calc-deeplink="true"
                  className="hub-btn hub-btn-secondary hub-btn-compact hub-deeplink-btn"
                  href={buildCalcDeepLinkHref(locale, {
                    disc: disciplineForCalc,
                    t0: effectiveLeader,
                    pen: displayPenaltyValue.toFixed(2),
                    est: run1Doubled ? 'r1x2' : undefined,
                  })}
                  title={fullCopy.calcDeepLink.openStandaloneTitle}
                >
                  {fullCopy.calcDeepLink.openStandaloneBtn}
                </Link>
              </>
            )}

            {canSendToSandbox && (
              <button
                type="button"
                className="hub-btn hub-btn-secondary hub-btn-compact"
                onClick={onSendToSandbox}
              >
                {t.sandboxBtn}
              </button>
            )}

            {pdfReports.length > 0 && (
              <button
                type="button"
                className={`hub-btn hub-btn-secondary hub-btn-compact ${
                  reportsOpen ? 'is-active' : ''
                }`}
                aria-expanded={reportsOpen}
                aria-label={t.reportsAria}
                onClick={onToggleReports}
              >
                {t.reportsBtn} ({pdfReports.length})
              </button>
            )}

            <button
              type="button"
              className="hub-btn hub-btn-secondary hub-btn-compact"
              onClick={onCopyLink}
            >
              {copiedLink ? t.shareCopied : t.shareBtn}
            </button>

            {isLiveSourceKind && (
              <>
                {isOfflineArchived ? (
                  <span className="hub-badge hub-badge-positive">
                    {isFinalizedDb ? t.finalDbTag : t.finalTag}
                  </span>
                ) : (
                  <button
                    type="button"
                    className={`hub-btn hub-btn-compact ${
                      polling ? 'hub-btn-accent' : 'hub-btn-secondary'
                    }`}
                    onClick={onTogglePolling}
                  >
                    {pollLabel}
                  </button>
                )}
                <button
                  type="button"
                  className="hub-btn hub-btn-secondary hub-btn-compact"
                  onClick={onManualRefresh}
                  disabled={loading}
                >
                  {t.refreshNow}
                </button>
              </>
            )}
          </div>
        </div>

        {pdfReports.length > 0 && reportsOpen && (
          <div className="hub-reports-menu" role="menu">
            {pdfReports.map((rep) => (
              <a
                key={`${rep.report_id}-${rep.url}`}
                href={rep.url}
                target="_blank"
                rel="noopener noreferrer"
                role="menuitem"
                className="hub-report-link"
                onClick={onCloseReports}
              >
                <span>{rep.label}</span>
                <span className="hub-mono">
                  {rep.is_pdf ? 'PDF ↗' : '↗'}
                </span>
              </a>
            ))}
          </div>
        )}
      </div>

      <div className="hub-race-title-bar">
        <div className="hub-race-title-group">
          <div className="hub-race-heading-row">
            <h2 className="hub-race-heading">{raceTitle}</h2>
            {runPhaseBadge && (
              <span
                className={`hub-phase-badge ${runPhaseBadge.tone}`}
                data-run-phase={runPhaseCode ?? liveData?.run_phase ?? undefined}
              >
                {runPhaseBadge.label}
              </span>
            )}
            {sourceBadgeLabel && (
              <span className="hub-race-source-tag">{sourceBadgeLabel}</span>
            )}
          </div>
          <div className="hub-race-subline-row">
            {raceMetaLine && (
              <span className="hub-race-subline">{raceMetaLine}</span>
            )}
            <CacheStalenessBadge
              origin={cacheOrigin}
              cachedAt={cachedAt}
              isFinalized={isOfflineArchived || isFinalizedDb}
              locale={locale}
            />
            {syncAgeText && (
              <span
                className={`hub-sync-age tabular-nums ${
                  pollError ? 'is-warning' : ''
                }`}
              >
                {pollError ? t.staleTag : syncAgeText}
              </span>
            )}
            {syncPill && !pollError && (
              <span
                className={`hub-sync-pill tabular-nums ${
                  syncPill.tone === 'archive'
                    ? 'is-archive'
                    : syncPill.tone === 'warning'
                    ? 'is-warning'
                    : ''
                }`}
              >
                {syncPill.label}
              </span>
            )}
          </div>
        </div>

        {showRuleControls && (
          <div className="hub-override-row hub-override-row-desktop">
            <div className="hub-field-inline is-compact">
              <label htmlFor="hub-race-season" className="hub-field-label">
                {t.seasonLabel}
              </label>
              <select
                id="hub-race-season"
                className="hub-select is-compact"
                value={displayedSeason}
                onChange={(e) => onSeasonChange(Number(e.target.value))}
              >
                {seasonOptions.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div className="hub-field-inline is-compact">
              <label htmlFor="hub-race-cat" className="hub-field-label">
                {t.catLabel}
              </label>
              <select
                id="hub-race-cat"
                className="hub-select is-compact"
                value={displayedCategory}
                onChange={(e) => onCategoryChange(e.target.value)}
              >
                {categoryOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      {liveData && liveData.hide_times_mode === 1 && (
        <div className="hub-note-bar is-warning" role="status">
          {t.hht1Notice}
        </div>
      )}
      {liveData && liveData.hide_times_mode === 2 && (
        <div className="hub-note-bar is-warning" role="status">
          {t.hht2Notice}
        </div>
      )}
    </div>
  );
});

interface RaceTelemetryRibbonProps {
  locale: Locale;
  t: (typeof HUB_COPY)[Locale]['race'];
  displayPenaltyValue: number | null;
  leaderDisplay: string;
  fValue: number | null;
  maxPoints: number | null;
  penalty: PenaltyBreakdownData | null;
  fisData: FisRaceResponse | null;
  statusToneClass: string;
  run1Doubled?: boolean;
}

export const RaceTelemetryRibbon = memo(function RaceTelemetryRibbon({
  locale,
  t,
  displayPenaltyValue,
  leaderDisplay,
  fValue,
  maxPoints,
  penalty,
  fisData,
  statusToneClass,
  run1Doubled = false,
}: RaceTelemetryRibbonProps) {
  const fullCopy = getHubCopy(locale);
  const penaltyAnnouncement =
    displayPenaltyValue !== null
      ? `${t.cellPenalty} ${displayPenaltyValue.toFixed(2)}, ${t.cellLeader} ${leaderDisplay}`
      : '';
  const debouncedPenaltyAnnouncement = useDebouncedValue(
    penaltyAnnouncement,
    350
  );

  return (
    <div className="hub-telemetry-strip is-ribbon tabular-nums">
      <div className="hub-stat-cell">
        <span className="hub-stat-label">{t.cellPenalty}</span>{' '}
        <span className="hub-stat-value is-accent">
          {displayPenaltyValue !== null ? displayPenaltyValue.toFixed(2) : '—'}
        </span>{' '}
        <div className="hub-badge-row">
          {penalty && penalty.adder > 0 && (
            <span className="hub-badge hub-badge-warning">{t.adderBadge}</span>
          )}{' '}
          {penalty?.clamped && (
            <span className="hub-badge hub-badge-warning">{t.clampedBadge}</span>
          )}{' '}
          {penalty?.double_max_triggered && (
            <span className="hub-badge hub-badge-danger">
              {t.doubleMaxBadge}
            </span>
          )}
        </div>
      </div>{' '}
      <div className="hub-stat-cell">
        <span className="hub-stat-label">{t.cellLeader}</span>{' '}
        <span className="hub-stat-value">
          {leaderDisplay !== '—'
            ? formatTimeDisplayLocale(leaderDisplay, locale)
            : '—'}
          {run1Doubled && (
            <span className="hub-doubled-tag">{fullCopy.run1Doubled.tag}</span>
          )}
        </span>
      </div>{' '}
      <div className="hub-stat-cell">
        <span className="hub-stat-label">{t.cellFval}</span>{' '}
        <span className="hub-stat-value">{fValue ?? '—'}</span>{' '}
        {maxPoints !== null && (
          <span className="hub-stat-sub">
            {t.maxLabel} {maxPoints.toFixed(0)}
          </span>
        )}
      </div>{' '}
      <div className="hub-stat-cell">
        <span className="hub-stat-label">{t.cellStatus}</span>{' '}
        <span className="hub-stat-value">
          {penalty
            ? `${penalty.finishers_count}/${penalty.starters_count}`
            : fisData
            ? `${fisData.results_count}`
            : '—'}
        </span>{' '}
        <span className={`hub-stat-sub ${statusToneClass}`}>
          {penalty?.status === 'NON_FIS'
            ? t.statusProvincial
            : penalty?.status ?? (fisData ? t.statusOfficial : '—')}
        </span>
      </div>
      {debouncedPenaltyAnnouncement && (
        <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {debouncedPenaltyAnnouncement}
        </p>
      )}
    </div>
  );
});

interface RaceSubTabsProps {
  t: (typeof HUB_COPY)[Locale]['race'];
  subTab: RaceSubTab;
  threatsCount: number;
  onSubTabChange: (tab: RaceSubTab) => void;
}

export const RaceSubTabs = memo(function RaceSubTabs({
  t,
  subTab,
  threatsCount,
  onSubTabChange,
}: RaceSubTabsProps) {
  return (
    <div className="hub-subtabs" role="tablist" aria-label={t.viewsAria}>
      <button
        type="button"
        role="tab"
        aria-selected={subTab === 'SHEET'}
        className={`hub-subtab-btn ${subTab === 'SHEET' ? 'is-active' : ''}`}
        onClick={() => onSubTabChange('SHEET')}
      >
        {t.tabSheet}
      </button>{' '}
      <button
        type="button"
        role="tab"
        aria-selected={subTab === 'PENALTY'}
        className={`hub-subtab-btn ${subTab === 'PENALTY' ? 'is-active' : ''}`}
        onClick={() => onSubTabChange('PENALTY')}
      >
        {t.tabPenalty}
      </button>{' '}
      <button
        type="button"
        role="tab"
        aria-selected={subTab === 'THREATS'}
        className={`hub-subtab-btn ${subTab === 'THREATS' ? 'is-active' : ''}`}
        onClick={() => onSubTabChange('THREATS')}
      >
        <span>{t.tabThreats}</span>{' '}
        {threatsCount > 0 && (
          <span className="hub-tab-count tabular-nums">{threatsCount}</span>
        )}
      </button>
    </div>
  );
});

interface RaceLiveStripsProps {
  locale: Locale;
  t: (typeof HUB_COPY)[Locale]['race'];
  onCourseItems: ActiveOnCourseItem[];
  myWatchlistRacers: NormalizedRacer[];
  hasPinnedTokens: boolean;
  myFisCode: string;
  selectedRacerKey: string | null;
  timeMode: TimeDisplayMode;
  matchedRosterNamesByKey?: Record<string, string[]>;
  doubledEstimates?: Record<string, Run1DoubledEstimate> | null;
  onSelectRacer: (key: string) => void;
  onClearPins: () => void;
}

export const RaceLiveStrips = memo(function RaceLiveStrips({
  locale,
  t,
  onCourseItems,
  myWatchlistRacers,
  hasPinnedTokens,
  myFisCode,
  selectedRacerKey,
  timeMode,
  matchedRosterNamesByKey,
  doubledEstimates,
  onSelectRacer,
  onClearPins,
}: RaceLiveStripsProps) {
  const fullCopy = getHubCopy(locale);
  const [onCourseCollapsed, setOnCourseCollapsed] = useState(false);
  const leadOnCourse = onCourseItems[0] ?? null;

  return (
    <>
      {onCourseItems.length > 0 && (
        <div
          className={`hub-oncourse-strip ${
            onCourseCollapsed ? 'is-collapsed' : ''
          }`}
          role="status"
          aria-live="polite"
        >
          <div className="hub-oncourse-head">
            <span className="hub-tab-pulse-sq" aria-hidden="true" />
            <span className="hub-oncourse-label">{t.onCourseBannerLabel}</span>
            <span className="hub-oncourse-label-short" aria-hidden="true">
              {t.onCourseTag}
            </span>
            {onCourseItems.length > 1 && (
              <span className="hub-oncourse-count tabular-nums">
                {onCourseItems.length}
              </span>
            )}
          </div>

          {onCourseCollapsed && leadOnCourse ? (
            <button
              type="button"
              className="hub-oncourse-summary"
              onClick={() => setOnCourseCollapsed(false)}
            >
              <span className="hub-mono hub-oncourse-bib">
                #{leadOnCourse.racer.bib ?? '—'}
              </span>
              <span className="hub-oncourse-name">
                {leadOnCourse.racer.name}
              </span>
              {onCourseItems.length > 1 && (
                <span className="hub-mono hub-oncourse-more tabular-nums">
                  +{onCourseItems.length - 1}
                </span>
              )}
            </button>
          ) : (
            <div className="hub-oncourse-items">
              {onCourseItems.map(({ racer: r, liveElapsedMs, latestSplit }) => (
                <button
                  key={r.rowKey}
                  type="button"
                  className={`hub-oncourse-chip ${
                    selectedRacerKey === r.rowKey ? 'is-selected' : ''
                  }`}
                  onClick={() => onSelectRacer(r.rowKey)}
                >
                  <span className="hub-mono hub-oncourse-bib">
                    #{r.bib ?? '—'}
                  </span>
                  <span className="hub-oncourse-name">{r.name}</span>
                  {r.nation && (
                    <span className="hub-mono hub-oncourse-nat">
                      {r.nation}
                    </span>
                  )}
                  {latestSplit ? (
                    <span className="hub-oncourse-metric tabular-nums">
                      {latestSplit[0]} {(latestSplit[1] / 100).toFixed(2)}s
                    </span>
                  ) : liveElapsedMs !== null && liveElapsedMs > 0 ? (
                    <span className="hub-oncourse-metric tabular-nums">
                      {formatCompactElapsed(liveElapsedMs)}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            className="hub-oncourse-toggle"
            aria-expanded={!onCourseCollapsed}
            aria-label={
              onCourseCollapsed
                ? t.onCourseExpandAria
                : t.onCourseCollapseAria
            }
            onClick={() => setOnCourseCollapsed((v) => !v)}
          >
            {onCourseCollapsed ? '+' : '−'}
          </button>
        </div>
      )}

      {myWatchlistRacers.length > 0 && (
        <div className="hub-watchlist-strip">
          <div className="hub-watchlist-head">
            <span className="hub-field-label">
              ★ {t.myRacersTitle} ({myWatchlistRacers.length})
            </span>
            {hasPinnedTokens && (
              <button
                type="button"
                className="hub-watchlist-clear"
                onClick={onClearPins}
              >
                {t.clearPinsBtn}
              </button>
            )}
          </div>
          <div className="hub-watchlist-cards tabular-nums">
            {myWatchlistRacers.map((r) => {
              const est = doubledEstimates?.[r.rowKey] ?? null;
              const teamNames = matchedRosterNamesByKey?.[r.rowKey];
              const effectiveDiffDisplay =
                est && !r.isOnCourse && !r.isDnfDnsDsq
                  ? est.estDiffDisplay
                  : r.diffDisplay;
              const effectiveDiffMs =
                est && !r.isOnCourse && !r.isDnfDnsDsq
                  ? est.estDiffMs
                  : r.diffMs;
              const effectiveTotalDisplay =
                est && !r.isOnCourse && !r.isDnfDnsDsq
                  ? est.estTotalDisplay
                  : r.totalDisplay;
              const effectivePts =
                est && est.estExpPts !== null ? est.estExpPts : r.expPts;
              const effectivePtsDelta = est ? est.estPtsDelta : r.ptsDelta;

              const showWatchlistGap =
                timeMode === 'DIFF' &&
                Boolean(effectiveDiffDisplay) &&
                !r.isOnCourse &&
                !r.isDnfDnsDsq;
              const gapLevel = showWatchlistGap
                ? getTimeGapLevel(effectiveDiffMs)
                : null;
              return (
                <button
                  key={r.rowKey}
                  type="button"
                  className={`hub-watchlist-card ${
                    selectedRacerKey === r.rowKey ? 'is-selected' : ''
                  }`}
                  onClick={() => onSelectRacer(r.rowKey)}
                >
                  <span className="hub-mono hub-wl-rk">
                    <span>
                      {r.displayRank !== null
                        ? `#${r.displayRank}`
                        : formatRacerStatus(r.status, t.statusLabels)}
                    </span>
                    <RankDeltaBadge
                      delta={r.rankDelta}
                      source={r.rankDeltaSource}
                      baselinePos={r.rankDeltaBaseline}
                      copy={t}
                    />
                  </span>
                  <span className="hub-wl-name">
                    {r.name}
                    {myFisCode !== '' && r.fisCode === myFisCode && (
                      <span className="hub-myfis-chip">{t.myFisBadge}</span>
                    )}
                    {teamNames && teamNames.length > 0 && (
                      <span
                        className="hub-team-chip"
                        title={teamNames.join(', ')}
                      >
                        {fullCopy.teamRosters.teamChip}
                      </span>
                    )}
                  </span>
                  <span
                    className={`hub-mono hub-wl-time ${
                      gapLevel !== null ? 'has-gap-tone' : ''
                    }`}
                    data-gap-level={gapLevel !== null ? gapLevel : undefined}
                  >
                    {timeMode === 'DIFF' && effectiveDiffDisplay
                      ? formatTimeDisplayLocale(effectiveDiffDisplay, locale)
                      : effectiveTotalDisplay
                      ? formatTimeDisplayLocale(effectiveTotalDisplay, locale)
                      : r.r1Display
                      ? formatTimeDisplayLocale(r.r1Display, locale)
                      : formatRacerStatus(r.status, t.statusLabels)}
                  </span>
                  <span className="hub-mono hub-wl-pts">
                    {effectivePts !== null
                      ? formatDecimal(effectivePts, locale, 2)
                      : '—'}
                    <PointsDeltaBadge
                      delta={effectivePtsDelta}
                      locale={locale}
                      variant="inline"
                      wrapParens
                    />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
});
