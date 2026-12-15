'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type { Locale } from '@/data/runStore';
import { buildCalcDeepLinkHref } from '@/lib/calcDeepLink';
import { computeTargetTimeLocal } from '@/lib/fisMathClient';
import { formatDecimal } from '@/lib/formatLocale';
import type { Run1DoubledEstimate } from '@/lib/timing/timingEngine';
import { scheduleIdle } from '@/lib/yieldToMain';
import { getHubCopy, type HUB_COPY } from './hubCopy';
import { PointsDeltaBadge } from './PointsDeltaBadge';
import {
  formatRacerStatus,
  getTimeGapLevel,
  type NormalizedRacer,
} from './raceTelemetryUtils';
import { RankDeltaBadge } from './RankDeltaBadge';

export interface RacerDetailPanelProps {
  locale: Locale;
  racer: NormalizedRacer;
  discipline: string;
  leaderDisplay: string;
  displayPenaltyValue: number | null;
  numRuns: number;
  isFisArchive: boolean;
  isPinned: boolean;
  isInspector: boolean;
  run1Doubled?: boolean;
  doubledEstimate?: Run1DoubledEstimate | null;
  onPinClub?: (club: string) => void;
  onTogglePin: (token: string) => void;
  onClose: () => void;
  onOpenTargetCalc: (params: {
    discipline: string;
    leaderDisplay: string;
    penalty: number;
    run1Display?: string;
    targetPts?: number;
  }) => void;
  onLookupAthlete: (fisCode: string) => void;
  copy: (typeof HUB_COPY)[Locale]['race'];
}

