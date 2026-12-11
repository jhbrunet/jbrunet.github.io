'use client';

import { Fragment, type RefObject } from 'react';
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
  isLiveSourceKind: boolean;
  isHiddenMode: boolean;
  isFisArchive: boolean;
  displayedSeason: number;
  displayedCategory: string;
  seasonOptions: number[];
  categoryOptions: string[];
  isSeasonModified: boolean;
  isCategoryModified: boolean;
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
  onSeasonChange: (season: number) => void;
  onCategoryChange: (cat: string) => void;
  onResetRules: () => void;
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
  isLiveSourceKind,
  isHiddenMode,
  isFisArchive,
  displayedSeason,
  displayedCategory,
  seasonOptions,
  categoryOptions,
  isSeasonModified,
  isCategoryModified,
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
  onSeasonChange,
  onCategoryChange,
  onResetRules,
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

  const hasRulesOverride = isSeasonModified || isCategoryModified;
  const activeMobileFilterCount =
    (statusFilter !== 'ALL' ? 1 : 0) +
    (sortKey !== 'rank' || sortDir !== 'asc' ? 1 : 0) +
    (isSeasonModified ? 1 : 0) +
    (isCategoryModified ? 1 : 0);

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
      {/* Compact Single-Row Utility Bar + Expandable Mobile Filter/Sort/Rules Drawer */}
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
              <Fragment key={st}>
                <button
                  type="button"
                  className={`hub-micro-chip ${
                    statusFilter === st ? 'is-active' : ''
                  }`}
                  aria-pressed={statusFilter === st}
                  onClick={() => onStatusFilterChange(st)}
                >
                  {lbl}
                </button>{' '}
              </Fragment>
            ))}
          </div>{' '}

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
            </button>{' '}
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
          </div>{' '}

          <button
            type="button"
            className={`hub-mobile-filter-toggle ${
              mobileFiltersOpen || activeMobileFilterCount > 0
                ? 'is-active'
                : ''
            } ${activeMobileFilterCount > 0 ? 'has-overrides' : ''}`}
            data-filters-active-count={activeMobileFilterCount}
            aria-expanded={mobileFiltersOpen}
            aria-label={t.filtersAria}
            onClick={onToggleMobileFilters}
          >
            {activeMobileFilterCount > 0 && (
              <span className="hub-filter-active-dot" aria-hidden="true" />
            )}{' '}
            <span>{t.filtersBtn}</span>
            {activeMobileFilterCount > 0 && (
              <>
                {' '}
                <span className="hub-filter-count-badge tabular-nums">
                  {activeMobileFilterCount}
                </span>
              </>
            )}
          </button>
        </div>

        {mobileFiltersOpen && (
          <div className="hub-mobile-filter-drawer">
            <div className="hub-drawer-section">
              <span className="hub-drawer-section-lbl">
                {t.statusSectionLabel}
              </span>{' '}
              <div
                className="hub-chip-group"
                role="group"
                aria-label={t.statusFilterAria}
              >
                {statusFilterOptions.map(([st, lbl]) => (
                  <Fragment key={st}>
                    <button
                      type="button"
                      className={`hub-micro-chip ${
                        statusFilter === st ? 'is-active' : ''
                      }`}
                      aria-pressed={statusFilter === st}
                      onClick={() => onStatusFilterChange(st)}
                    >
                      {lbl}
                    </button>{' '}
                  </Fragment>
                ))}
              </div>
            </div>{' '}

            <div className="hub-drawer-section">
              <span className="hub-drawer-section-lbl">
                {t.sortSectionLabel}
              </span>{' '}
              <div className="hub-sort-strip">
                {sortPillOptions.map(([k, lbl]) => (
                  <Fragment key={k}>
                    <button
                      type="button"
                      className={`hub-sort-pill ${
                        sortKey === k ? 'is-active' : ''
                      }`}
                      aria-label={`${t.sortAriaPrefix} ${lbl}`}
                      onClick={() => onToggleSort(k)}
                    >
                      {lbl}
                      {sortArrow(k)}
                    </button>{' '}
                  </Fragment>
                ))}
              </div>
            </div>

            {isLiveSourceKind && (
              <div className="hub-drawer-section hub-drawer-rules-section">
                <div className="hub-drawer-rules-head">
                  <span className="hub-drawer-section-lbl">
                    {t.rulesSectionLabel}
                  </span>
                  {hasRulesOverride && (
                    <button
                      type="button"
                      className="hub-drawer-reset-btn"
                      onClick={onResetRules}
                    >
                      {t.resetRulesBtn}
                    </button>
                  )}
                </div>
                <div className="hub-drawer-rules-grid">
                  <div className="hub-field-inline is-compact">
                    <label
                      htmlFor="hub-race-season-drawer"
                      className={`hub-field-label ${
                        isSeasonModified ? 'is-modified' : ''
                      }`}
                    >
                      {t.seasonLabel}
                    </label>
                    <select
                      id="hub-race-season-drawer"
                      className={`hub-select is-compact ${
                        isSeasonModified ? 'is-modified' : ''
                      }`}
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
                    <label
                      htmlFor="hub-race-cat-drawer"
                      className={`hub-field-label ${
                        isCategoryModified ? 'is-modified' : ''
                      }`}
                    >
                      {t.catLabel}
                    </label>
                    <select
                      id="hub-race-cat-drawer"
                      className={`hub-select is-compact ${
                        isCategoryModified ? 'is-modified' : ''
                      }`}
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
              </div>
            )}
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
          <div
            id="race-view-results"
            className="hub-sheet-list tabular-nums"
            data-time-mode={timeMode}
          >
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
                  <span
                    className={`hub-head-static is-right hub-head-time ${
                      timeMode === 'DIFF' ? 'is-diff-mode' : ''
                    }`}
                  >
                    {timeMode === 'DIFF' ? t.colDiff : t.colTotal}
                  </span>
                  <button
                    type="button"
                    className={`hub-head-sort-btn is-right hub-head-pts ${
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
                  <span
                    className={`hub-head-static is-right hub-head-time ${
                      timeMode === 'DIFF' ? 'is-diff-mode' : ''
                    }`}
                  >
                    {timeMode === 'DIFF' ? t.colDiff : t.colTotal}
                  </span>
                  <span className="hub-head-static is-right hub-head-pts">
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
