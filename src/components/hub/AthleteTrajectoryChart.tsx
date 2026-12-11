'use client';

import { useMemo, useRef, useState } from 'react';
import { line, scaleLinear } from 'd3';
import type { Locale } from '@/data/runStore';
import { HUB_COPY } from './hubCopy';
import type { AthletePointsHistoryEntry } from './types';

interface AthleteTrajectoryChartProps {
  locale: Locale;
  athleteName: string;
  history: AthletePointsHistoryEntry[];
}

const SVG_W = 460;
const SVG_H = 220;
const MARGIN = { top: 18, right: 20, bottom: 32, left: 44 };
const PLOT_DISCS = ['GS', 'SL', 'SG', 'DH'] as const;
type PlotDisc = (typeof PLOT_DISCS)[number];

function shortListLabel(name?: string | null): string {
  const safe = (name || '').trim();
  if (!safe) return '—';
  const m = safe.match(/(\d{4}\/\d{2})/);
  const listNum = safe.match(/(\d+)(?:st|nd|rd|th)/i);
  if (listNum && m) return `L${listNum[1]} ${m[1].slice(2)}`;
  if (m) return m[1];
  return safe.slice(0, 8);
}

export function AthleteTrajectoryChart({
  locale,
  athleteName,
  history,
}: AthleteTrajectoryChartProps) {
  const t = HUB_COPY[locale].athletes;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingRef = useRef(false);

  // Reverse history so chronological progression goes left -> right
  const chronological = useMemo(() => {
    const safeHistory = Array.isArray(history) ? history : [];
    return safeHistory.slice(0, 14).reverse();
  }, [history]);

  const availableDiscs = useMemo<PlotDisc[]>(() => {
    return PLOT_DISCS.filter((d) =>
      chronological.some(
        (h) => h.points?.[d] !== null && h.points?.[d] !== undefined
      )
    );
  }, [chronological]);

  const [hiddenDiscs, setHiddenDiscs] = useState<Record<string, boolean>>({});
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const visibleDiscs = useMemo(
    () => availableDiscs.filter((d) => !hiddenDiscs[d]),
    [availableDiscs, hiddenDiscs]
  );

  const innerW = SVG_W - MARGIN.left - MARGIN.right;
  const innerH = SVG_H - MARGIN.top - MARGIN.bottom;

  const { xScale, yScale, yTicks, seriesPaths, xTicks } = useMemo(() => {
    const count = chronological.length;
    const x = scaleLinear()
      .domain([0, Math.max(1, count - 1)])
      .range([MARGIN.left, MARGIN.left + innerW]);

    const vals: number[] = [];
    for (const h of chronological) {
      for (const d of visibleDiscs) {
        const v = h.points?.[d];
        if (v !== null && v !== undefined && Number.isFinite(v)) {
          vals.push(v);
        }
      }
    }

    const rawMin = vals.length > 0 ? Math.min(...vals) : 0;
    const rawMax = vals.length > 0 ? Math.max(...vals) : 100;
    const pad = Math.max(8, (rawMax - rawMin) * 0.14);
    const domainMin = Math.max(0, Math.floor((rawMin - pad) / 5) * 5);
    const domainMax = Math.ceil((rawMax + pad) / 5) * 5;

    // Inverted domain: lower FIS points climb UPWARD visually
    const y = scaleLinear()
      .domain([domainMax, domainMin])
      .range([MARGIN.top + innerH, MARGIN.top]);

    const tickCount = 4;
    const ticks: number[] = [];
    for (let i = 0; i < tickCount; i += 1) {
      const ratio = i / (tickCount - 1);
      ticks.push(Math.round(domainMin + (domainMax - domainMin) * ratio));
    }

    const lineGen = line<{ idx: number; val: number }>()
      .x((d) => x(d.idx))
      .y((d) => y(d.val));

    const paths = visibleDiscs.map((disc) => {
      const pts: Array<{ idx: number; val: number; cx: number; cy: number }> = [];
      chronological.forEach((h, idx) => {
        const val = h.points?.[disc];
        if (val !== null && val !== undefined && Number.isFinite(val)) {
          pts.push({ idx, val, cx: x(idx), cy: y(val) });
        }
      });
      return {
        disc,
        d: lineGen(pts) ?? '',
        pts,
      };
    });

    const xTickIndices: number[] = [];
    if (count > 0) {
      xTickIndices.push(0);
      if (count > 2) xTickIndices.push(Math.floor((count - 1) / 2));
      if (count > 1) xTickIndices.push(count - 1);
    }

    return {
      xScale: x,
      yScale: y,
      yTicks: ticks,
      seriesPaths: paths,
      xTicks: xTickIndices,
    };
  }, [chronological, visibleDiscs, innerW, innerH]);

  if (chronological.length < 2 || availableDiscs.length === 0) {
    return (
      <div className="hub-chart-empty">
        <span>{t.chartEmpty}</span>
      </div>
    );
  }

  const clampedIdx =
    activeIdx !== null
      ? Math.min(chronological.length - 1, Math.max(0, activeIdx))
      : chronological.length - 1;
  const activeEntry = chronological[clampedIdx];
  const activeX = xScale(clampedIdx);

  const selectFromClientX = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((clientX - rect.left) / rect.width) * SVG_W;
    const ratio = (svgX - MARGIN.left) / innerW;
    const idx = Math.round(
      Math.max(0, Math.min(1, ratio)) * (chronological.length - 1)
    );
    setActiveIdx(idx);
  };

  const toggleDisc = (disc: PlotDisc) => {
    setHiddenDiscs((prev) => {
      const next = { ...prev, [disc]: !prev[disc] };
      const remaining = availableDiscs.filter((d) => !next[d]);
      if (remaining.length === 0) return prev;
      return next;
    });
  };

  const getEntryLabel = (entry: AthletePointsHistoryEntry) =>
    entry.list_name ||
    ((entry as unknown as { list?: string; season?: string }).list
      ? `${(entry as unknown as { list?: string; season?: string }).list} ${
          (entry as unknown as { list?: string; season?: string }).season || ''
        }`.trim()
      : '—');

  return (
    <div className="hub-trajectory-wrap">
      <div className="hub-trajectory-head">
        <span className="hub-field-label">{t.chartTitle}</span>
        <div className="hub-trajectory-legend">
          {availableDiscs.map((disc) => {
            const isOn = !hiddenDiscs[disc];
            return (
              <button
                key={disc}
                type="button"
                className={`hub-legend-chip is-disc-${disc.toLowerCase()} ${
                  isOn ? 'is-on' : 'is-off'
                }`}
                aria-pressed={isOn}
                onClick={() => toggleDisc(disc)}
              >
                <span className="hub-legend-sq" aria-hidden="true" />
                <span>{disc}</span>
              </button>
            );
          })}
        </div>
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        className="hub-trajectory-svg"
        role="img"
        aria-label={`${athleteName} — ${t.chartTitle}`}
        onPointerDown={(e) => {
          draggingRef.current = true;
          selectFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (draggingRef.current || e.pointerType === 'mouse') {
            selectFromClientX(e.clientX);
          }
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onPointerLeave={() => {
          draggingRef.current = false;
        }}
      >
        {yTicks.map((tick) => {
          const ty = yScale(tick);
          return (
            <g key={tick}>
              <line
                x1={MARGIN.left}
                x2={SVG_W - MARGIN.right}
                y1={ty}
                y2={ty}
                className="hub-traj-grid"
              />
              <text
                x={MARGIN.left - 8}
                y={ty + 4}
                textAnchor="end"
                className="hub-traj-axis"
              >
                {tick}{' '}
              </text>
            </g>
          );
        })}

        <line
          x1={activeX}
          x2={activeX}
          y1={MARGIN.top}
          y2={MARGIN.top + innerH}
          className="hub-traj-crosshair"
        />

        {seriesPaths.map(({ disc, d, pts }) => (
          <g key={disc}>
            {d && (
              <path
                d={d}
                className={`hub-traj-path is-disc-${disc.toLowerCase()}`}
              />
            )}
            {pts.map((p) => {
              const isFocus = p.idx === clampedIdx;
              return (
                <rect
                  key={`${disc}-${p.idx}`}
                  x={isFocus ? p.cx - 4 : p.cx - 2.5}
                  y={isFocus ? p.cy - 4 : p.cy - 2.5}
                  width={isFocus ? 8 : 5}
                  height={isFocus ? 8 : 5}
                  className={`hub-traj-node is-disc-${disc.toLowerCase()} ${
                    isFocus ? 'is-focus' : ''
                  }`}
                />
              );
            })}
          </g>
        ))}

        {xTicks.map((idx) => (
          <text
            key={idx}
            x={xScale(idx)}
            y={SVG_H - 8}
            textAnchor={
              idx === 0
                ? 'start'
                : idx === chronological.length - 1
                ? 'end'
                : 'middle'
            }
            className="hub-traj-axis"
          >
            {shortListLabel(getEntryLabel(chronological[idx]))}{' '}
          </text>
        ))}
      </svg>

      {activeEntry && (
        <div className="hub-traj-readout tabular-nums" aria-live="polite">
          <span className="hub-traj-list-name">{getEntryLabel(activeEntry)}</span>{' '}
          <div className="hub-traj-vals">
            {visibleDiscs.map((d) => {
              const val = activeEntry.points?.[d];
              return (
                <span
                  key={d}
                  className={`hub-traj-val is-disc-${d.toLowerCase()}`}
                >
                  {d} {val !== null && val !== undefined ? val.toFixed(2) : '—'}{' '}
                </span>
              );
            })}
          </div>
        </div>
      )}
      <div className="hub-traj-hint">{t.chartLegendHint}</div>
    </div>
  );
}