export function RacerDetailPanel({
  locale,
  racer,
  discipline,
  leaderDisplay,
  displayPenaltyValue,
  numRuns,
  isFisArchive,
  isPinned,
  isInspector,
  run1Doubled = false,
  doubledEstimate = null,
  onPinClub,
  onTogglePin,
  onClose,
  onOpenTargetCalc,
  onLookupAthlete,
  copy,
}: RacerDetailPanelProps) {
  const fullCopy = getHubCopy(locale);
  const effectiveExpPts =
    doubledEstimate && doubledEstimate.estExpPts !== null
      ? doubledEstimate.estExpPts
      : racer.expPts;
  const effectivePtsDelta = doubledEstimate
    ? doubledEstimate.estPtsDelta
    : racer.ptsDelta;

  const defaultTarget = useMemo(() => {
    const base =
      effectiveExpPts ??
      racer.startPts ??
      (displayPenaltyValue !== null ? displayPenaltyValue + 15 : 40);
    return Number(base.toFixed(2));
  }, [effectiveExpPts, racer.startPts, displayPenaltyValue]);

  const [inlineTargetPts, setInlineTargetPts] = useState<number>(defaultTarget);
  const [showInlineSlider, setShowInlineSlider] = useState(false);

  useEffect(() => {
    setInlineTargetPts(defaultTarget);
  }, [racer.rowKey, defaultTarget]);

  useEffect(() => {
    return scheduleIdle(() => setShowInlineSlider(true), 250);
  }, []);

  const canInlineTarget =
    displayPenaltyValue !== null && leaderDisplay !== '—';
  const sliderMin =
    displayPenaltyValue !== null
      ? Math.max(0, Math.floor(displayPenaltyValue * 2) / 2)
      : 0;
  const sliderMax = Math.max(
    sliderMin + 60,
    Math.ceil((Math.max(defaultTarget, sliderMin + 30) + 25) / 5) * 5
  );
  const clampedSliderVal = Math.min(
    sliderMax,
    Math.max(sliderMin, inlineTargetPts)
  );

  const inlineCalc = useMemo(() => {
    if (!canInlineTarget || displayPenaltyValue === null) return null;
    return computeTargetTimeLocal({
      discipline,
      leaderDisplay,
      penalty: displayPenaltyValue,
      targetFisPoints: clampedSliderVal,
      run1Display: racer.r1Display || undefined,
    });
  }, [
    canInlineTarget,
    discipline,
    leaderDisplay,
    displayPenaltyValue,
    clampedSliderVal,
    racer.r1Display,
  ]);

  const statusDisplay = formatRacerStatus(racer.status, copy.statusLabels);

  return (
    <div
      className={`hub-racer-drawer ${isInspector ? 'is-inspector-body' : ''}`}
    >
      <div className="hub-detail-top">
        <div className="hub-detail-identity">
          <div className="hub-mono hub-detail-kicker">
            <span>
              {copy.colBib} {racer.bib ?? '—'} · {racer.nation || '—'}
              {racer.displayRank !== null
                ? ` · ${copy.colRank} ${racer.displayRank}`
                : ''}
            </span>
            <RankDeltaBadge
              delta={racer.rankDelta}
              source={racer.rankDeltaSource}
              baselinePos={racer.rankDeltaBaseline}
              copy={copy}
            />
          </div>
          <div className="hub-detail-name">{racer.name}</div>
        </div>
        <div className="hub-detail-head-actions">
          {racer.club && onPinClub && (
            <button
              type="button"
              className="hub-btn hub-btn-sm hub-btn-secondary"
              onClick={() => onPinClub(racer.club)}
            >
              {fullCopy.teamRosters.pinClubBtn}
            </button>
          )}
          <button
            type="button"
            className={`hub-btn hub-btn-sm ${
              isPinned ? 'hub-btn-accent' : 'hub-btn-secondary'
            }`}
            aria-pressed={isPinned}
            aria-label={isPinned ? copy.unpinRacerAria : copy.pinRacerAria}
            onClick={() => onTogglePin(racer.pinToken)}
          >
            {isPinned ? '★' : '☆'}
          </button>
          <button
            type="button"
            className="hub-btn hub-btn-sm hub-btn-secondary"
            aria-label={copy.inspectorCloseAria}
            onClick={onClose}
          >
            ×
          </button>
        </div>
      </div>

      <div className="hub-drawer-grid tabular-nums">
        <div className="hub-drawer-cell">
          <span className="hub-field-label">{copy.drawerR1}</span>
          <span className="hub-mono">
            {racer.r1Display || '—'}
            {racer.r1Rank !== null && (
              <span className="hub-inline-meta"> #{racer.r1Rank}</span>
            )}
            {racer.r1DiffDisplay && (() => {
              const isFast = racer.r1DiffMs === 0;
              const lvl = !isFast ? getTimeGapLevel(racer.r1DiffMs) : null;
              return (
                <span
                  className={`hub-inline-diff ${
                    isFast
                      ? 'is-fastest-run'
                      : lvl !== null
                      ? 'has-gap-tone'
                      : ''
                  }`}
                  data-gap-level={lvl !== null ? lvl : undefined}
                >
                  {' '}
                  ({racer.r1DiffDisplay})
                </span>
              );
            })()}
          </span>
        </div>
        <div className="hub-drawer-cell">
          <span className="hub-field-label">{copy.drawerR2}</span>
          <span className="hub-mono">
            {racer.r2Display || '—'}
            {racer.r2Rank !== null && (
              <span className="hub-inline-meta"> #{racer.r2Rank}</span>
            )}
            {racer.r2DiffDisplay && (() => {
              const isFast = racer.r2DiffMs === 0;
              const lvl = !isFast ? getTimeGapLevel(racer.r2DiffMs) : null;
              return (
                <span
                  className={`hub-inline-diff ${
                    isFast
                      ? 'is-fastest-run'
                      : lvl !== null
                      ? 'has-gap-tone'
                      : ''
                  }`}
                  data-gap-level={lvl !== null ? lvl : undefined}
                >
                  {' '}
                  ({racer.r2DiffDisplay})
                </span>
              );
            })()}
          </span>
        </div>
        {(numRuns === 3 || racer.r3Display) && (
          <div className="hub-drawer-cell">
            <span className="hub-field-label">{copy.drawerR3}</span>
            <span className="hub-mono">
              {racer.r3Display || '—'}
              {racer.r3Rank !== null && (
                <span className="hub-inline-meta"> #{racer.r3Rank}</span>
              )}
              {racer.r3DiffDisplay && (
                <span className="hub-inline-meta"> ({racer.r3DiffDisplay})</span>
              )}
            </span>
          </div>
        )}
        <div className="hub-drawer-cell">
          <span className="hub-field-label">{copy.drawerDiff}</span>
          {(() => {
            const gapLevel =
              !racer.isOnCourse && !racer.isDnfDnsDsq && racer.diffDisplay
                ? getTimeGapLevel(racer.diffMs)
                : null;
            return (
              <span
                className={`hub-mono ${gapLevel !== null ? 'has-gap-tone' : ''}`}
                data-gap-level={gapLevel !== null ? gapLevel : undefined}
              >
                {racer.diffDisplay || '—'}
              </span>
            );
          })()}
        </div>
        <div className="hub-drawer-cell">
          <span className="hub-field-label">{copy.drawerPosDelta}</span>
          <span className="hub-mono hub-drawer-pos-val">
            {racer.rankDelta !== null && racer.rankDelta !== 0 ? (
              <RankDeltaBadge
                delta={racer.rankDelta}
                source={racer.rankDeltaSource}
                baselinePos={racer.rankDeltaBaseline}
                copy={copy}
              />
            ) : racer.rankDelta === 0 ? (
              <span className="hub-inline-meta">{copy.noPosChange}</span>
            ) : (
              '—'
            )}
          </span>
        </div>
        <div className="hub-drawer-cell">
          <span className="hub-field-label">{copy.drawerStartPts}</span>
          <span className="hub-mono">
            {racer.startPts !== null ? racer.startPts.toFixed(2) : '—'}
          </span>
        </div>
        <div className="hub-drawer-cell">
          <span className="hub-field-label">{copy.drawerExpPts}</span>
          <span className="hub-mono">
            {effectiveExpPts !== null ? formatDecimal(effectiveExpPts, locale, 2) : '—'}
            {doubledEstimate && (
              <span className="hub-doubled-tag">{fullCopy.run1Doubled.tag}</span>
            )}
            <PointsDeltaBadge
              delta={effectivePtsDelta}
              locale={locale}
              variant="inline"
              wrapParens
            />
          </span>
        </div>
        <div className="hub-drawer-cell">
          <span className="hub-field-label">{copy.drawerRacePts}</span>
          <span className="hub-mono">
            {racer.racePts !== null ? racer.racePts.toFixed(2) : '—'}
          </span>
        </div>
        {isFisArchive && racer.pts2027 !== null && (
          <div className="hub-drawer-cell">
            <span className="hub-field-label">{copy.drawerPts2027}</span>
            <span className="hub-mono">{racer.pts2027.toFixed(2)}</span>
          </div>
        )}
        <div className="hub-drawer-cell">
          <span className="hub-field-label">{copy.drawerStatus}</span>
          <span
            className={`hub-mono ${
              racer.isDnfDnsDsq
                ? 'is-danger-text'
                : racer.isOnCourse
                ? 'is-live-text'
                : ''
            }`}
          >
            {statusDisplay}
          </span>
        </div>
        {racer.club && (
          <div className="hub-drawer-cell">
            <span className="hub-field-label">{copy.drawerClub}</span>
            <span className="hub-mono">{racer.club}</span>
          </div>
        )}
        <div className="hub-drawer-cell">
          <span className="hub-field-label">{copy.drawerFisCode}</span>
          <span className="hub-mono">{racer.fisCode || '—'}</span>
        </div>
      </div>

      {/* Aligned Sector Split Timeline */}
      {racer.intermediates.length > 0 && (
        <div className="hub-sector-block">
          <span className="hub-field-label">{copy.sectorSplitsTitle}</span>
          <div className="hub-sector-timeline tabular-nums">
            {racer.intermediates.map(([label, cs]) => (
              <div key={label} className="hub-sector-node">
                <span className="hub-sector-label">{label}</span>
                <span className="hub-sector-time">{(cs / 100).toFixed(2)}s</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Speed Traps */}
      {racer.speeds.length > 0 && (
        <div className="hub-sector-block">
          <span className="hub-field-label">{copy.speedsTitle}</span>
          <div className="hub-splits-row tabular-nums">
            {racer.speeds.map(([k, v]) => (
              <span key={k} className="hub-badge hub-badge-positive">
                {k}: {v}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Inline Run 2 Target Mini-Slider */}
      {showInlineSlider && canInlineTarget && inlineCalc && (
        <div className="hub-inline-target tabular-nums">
          <div className="hub-inline-target-head">
            <span className="hub-field-label">{copy.inlineTargetTitle}</span>
            <span className="hub-inline-target-pts">
              {clampedSliderVal.toFixed(2)} FIS
            </span>
          </div>
          <input
            type="range"
            className="hub-range-slider hub-mini-slider"
            aria-label={copy.inlineTargetPts}
            min={sliderMin}
            max={sliderMax}
            step={0.1}
            value={clampedSliderVal}
            onChange={(e) => setInlineTargetPts(Number(e.target.value))}
          />
          {inlineCalc.achievable ? (
            <div className="hub-inline-target-metrics">
              <div>
                <span className="hub-field-label">{copy.inlineTargetTotal}</span>
                <span className="hub-mono hub-inline-target-val">
                  {inlineCalc.target_time_display}
                </span>
              </div>
              <div>
                <span className="hub-field-label">{copy.inlineTargetRun2}</span>
                <span className="hub-mono hub-inline-target-val is-positive">
                  {inlineCalc.run2_needed_display ?? '—'}
                </span>
              </div>
            </div>
          ) : (
            <div className="hub-mono is-danger-text">
              {copy.inlineTargetImpossible}
            </div>
          )}
        </div>
      )}

      <div className="hub-drawer-actions">
        {displayPenaltyValue !== null && leaderDisplay !== '—' && (
          <>
            <button
              type="button"
              className="hub-inline-link"
              onClick={() =>
                onOpenTargetCalc({
                  discipline,
                  leaderDisplay,
                  penalty: displayPenaltyValue,
                  run1Display: racer.r1Display || undefined,
                  targetPts: clampedSliderVal,
                })
              }
            >
              {copy.racerTargetBtn}
            </button>
            <Link
              data-calc-deeplink="true"
              className="hub-inline-link hub-deeplink-btn"
              href={buildCalcDeepLinkHref(locale, {
                disc: discipline,
                t0: leaderDisplay,
                pen: displayPenaltyValue.toFixed(2),
                r1: racer.r1Display || undefined,
                target: clampedSliderVal.toFixed(2),
                est: run1Doubled ? 'r1x2' : undefined,
              })}
            >
              {fullCopy.calcDeepLink.openStandaloneBtn}
            </Link>
          </>
        )}
        {racer.fisCode && (
          <button
            type="button"
            className="hub-inline-link"
            onClick={() => onLookupAthlete(racer.fisCode!)}
          >
            {copy.lookupAthlete}
          </button>
        )}
      </div>
    </div>
  );
}
