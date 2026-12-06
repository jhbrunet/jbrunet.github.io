'use client';

import type { RefObject } from 'react';
import type { Locale } from '@/data/runStore';
import type { HUB_COPY } from './hubCopy';
import type {
  RaceSortKey,
  RaceStatusFilter,
  SortDir,
  TimeDisplayMode,
} from './hubStore';
import { RacerDetailPanel } from './RacerInspectorPanel';
import type { NormalizedRacer } from './raceTelemetryUtils';
import { MemoTimingRow } from './RaceTimingRow';

interface RaceTimingSheetProps {
  t: (typeof HUB_COPY)[Locale]['race'];
  search: string;
  statusFilter: RaceStatusFilter;
  sortKey: RaceSortKey;
  sortDir: SortDir;
  timeMode: TimeDisplayMode;
  mobileFiltersOpen: boolean;
  isLiveFeed: boolean;
  isHiddenMode: boolean;
  isFisArchive: boolean;
  numRuns: number;
  disciplineForCalc: string;
  leaderDisplay: string;
  displayPenaltyValue: number | null;
  normalizedCount: number;
  displayedRacers: NormalizedRacer[];
  selectedRacerKey: string | null;
  selectedRacer: NormalizedRacer | null;
  pinnedSet: Set<string>;
  myFisCode: string;
  flashedKeys: Record<string, boolean>;
  isDesktopSplit: boolean;
  showDesktopPin: boolean;
  canShowFlip30Divider: boolean;
  searchInputRef: RefObject<HTMLInputElement | null>;
  onSearchChange: (val: string) => void;
  onStatusFilterChange: (st: RaceStatusFilter) => void;
  onToggleSort: (k: RaceSortKey) => void;
  onTimeModeChange: (m: TimeDisplayMode) => void;
  onToggleMobileFilters: () => void;
  onSelectRow: (rowKey: string) => void;
  onCloseSelected: () => void;
  onTogglePin: (token: string) => void;
  onOpenTargetCalc: (params: {
    discipline: string;
    leaderDisplay: string;
    penalty: number;
    run1Display?: string;
    targetPts?: number;
  }) => void;
  onLookupAthlete: (fisCode: string) => void;
}

