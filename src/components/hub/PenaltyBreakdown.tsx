'use client';

import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useWindowVirtualizer } from '@tanstack/react-virtual';
import type { Locale } from '@/data/runStore';
import { formatMsClient } from '@/lib/fisMathClient';
import { formatDecimal, formatTimeDisplayLocale } from '@/lib/formatLocale';
import { VIRTUALIZE_ROW_THRESHOLD } from '@/lib/timing/timingEngine';
import { HUB_COPY } from './hubCopy';
import type {
  LiveRacerRow,
  PenaltyBreakdownData,
  PenaltyPoolEntry,
} from './types';

interface Flip30Entry {
  racer: LiveRacerRow;
  r1Rank: number;
  r1GapMs: number;
  r2StartPos: number;
  isFirstAfter30: boolean;
}

function VirtualizedFlip30Tbody({
  rows,
  locale,
  t,
}: {
  rows: Flip30Entry[];
  locale: Locale;
  t: (typeof HUB_COPY)[Locale]['race'];
}) {
  const tbodyRef = useRef<HTMLTableSectionElement | null>(null);
  const topSpacerRef = useRef<HTMLTableCellElement | null>(null);
  const botSpacerRef = useRef<HTMLTableCellElement | null>(null);
  const [scrollMargin, setScrollMargin] = useState(0);

  useLayoutEffect(() => {
    const measure = () => {
      if (!tbodyRef.current) return;
      const top = Math.round(
        tbodyRef.current.getBoundingClientRect().top + window.scrollY
      );
      setScrollMargin((prev) => (Math.abs(prev - top) >= 1 ? top : prev));
    };
    measure();
    window.addEventListener('resize', measure, { passive: true });
    return () => window.removeEventListener('resize', measure);
  }, [rows.length]);

  const virtualizer = useWindowVirtualizer({
    count: rows.length,
    estimateSize: () => 52,
    overscan: 8,
    scrollMargin,
    initialRect: { width: 390, height: 844 },
    getItemKey: (idx) => `${rows[idx].racer.bib}-${rows[idx].r1Rank}`,
  });

  const vItems = virtualizer.getVirtualItems();
  const totalSize = virtualizer.getTotalSize();
  const paddingTop =
    vItems.length > 0
      ? Math.max(0, Math.round(vItems[0].start - virtualizer.options.scrollMargin))
      : 0;
  const paddingBottom =
    vItems.length > 0
      ? Math.max(
          0,
          Math.round(
            totalSize -
              (vItems[vItems.length - 1].end - virtualizer.options.scrollMargin)
          )
        )
      : 0;

  useLayoutEffect(() => {
    if (topSpacerRef.current) {
      topSpacerRef.current.style.height = `${paddingTop}px`;
    }
    if (botSpacerRef.current) {
      botSpacerRef.current.style.height = `${paddingBottom}px`;
    }
  }, [paddingTop, paddingBottom]);

  return (
    <tbody ref={tbodyRef} data-virtualized="true">
      {paddingTop > 0 && (
        <tr className="hub-table-spacer-row" aria-hidden="true">
          <td ref={topSpacerRef} colSpan={5} className="hub-table-spacer-cell" />
        </tr>
      )}
      {vItems.map((vRow) => {
        const entry = rows[vRow.index];
        if (!entry) return null;
        const { racer, r1Rank, r1GapMs, r2StartPos, isFirstAfter30 } = entry;
        return (
          <tr
            key={`${racer.bib}-${r1Rank}`}
            data-index={vRow.index}
            ref={virtualizer.measureElement}
            className={isFirstAfter30 ? 'hub-flip30-rest-row' : ''}
          >
            <td className="hub-mono">
              <span className="hub-flip-pos">#{r2StartPos}</span>
            </td>
            <td className="hub-mono">{racer.bib}</td>
            <td className="hub-cell-name">
              <span className="hub-cell-primary">{racer.name}</span>
              <span className="hub-cell-sub">
                {racer.nation} · {t.colRank} {r1Rank}
                {isFirstAfter30 ? ` · ${t.flip30RestDivider}` : ''}
              </span>
            </td>
            <td className="hub-mono hub-col-num">
              {formatTimeDisplayLocale(racer.r1_display, locale)}
            </td>
            <td className="hub-mono hub-col-num">
              {r1GapMs === 0
                ? formatDecimal(0, locale, 2)
                : formatTimeDisplayLocale(formatMsClient(r1GapMs, true), locale)}
            </td>
          </tr>
        );
      })}
      {paddingBottom > 0 && (
        <tr className="hub-table-spacer-row" aria-hidden="true">
          <td ref={botSpacerRef} colSpan={5} className="hub-table-spacer-cell" />
        </tr>
      )}
    </tbody>
  );
}

