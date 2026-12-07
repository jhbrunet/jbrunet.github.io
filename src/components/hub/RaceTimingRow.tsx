'use client';

import { memo } from 'react';
import type { Locale } from '@/data/runStore';
import type { HUB_COPY } from './hubCopy';
import type { TimeDisplayMode } from './hubStore';
import {
  formatRacerStatus,
  getTimeGapLevel,
  type NormalizedRacer,
} from './raceTelemetryUtils';
import { RankDeltaBadge } from './RankDeltaBadge';

export interface TimingRowProps {
  racer: NormalizedRacer;
  isSelected: boolean;
  isPinned: boolean;
  isMyFis: boolean;
  isFlashed: boolean;
  timeMode: TimeDisplayMode;
  showInlineDrawer: boolean;
  showFlip30After: boolean;
  showDesktopPin: boolean;
  onSelect: (key: string) => void;
  onTogglePin: (pinToken: string) => void;
  copy: (typeof HUB_COPY)[Locale]['race'];
  drawerNode: React.ReactNode;
}

export const MemoTimingRow = memo(function MemoTimingRow({
  racer,
  isSelected,
  isPinned,
  isMyFis,
  isFlashed,
  timeMode,
  showInlineDrawer,
  showFlip30After,
  showDesktopPin,
  onSelect,
  onTogglePin,
  copy,
  drawerNode,
}: TimingRowProps) {
  const localizedStatus = formatRacerStatus(racer.status, copy.statusLabels);
  const isMidRunPending =
    racer.status === 'RUN1_FINISHED' ||
    racer.status === 'PENDING_R2' ||
    racer.status === 'PENDING_R3';

  const primaryTime = racer.isOnCourse
    ? copy.onCourseTag
    : racer.isDnfDnsDsq
    ? localizedStatus
    : timeMode === 'DIFF'
    ? racer.diffDisplay ||
      racer.totalDisplay ||
      racer.r1Display ||
      localizedStatus
    : racer.totalDisplay || racer.r1Display || localizedStatus;

  const secondaryTime =
    racer.isOnCourse || racer.isDnfDnsDsq
      ? ''
      : isMidRunPending && !racer.totalDisplay
      ? localizedStatus
      : timeMode === 'DIFF'
      ? racer.totalDisplay || ''
      : racer.diffDisplay || '';

  const gapLevel =
    !racer.isOnCourse && !racer.isDnfDnsDsq
      ? getTimeGapLevel(racer.diffMs)
      : null;
  const primaryIsGap =
    timeMode === 'DIFF' && Boolean(racer.diffDisplay) && gapLevel !== null;
  const secondaryIsGap =
    timeMode !== 'DIFF' &&
    !(isMidRunPending && !racer.totalDisplay) &&
    Boolean(racer.diffDisplay) &&
    gapLevel !== null;
  const secondaryIsLeaderZero =
    timeMode !== 'DIFF' &&
    !racer.isOnCourse &&
    !racer.isDnfDnsDsq &&
    racer.diffMs === 0 &&
    Boolean(racer.diffDisplay);
  const primaryIsLeaderZero =
    timeMode === 'DIFF' &&
    !racer.isOnCourse &&
    !racer.isDnfDnsDsq &&
    racer.diffMs === 0 &&
    Boolean(racer.diffDisplay);

  const shownRank = racer.displayRank;
  const podiumClass =
    shownRank === 1
      ? 'is-podium-1'
      : shownRank === 2
      ? 'is-podium-2'
      : shownRank === 3
      ? 'is-podium-3'
      : '';

  const deltaTone =
    racer.ptsDelta !== null
      ? racer.ptsDelta <= -0.005
        ? 'is-positive'
        : 'is-muted'
      : '';

  const r1GapLevel =
    !racer.isOnCourse && !racer.isDnfDnsDsq
      ? getTimeGapLevel(racer.r1DiffMs)
      : null;
  const r2GapLevel =
    !racer.isOnCourse && !racer.isDnfDnsDsq
      ? getTimeGapLevel(racer.r2DiffMs)
      : null;
  const isFastestR1 = racer.r1DiffMs === 0 && Boolean(racer.r1Display);
  const isFastestR2 = racer.r2DiffMs === 0 && Boolean(racer.r2Display);
  const hasTwoRunSplits = Boolean(racer.r1Display && racer.r2Display);
  const hasR1SplitOnly = Boolean(
    racer.r1Display &&
      !racer.r2Display &&
      racer.totalDisplay &&
      racer.totalDisplay !== racer.r1Display
  );
  const showMobileSplitStrip =
    !racer.isOnCourse && (hasTwoRunSplits || hasR1SplitOnly);

  return (
    <>
      <div
        data-racer-key={racer.rowKey}
        className={`hub-racer-row-wrap ${isSelected ? 'is-selected' : ''} ${
          isFlashed ? 'is-poll-flash' : ''
        } ${isMyFis ? 'is-my-fis' : ''}`}
      >
        <div className="hub-racer-row-shell">
          {showDesktopPin && (
            <button
              type="button"
              className={`hub-pin-btn ${isPinned ? 'is-pinned' : ''}`}
              aria-pressed={isPinned}
              aria-label={isPinned ? copy.unpinRacerAria : copy.pinRacerAria}
              onClick={() => onTogglePin(racer.pinToken)}
            >
              {isPinned ? '★' : '☆'}
            </button>
          )}

          <button
            type="button"
            className={`hub-racer-row ${podiumClass} ${
              racer.isOnCourse ? 'is-on-course' : ''
            } ${racer.isDnfDnsDsq ? 'is-dnf' : ''} ${
              isSelected ? 'is-selected' : ''
            }`}
            aria-expanded={isSelected}
            onClick={() => onSelect(racer.rowKey)}
          >
            <span className="hub-mono hub-racer-rk tabular-nums">
              <span className="hub-rk-num">
                {shownRank !== null ? shownRank : '—'}
              </span>
              <RankDeltaBadge
                delta={racer.rankDelta}
                source={racer.rankDeltaSource}
                baselinePos={racer.rankDeltaBaseline}
                copy={copy}
              />
            </span>
            <span className="hub-mono hub-racer-bib tabular-nums">
              {racer.bib !== null ? racer.bib : '—'}
            </span>

            <span className="hub-racer-name-col">
              <span className="hub-racer-name-line">
                <span className="hub-racer-name">{racer.name}</span>
                {isMyFis && (
                  <span className="hub-myfis-chip">{copy.myFisBadge}</span>
                )}
                {isPinned && !showDesktopPin && (
                  <span className="hub-pinned-mark" aria-hidden="true">
                    ★
                  </span>
                )}
              </span>
              <span className="hub-racer-meta tabular-nums">
                {racer.nation || '—'}
                {racer.startPts !== null ? ` · ${racer.startPts.toFixed(2)}` : ''}
                {racer.club ? ` · ${racer.club}` : ''}
              </span>
            </span>

            <span className="hub-mono hub-racer-split hub-col-wide-only tabular-nums">
              <span className="hub-split-primary">
                {racer.r1Display || '—'}
              </span>
              {racer.r1DiffDisplay && (
                <span
                  className={`hub-split-sub ${
                    isFastestR1
                      ? 'is-fastest-run'
                      : r1GapLevel !== null
                      ? 'has-gap-tone'
                      : ''
                  }`}
                  data-gap-level={
                    !isFastestR1 && r1GapLevel !== null ? r1GapLevel : undefined
                  }
                >
                  {racer.r1Rank !== null ? `#${racer.r1Rank} ` : ''}
                  {racer.r1DiffDisplay}
                </span>
              )}
            </span>

            <span className="hub-mono hub-racer-split hub-col-wide-only tabular-nums">
              <span className="hub-split-primary">
                {racer.r2Display || '—'}
              </span>
              {racer.r2DiffDisplay && (
                <span
                  className={`hub-split-sub ${
                    isFastestR2
                      ? 'is-fastest-run'
                      : r2GapLevel !== null
                      ? 'has-gap-tone'
                      : ''
                  }`}
                  data-gap-level={
                    !isFastestR2 && r2GapLevel !== null ? r2GapLevel : undefined
                  }
                >
                  {racer.r2Rank !== null ? `#${racer.r2Rank} ` : ''}
                  {racer.r2DiffDisplay}
                </span>
              )}
            </span>

            <span
              className={`hub-mono hub-racer-time tabular-nums ${
                timeMode === 'DIFF' ? 'is-mode-diff' : 'is-mode-total'
              }`}
            >
              <span
                className={`hub-time-primary ${
                  racer.isOnCourse
                    ? 'is-live-text'
                    : racer.isDnfDnsDsq
                    ? 'is-danger-text'
                    : racer.status === 'NOT_STARTED'
                    ? 'is-muted-text'
                    : primaryIsLeaderZero
                    ? 'is-leader-zero'
                    : primaryIsGap
                    ? 'has-gap-tone'
                    : ''
                }`}
                data-gap-level={primaryIsGap ? gapLevel : undefined}
              >
                {primaryTime}
              </span>
              {secondaryTime && (
                <span
                  className={`hub-time-sub ${
                    secondaryIsGap
                      ? 'has-gap-tone'
                      : secondaryIsLeaderZero
                      ? 'is-leader-zero'
                      : ''
                  }`}
                  data-gap-level={secondaryIsGap ? gapLevel : undefined}
                >
                  {secondaryTime}
                </span>
              )}
            </span>

            <span className="hub-mono hub-racer-pts tabular-nums">
              <span className="hub-pts-primary">
                {racer.expPts !== null ? racer.expPts.toFixed(2) : '—'}
              </span>
              {racer.ptsDelta !== null && (
                <span className={`hub-pts-delta ${deltaTone}`}>
                  {racer.ptsDelta > 0 ? '+' : ''}
                  {racer.ptsDelta.toFixed(2)}
                </span>
              )}
            </span>

            <span className="hub-row-chevron" aria-hidden="true">
              {isSelected ? '⌄' : '›'}
            </span>

            {showMobileSplitStrip && (
              <span className="hub-mono hub-racer-splits-mobile tabular-nums">
                {racer.r1Display && (
                  <span className="hub-mobile-split-item">
                    <span className="hub-mobile-split-lbl">{copy.colR1}</span>{' '}
                    <span>{racer.r1Display}</span>
                    {racer.r1DiffDisplay && (
                      <span
                        className={`hub-mobile-split-diff ${
                          isFastestR1
                            ? 'is-fastest-run'
                            : r1GapLevel !== null
                            ? 'has-gap-tone'
                            : ''
                        }`}
                        data-gap-level={
                          !isFastestR1 && r1GapLevel !== null
                            ? r1GapLevel
                            : undefined
                        }
                      >
                        ({racer.r1Rank !== null ? `#${racer.r1Rank} ` : ''}
                        {racer.r1DiffDisplay})
                      </span>
                    )}
                  </span>
                )}
                {racer.r2Display && (
                  <span className="hub-mobile-split-item">
                    <span className="hub-mobile-split-lbl">{copy.colR2}</span>{' '}
                    <span>{racer.r2Display}</span>
                    {racer.r2DiffDisplay && (
                      <span
                        className={`hub-mobile-split-diff ${
                          isFastestR2
                            ? 'is-fastest-run'
                            : r2GapLevel !== null
                            ? 'has-gap-tone'
                            : ''
                        }`}
                        data-gap-level={
                          !isFastestR2 && r2GapLevel !== null
                            ? r2GapLevel
                            : undefined
                        }
                      >
                        ({racer.r2Rank !== null ? `#${racer.r2Rank} ` : ''}
                        {racer.r2DiffDisplay})
                      </span>
                    )}
                  </span>
                )}
              </span>
            )}
          </button>
        </div>

        {showInlineDrawer && isSelected && drawerNode}
      </div>

      {showFlip30After && (
        <div className="hub-flip30-divider" role="separator">
          <span>{copy.flip30Divider}</span>
        </div>
      )}
    </>
  );
});