export function RaceTimingSheet({
  t,
  search,
  statusFilter,
  sortKey,
  sortDir,
  timeMode,
  mobileFiltersOpen,
  isLiveFeed,
  isHiddenMode,
  isFisArchive,
  numRuns,
  disciplineForCalc,
  leaderDisplay,
  displayPenaltyValue,
  normalizedCount,
  displayedRacers,
  selectedRacerKey,
  selectedRacer,
  pinnedSet,
  myFisCode,
  flashedKeys,
  isDesktopSplit,
  showDesktopPin,
  canShowFlip30Divider,
  searchInputRef,
  onSearchChange,
  onStatusFilterChange,
  onToggleSort,
  onTimeModeChange,
  onToggleMobileFilters,
  onSelectRow,
  onCloseSelected,
  onTogglePin,
  onOpenTargetCalc,
  onLookupAthlete,
}: RaceTimingSheetProps) {
  const sortArrow = (key: RaceSortKey) => {
    if (sortKey !== key) return '';
    return sortDir === 'asc' ? ' ▲' : ' ▼';
  };

  const activeMobileFilterCount =
    (statusFilter !== 'ALL' ? 1 : 0) +
    (sortKey !== 'rank' || sortDir !== 'asc' ? 1 : 0);

  const statusFilterOptions: Array<readonly [RaceStatusFilter, string]> = [
    ['ALL', t.statusAll],
    ['QLF', t.statusQlf],
    ...(isLiveFeed ? ([['ON_COURSE', t.statusOnCourse]] as const) : []),
    ['DNF_DNS', t.statusDnfDns],
  ];

  const sortPillOptions: Array<[RaceSortKey, string]> = [
    ['rank', t.colRank],
    ['bib', t.colBib],
    ['r1', t.colR1],
    ['r2', t.colR2],
    ['start_pts', t.colStartPts],
    ['exp_pts', t.colExpPts],
  ];

  return (
    <>
      {/* Compact Single-Row Utility Bar + Expandable Mobile Filter/Sort Drawer */}
      <div className="hub-sheet-controls-wrap">
        <div className="hub-sheet-controls">
          <div className="hub-sheet-search-wrap">
            <input
              ref={searchInputRef}
              type="search"
              data-hub-search="true"
              className="hub-input hub-sheet-search"
              aria-label={t.searchAria}
              placeholder={t.searchPlaceholder}
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
            />
            {search && (
              <button
                type="button"
                className="hub-search-clear-btn"
                aria-label={t.resetSheetFilters}
                onClick={() => onSearchChange('')}
              >
                ×
              </button>
            )}
          </div>

          <div
            className="hub-chip-group hub-status-group-desktop"
            role="group"
            aria-label={t.statusFilterAria}
          >
            {statusFilterOptions.map(([st, lbl]) => (
              <button
                key={st}
                type="button"
                className={`hub-micro-chip ${
                  statusFilter === st ? 'is-active' : ''
                }`}
                aria-pressed={statusFilter === st}
                onClick={() => onStatusFilterChange(st)}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div
            className="hub-chip-group hub-timemode-group"
            role="group"
            aria-label={t.timeModeAria}
          >
            <button
              type="button"
              className={`hub-micro-chip ${
                timeMode === 'TOTAL' ? 'is-active' : ''
              }`}
              aria-pressed={timeMode === 'TOTAL'}
              onClick={() => onTimeModeChange('TOTAL')}
            >
              {t.timeModeTotal}
            </button>
            <button
              type="button"
              className={`hub-micro-chip ${
                timeMode === 'DIFF' ? 'is-active' : ''
              }`}
              aria-pressed={timeMode === 'DIFF'}
              onClick={() => onTimeModeChange('DIFF')}
            >
              {t.timeModeDiff}
            </button>
          </div>

          <button
            type="button"
            className={`hub-mobile-filter-toggle ${
              mobileFiltersOpen || activeMobileFilterCount > 0
                ? 'is-active'
                : ''
            }`}
            aria-expanded={mobileFiltersOpen}
            aria-label={t.filtersAria}
            onClick={onToggleMobileFilters}
          >
            <span>{t.filtersBtn}</span>
            {activeMobileFilterCount > 0 && (
              <span className="hub-filter-count-badge tabular-nums">
                {activeMobileFilterCount}
              </span>
            )}
          </button>
        </div>

        {mobileFiltersOpen && (
          <div className="hub-mobile-filter-drawer">
            <div
              className="hub-chip-group"
              role="group"
              aria-label={t.statusFilterAria}
            >
              {statusFilterOptions.map(([st, lbl]) => (
                <button
                  key={st}
                  type="button"
                  className={`hub-micro-chip ${
                    statusFilter === st ? 'is-active' : ''
                  }`}
                  aria-pressed={statusFilter === st}
                  onClick={() => onStatusFilterChange(st)}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="hub-sort-strip">
              {sortPillOptions.map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  className={`hub-sort-pill ${
                    sortKey === k ? 'is-active' : ''
                  }`}
                  aria-label={`${t.sortAriaPrefix} ${lbl}`}
                  onClick={() => onToggleSort(k)}
                >
                  {lbl}
                  {sortArrow(k)}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {isHiddenMode ? (
        <div className="hub-state-box">{t.hiddenFieldNotice}</div>
      ) : normalizedCount === 0 ? (
        <div className="hub-state-box">{t.emptyField}</div>
      ) : displayedRacers.length === 0 ? (
        <div className="hub-state-box">
          <div>{t.emptyFilter}</div>
          <div className="hub-empty-actions">
            <button
              type="button"
              className="hub-btn hub-btn-secondary"
              onClick={() => {
                onSearchChange('');
                onStatusFilterChange('ALL');
              }}
            >
              {t.resetSheetFilters}
            </button>
          </div>
        </div>
      ) : (
        <div
          className={`hub-race-cockpit-grid ${
            isDesktopSplit ? 'has-inspector' : ''
          }`}
        >
          <div id="race-view-results" className="hub-sheet-list">
            <div
              className={`hub-sheet-head ${
                showDesktopPin ? 'has-pin-col' : ''
              }`}
            >
              {showDesktopPin ? (
                <>
                  <span aria-hidden="true">★</span>
                  <button
                    type="button"
                    className={`hub-head-sort-btn ${
                      sortKey === 'rank' ? 'is-active' : ''
                    }`}
                    onClick={() => onToggleSort('rank')}
                  >
                    {t.colRank}
                    {sortArrow('rank')}
                  </button>
                  <button
                    type="button"
                    className={`hub-head-sort-btn ${
                      sortKey === 'bib' ? 'is-active' : ''
                    }`}
                    onClick={() => onToggleSort('bib')}
                  >
                    {t.colBib}
                    {sortArrow('bib')}
                  </button>
                  <button
                    type="button"
                    className={`hub-head-sort-btn is-left ${
                      sortKey === 'start_pts' ? 'is-active' : ''
                    }`}
                    onClick={() => onToggleSort('start_pts')}
                  >
                    {t.colAthlete}
                    {sortArrow('start_pts')}
                  </button>
                  <button
                    type="button"
                    className={`hub-head-sort-btn is-right hub-col-wide-only ${
                      sortKey === 'r1' ? 'is-active' : ''
                    }`}
                    onClick={() => onToggleSort('r1')}
                  >
                    {t.colR1}
                    {sortArrow('r1')}
                  </button>
                  <button
                    type="button"
                    className={`hub-head-sort-btn is-right hub-col-wide-only ${
                      sortKey === 'r2' ? 'is-active' : ''
                    }`}
                    onClick={() => onToggleSort('r2')}
                  >
                    {t.colR2}
                    {sortArrow('r2')}
                  </button>
                  <span className="hub-head-static is-right">
                    {timeMode === 'DIFF' ? t.colDiff : t.colTotal}
                  </span>
                  <button
                    type="button"
                    className={`hub-head-sort-btn is-right ${
                      sortKey === 'exp_pts' ? 'is-active' : ''
                    }`}
                    onClick={() => onToggleSort('exp_pts')}
                  >
                    {t.colExpPts}
                    {sortArrow('exp_pts')}
                  </button>
                  <span aria-hidden="true" />
                </>
              ) : (
                <>
                  <span className="hub-head-static">{t.colRank}</span>
                  <span className="hub-head-static">{t.colBib}</span>
                  <span className="hub-head-static">{t.colAthlete}</span>
                  <span className="hub-head-static is-right">
                    {timeMode === 'DIFF' ? t.colDiff : t.colTotal}
                  </span>
                  <span className="hub-head-static is-right">
                    {t.colExpPts}
                  </span>
                  <span aria-hidden="true" />
                </>
              )}
            </div>

            {displayedRacers.map((racer, idx) => {
              const nextRacer = displayedRacers[idx + 1];
              const showFlip30After =
                canShowFlip30Divider &&
                racer.displayRank === 30 &&
                Boolean(nextRacer) &&
                (nextRacer.displayRank === null || nextRacer.displayRank > 30);

              const isPinned = pinnedSet.has(racer.pinToken);
              const isMyFis =
                myFisCode !== '' && racer.fisCode === myFisCode;

              const drawerNode =
                !isDesktopSplit && selectedRacerKey === racer.rowKey ? (
                  <RacerDetailPanel
                    racer={racer}
                    discipline={disciplineForCalc}
                    leaderDisplay={leaderDisplay}
                    displayPenaltyValue={displayPenaltyValue}
                    numRuns={numRuns}
                    isFisArchive={isFisArchive}
                    isPinned={isPinned}
                    isInspector={false}
                    onTogglePin={onTogglePin}
                    onClose={onCloseSelected}
                    onOpenTargetCalc={onOpenTargetCalc}
                    onLookupAthlete={onLookupAthlete}
                    copy={t}
                  />
                ) : null;

              return (
                <MemoTimingRow
                  key={racer.rowKey}
                  racer={racer}
                  isSelected={selectedRacerKey === racer.rowKey}
                  isPinned={isPinned}
                  isMyFis={isMyFis}
                  isFlashed={Boolean(flashedKeys[racer.rowKey])}
                  timeMode={timeMode}
                  showInlineDrawer={!isDesktopSplit}
                  showFlip30After={showFlip30After}
                  showDesktopPin={showDesktopPin}
                  onSelect={onSelectRow}
                  onTogglePin={onTogglePin}
                  copy={t}
                  drawerNode={drawerNode}
                />
              );
            })}
          </div>

          {isDesktopSplit && (
            <aside
              className="hub-inspector-pane"
              aria-label={t.inspectorTitle}
            >
              <div className="hub-inspector-bar">
                <span className="hub-field-label">{t.inspectorTitle}</span>
              </div>
              {selectedRacer ? (
                <RacerDetailPanel
                  racer={selectedRacer}
                  discipline={disciplineForCalc}
                  leaderDisplay={leaderDisplay}
                  displayPenaltyValue={displayPenaltyValue}
                  numRuns={numRuns}
                  isFisArchive={isFisArchive}
                  isPinned={pinnedSet.has(selectedRacer.pinToken)}
                  isInspector
                  onTogglePin={onTogglePin}
                  onClose={onCloseSelected}
                  onOpenTargetCalc={onOpenTargetCalc}
                  onLookupAthlete={onLookupAthlete}
                  copy={t}
                />
              ) : (
                <div className="hub-inspector-empty">
                  <p>{t.inspectorEmpty}</p>
                </div>
              )}
            </aside>
          )}
        </div>
      )}
    </>
  );
}
