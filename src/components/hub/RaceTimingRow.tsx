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
            <span className="hub-mono hub-racer-rk">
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
            <span className="hub-mono hub-racer-bib">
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
              <span className="hub-racer-meta">
                {racer.nation || '—'}
                {racer.startPts !== null ? ` · ${racer.startPts.toFixed(2)}` : ''}
                {racer.club ? ` · ${racer.club}` : ''}
              </span>
            </span>

            <span className="hub-mono hub-racer-split hub-col-wide-only">
              {racer.r1Display || '—'}
            </span>
            <span className="hub-mono hub-racer-split hub-col-wide-only">
              {racer.r2Display || '—'}
            </span>

            <span className="hub-mono hub-racer-time">
              <span
                className={`hub-time-primary ${
                  racer.isOnCourse
                    ? 'is-live-text'
                    : racer.isDnfDnsDsq
                    ? 'is-danger-text'
                    : racer.status === 'NOT_STARTED'
                    ? 'is-muted-text'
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
                    secondaryIsGap ? 'has-gap-tone' : ''
                  }`}
                  data-gap-level={secondaryIsGap ? gapLevel : undefined}
                >
                  {secondaryTime}
                </span>
              )}
            </span>

            <span className="hub-mono hub-racer-pts">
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