interface PenaltyBreakdownProps {
  locale: Locale;
  penalty: PenaltyBreakdownData;
  showThreatsOnly?: boolean;
  racers?: LiveRacerRow[];
}

function PoolTable({
  title,
  entries,
  mode,
  copy,
  locale,
}: {
  title: string;
  entries: PenaltyPoolEntry[];
  mode: 'list' | 'race';
  copy: (typeof HUB_COPY)[Locale]['race'];
  locale: Locale;
}) {
  return (
    <div className="hub-pool-block">
      <h3 className="hub-subhead">{title}</h3>
      {entries.length === 0 ? (
        <div className="hub-state-box">—</div>
      ) : (
        <div className="hub-table-wrap">
          <table className="hub-table hub-pool-table tabular-nums">
            <thead>
              <tr>
                <th>{copy.colBib}</th>
                <th>{copy.colName}</th>
                <th className="hub-col-desktop-only">{copy.colNat}</th>
                <th className="hub-col-num">{copy.colRank}</th>
                <th className="hub-col-num">
                  {mode === 'list' ? copy.colListPts : copy.colRacePts}
                </th>
                <th className="hub-col-num">{copy.colCapped}</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((row, idx) => {
                const rawListPts = row.list_points_raw ?? row.fis_points ?? null;
                const cappedListPts = row.list_points_capped ?? rawListPts;
                const racePts = row.race_points ?? null;
                const cappedRacePts = row.race_points_capped ?? racePts;
                const primaryVal = mode === 'list' ? rawListPts : racePts;
                const cappedVal = mode === 'list' ? cappedListPts : cappedRacePts;
                const wasCapped =
                  primaryVal !== null &&
                  cappedVal !== null &&
                  Math.abs(primaryVal - cappedVal) > 0.005;
                return (
                  <tr key={`${row.bib ?? 'pad'}-${row.fis_code ?? idx}`}>
                    <td className="hub-mono">{row.bib ?? '—'}</td>
                    <td className="hub-cell-name">
                      <span className="hub-cell-primary">
                        {row.name}
                        {row.is_padding ? copy.padSuffix : ''}
                      </span>
                      {row.nation && (
                        <span className="hub-cell-sub">{row.nation}</span>
                      )}
                    </td>
                    <td className="hub-mono hub-col-desktop-only">
                      {row.nation || '—'}
                    </td>
                    <td className="hub-mono hub-col-num">{row.rank ?? '—'}</td>
                    <td className="hub-mono hub-col-num">
                      {formatDecimal(primaryVal, locale, 2)}
                    </td>
                    <td
                      className={`hub-mono hub-col-num ${
                        wasCapped ? 'hub-text-warning' : ''
                      }`}
                    >
                      {formatDecimal(cappedVal, locale, 2)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function PenaltyBreakdown({
  locale,
  penalty,
  showThreatsOnly = false,
  racers = [],
}: PenaltyBreakdownProps) {
  const t = HUB_COPY[locale].race;
  const threats = penalty.threats ?? [];
  const aPool = penalty.a_pool ?? [];
  const bPool = penalty.b_pool ?? [];

  // Derive Projected Run 2 Flip-30 Start Order: exclude DSQ1/DNF1/DNS1/DNQ/DNQ2/NPS/HIDDEN;
  // flip Ranks 30 -> 1, followed by Ranks 31+ in ascending Run 1 order.
  const flip30Order = useMemo(() => {
    const EXCLUDED_R1_STATUSES = new Set([
      'DSQ1',
      'DNF1',
      'DNS1',
      'DNQ',
      'DNQ2',
      'NPS',
      'HIDDEN',
    ]);
    const withR1 = racers
      .filter((r) => {
        if (r.r1_ms === null || r.r1_ms <= 0) return false;
        const st = (r.status || '').trim().toUpperCase();
        if (EXCLUDED_R1_STATUSES.has(st)) return false;
        return true;
      })
      .sort(
        (a, b) =>
          (a.r1_ms ?? Infinity) - (b.r1_ms ?? Infinity) ||
          (a.bib ?? 9999) - (b.bib ?? 9999)
      );
    if (withR1.length === 0) return [];
    const r1LeaderMs = withR1[0].r1_ms ?? 0;
    const ranked = withR1.map((racer, idx) => ({
      racer,
      r1Rank: idx + 1,
      r1GapMs: (racer.r1_ms ?? 0) - r1LeaderMs,
    }));
    const top30Flipped = ranked.slice(0, 30).reverse();
    const rest31Plus = ranked.slice(30);
    return [...top30Flipped, ...rest31Plus].map((entry, startIdx) => ({
      ...entry,
      r2StartPos: startIdx + 1,
      isFirstAfter30: startIdx === 30,
    }));
  }, [racers]);

  if (showThreatsOnly) {
    return (
      <div className="hub-threats-wrap">
        <div className="hub-threats-section">
          <div className="hub-group-head">
            <h3 className="hub-group-title">{t.threatsTitle}</h3>
            <span className="hub-group-count tabular-nums">{threats.length}</span>
          </div>

          {penalty.confidence_note && (
            <div className="hub-note-bar is-warning">{penalty.confidence_note}</div>
          )}

          {threats.length === 0 ? (
            <div className="hub-state-box">{t.threatsEmpty}</div>
          ) : (
            <ul className="hub-threats-grid">
              {threats.map((threat, idx) => {
                const pts = threat.list_points ?? threat.fis_points ?? null;
                const badge = threat.kind || threat.status || 'THREAT';
                return (
                  <li
                    key={`${threat.bib ?? idx}-${threat.name}`}
                    className="hub-threat-item"
                  >
                    <div className="hub-threat-top">
                      <span className="hub-badge hub-badge-warning">{badge}</span>
                      <span className="hub-mono">
                        {t.colBib} {threat.bib ?? '—'} · {threat.nation || '—'}
                      </span>
                      <span className="hub-mono hub-threat-pts">
                        {pts !== null && Number.isFinite(pts)
                          ? `${pts.toFixed(2)} pts`
                          : '—'}
                      </span>
                    </div>
                    <div className="hub-threat-name">{threat.name}</div>
                    {threat.note && (
                      <div className="hub-threat-note">{threat.note}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Projected Run 2 Flip-30 Start List (30 -> 1, then 31+ ascending) */}
        <div className="hub-threats-section">
          <div className="hub-group-head">
            <h3 className="hub-group-title">{t.flip30Title}</h3>
            <span className="hub-group-count tabular-nums">
              {flip30Order.length}
            </span>
          </div>

          {flip30Order.length === 0 ? (
            <div className="hub-state-box">{t.flip30Empty}</div>
          ) : (
            <div className="hub-table-wrap">
              <table className="hub-table tabular-nums">
                <thead>
                  <tr>
                    <th>{t.flip30StartCol}</th>
                    <th>{t.colBib}</th>
                    <th>{t.colAthlete}</th>
                    <th className="hub-col-num">{t.colR1}</th>
                    <th className="hub-col-num">{t.colDiff}</th>
                  </tr>
                </thead>
                {flip30Order.length > VIRTUALIZE_ROW_THRESHOLD ? (
                  <VirtualizedFlip30Tbody
                    rows={flip30Order}
                    locale={locale}
                    t={t}
                  />
                ) : (
                  <tbody>
                    {flip30Order.map(
                      ({ racer, r1Rank, r1GapMs, r2StartPos, isFirstAfter30 }) => (
                        <tr
                          key={`${racer.bib}-${r1Rank}`}
                          className={isFirstAfter30 ? 'hub-flip30-rest-row' : ''}
                        >
                          <td className="hub-mono">
                            <span className="hub-flip-pos">#{r2StartPos}</span>
                          </td>
                          <td className="hub-mono">{racer.bib}</td>
                          <td className="hub-cell-name">
                            <span className="hub-cell-primary">{racer.name}</span>
                            <span className="hub-cell-sub">
                              {racer.nation} · {t.colRank} {r1Rank}
                              {isFirstAfter30 ? ` · ${t.flip30RestDivider}` : ''}
                            </span>
                          </td>
                          <td className="hub-mono hub-col-num">
                            {formatTimeDisplayLocale(racer.r1_display, locale)}
                          </td>
                          <td className="hub-mono hub-col-num">
                            {r1GapMs === 0
                              ? formatDecimal(0, locale, 2)
                              : formatTimeDisplayLocale(
                                  formatMsClient(r1GapMs, true),
                                  locale
                                )}
                          </td>
                        </tr>
                      )
                    )}
                  </tbody>
                )}
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (penalty.status === 'NON_FIS' || penalty.status === 'HIDDEN') {
    return (
      <div className="hub-penalty-detail">
        <div className="hub-note-bar is-warning">
          {penalty.confidence_note || penalty.status}
        </div>
      </div>
    );
  }

  return (
    <div className="hub-penalty-detail">
      {/* Structured Visual Equation Strip */}
      <div className="hub-equation-card tabular-nums">
        <div className="hub-equation-head">
          <span className="hub-field-label">{t.formulaLabel}</span>
          <div className="hub-badge-row">
            <span className="hub-badge">
              {t.boundsLabel} {penalty.category_min.toFixed(0)}–{penalty.category_max.toFixed(0)}
            </span>
            {penalty.adder > 0 && (
              <span className="hub-badge hub-badge-warning">{t.adderBadge}</span>
            )}
            {penalty.clamped && (
              <span className="hub-badge hub-badge-warning">{t.clampedBadge}</span>
            )}
            {penalty.double_max_triggered && (
              <span className="hub-badge hub-badge-danger">{t.doubleMaxBadge}</span>
            )}
          </div>
        </div>

        <div className="hub-equation-strip">
          <div className="hub-eq-group">
            <span className="hub-eq-paren">(</span>
            <div className="hub-eq-term">
              <span className="hub-eq-label">{t.sumALabel}</span>
              <span className="hub-eq-val">
                {formatDecimal(penalty.sum_a, locale, 2)}
              </span>
            </div>
            <span className="hub-eq-op">+</span>
            <div className="hub-eq-term">
              <span className="hub-eq-label">{t.sumBLabel}</span>
              <span className="hub-eq-val">
                {formatDecimal(penalty.sum_b, locale, 2)}
              </span>
            </div>
            <span className="hub-eq-op">−</span>
            <div className="hub-eq-term">
              <span className="hub-eq-label">{t.sumCLabel}</span>
              <span className="hub-eq-val">
                {formatDecimal(penalty.sum_c, locale, 2)}
              </span>
            </div>
            <span className="hub-eq-paren">)</span>
            <span className="hub-eq-op">÷ 10</span>
          </div>

          <span className="hub-eq-op">=</span>

          <div className="hub-eq-term">
            <span className="hub-eq-label">{t.rawCalcLabel}</span>
            <span className="hub-eq-val">
              {formatDecimal(penalty.raw_calc, locale, 2)}
            </span>
          </div>

          {penalty.z_value > 0 && (
            <>
              <span className="hub-eq-op">+</span>
              <div className="hub-eq-term is-warning">
                <span className="hub-eq-label">{t.zTermLabel}</span>
                <span className="hub-eq-val">
                  {formatDecimal(penalty.z_value, locale, 2)}
                </span>
              </div>
            </>
          )}

          {penalty.adder > 0 && (
            <>
              <span className="hub-eq-op">+</span>
              <div className="hub-eq-term is-warning">
                <span className="hub-eq-label">{t.adderTermLabel}</span>
                <span className="hub-eq-val">
                  {formatDecimal(penalty.adder, locale, 2)}
                </span>
              </div>
            </>
          )}

          <span className="hub-eq-arrow">→</span>

          <div className="hub-eq-term is-result">
            <span className="hub-eq-label">{t.appliedLabel}</span>
            <span className="hub-eq-val is-accent">
              {formatDecimal(
                penalty.applied_penalty ?? penalty.provisional_calc,
                locale,
                2
              )}
            </span>
          </div>
        </div>

        {penalty.confidence_note && (
          <p className="hub-confidence-note">{penalty.confidence_note}</p>
        )}
      </div>

      <PoolTable title={t.poolALabel} entries={aPool} mode="list" copy={t} locale={locale} />
      <PoolTable title={t.poolBLabel} entries={bPool} mode="list" copy={t} locale={locale} />
      <PoolTable title={t.poolCLabel} entries={aPool} mode="race" copy={t} locale={locale} />
    </div>
  );
}
