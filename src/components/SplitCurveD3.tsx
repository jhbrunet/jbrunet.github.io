'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  FIS_CURVE_POINTS,
  getMatchedFisCurvePoint,
  type FisCurvePoint,
} from '@/data/careerData';
import {
  getRunTelemetry,
  subscribeRunTelemetry,
  useRunStore,
  type Locale,
} from '@/data/runStore';
import { playSplitTick } from '@/lib/alpineAudio';
import { formatDecimal } from '@/lib/formatLocale';
import { buildPolylinePath, createLinearScale } from '@/lib/svgChartMath';

interface SplitCurveD3Props {
  locale: Locale;
  activeGate: string;
  reducedMotion: boolean;
  compact?: boolean;
  idPrefix?: string;
}

const SVG_WIDTH = 440;
const SVG_HEIGHT = 168;
const MARGIN = { top: 14, right: 34, bottom: 24, left: 40 };
const Y_TICKS = [120, 90, 60, 35];

export function SplitCurveD3({
  locale,
  activeGate,
  reducedMotion,
  compact = false,
  idPrefix = '',
}: SplitCurveD3Props) {
  const clipId = useId();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const gsPathRef = useRef<SVGPathElement | null>(null);
  const slPathRef = useRef<SVGPathElement | null>(null);
  const pbClipRectRef = useRef<SVGRectElement | null>(null);
  const apexTagRef = useRef<SVGTextElement | null>(null);
  const draggingRef = useRef<boolean>(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);

  const innerW = SVG_WIDTH - MARGIN.left - MARGIN.right;
  const innerH = SVG_HEIGHT - MARGIN.top - MARGIN.bottom;

  const { xScale, yScale, gsListPath, slListPath, gsPbPath, coords } = useMemo(() => {
    const x = createLinearScale(
      [0, FIS_CURVE_POINTS.length - 1],
      [MARGIN.left, MARGIN.left + innerW]
    );

    // Inverted domain so lower FIS points (better performance) climb upward visually
    const y = createLinearScale([135, 25], [MARGIN.top + innerH, MARGIN.top]);

    const mapped = FIS_CURVE_POINTS.map((pt, idx) => ({
      point: pt,
      cx: x(idx),
      gsY: y(pt.gsPoints),
      slY: pt.slPoints !== null ? y(pt.slPoints) : null,
    }));

    const listOnly = mapped.filter((m) => !m.point.isRacePbExtension);
    const slOnly = mapped.filter((m) => m.slY !== null);
    const pbTail = mapped.slice(-2);

    return {
      xScale: x,
      yScale: y,
      gsListPath: buildPolylinePath(listOnly.map((d) => [d.cx, d.gsY])),
      slListPath: buildPolylinePath(slOnly.map((d) => [d.cx, d.slY ?? d.gsY])),
      gsPbPath: buildPolylinePath(pbTail.map((d) => [d.cx, d.gsY])),
      coords: mapped,
    };
  }, [innerH, innerW]);

  const pbStartX = coords[4]?.cx ?? xScale(4);
  const pbEndX = coords[5]?.cx ?? xScale(5);
  const pbSpan = pbEndX - pbStartX + 12;

  // Drive SVG stroke-dashoffset and PB clip width directly via DOM refs (0 React re-renders on scroll!)
  useEffect(() => {
    const gsEl = gsPathRef.current;
    const slEl = slPathRef.current;
    const gsLen = gsEl ? gsEl.getTotalLength() : 0;
    const slLen = slEl ? slEl.getTotalLength() : 0;

    if (gsEl && gsLen > 0) {
      gsEl.setAttribute('stroke-dasharray', String(gsLen));
    }
    if (slEl && slLen > 0) {
      slEl.setAttribute('stroke-dasharray', String(slLen));
    }

    const applyProgress = (progress: number) => {
      const isComebackGateReached =
        activeGate === '07' || activeGate === '08' || progress >= 0.72;
      const effectiveListDraw = reducedMotion
        ? 1
        : Math.min(1, Math.max(0.08, (progress - 0.06) / 0.62));
      const effectivePbDraw = reducedMotion
        ? 1
        : isComebackGateReached
        ? Math.min(1, Math.max(0.82, (progress - 0.66) / 0.14))
        : 0;

      if (gsEl && gsLen > 0) {
        gsEl.setAttribute(
          'stroke-dashoffset',
          String(gsLen * (1 - effectiveListDraw))
        );
      }
      if (slEl && slLen > 0) {
        slEl.setAttribute(
          'stroke-dashoffset',
          String(slLen * (1 - effectiveListDraw))
        );
      }
      if (pbClipRectRef.current) {
        pbClipRectRef.current.setAttribute(
          'width',
          String(Math.max(0, pbSpan * effectivePbDraw))
        );
      }
      if (apexTagRef.current) {
        apexTagRef.current.classList.toggle('is-visible', effectivePbDraw > 0.7);
      }
    };

    applyProgress(getRunTelemetry().progress);
    return subscribeRunTelemetry(({ progress }) => {
      applyProgress(progress);
    });
  }, [activeGate, reducedMotion, pbSpan, gsListPath, slListPath]);

  // Pick highlighted datum from manual/scrub inspection or current active gate
  const scrollMatchedPoint: FisCurvePoint = useMemo(
    () => getMatchedFisCurvePoint(activeGate, activeGate === '04' ? 0.5 : 0.3),
    [activeGate]
  );

  const activeDatum =
    FIS_CURVE_POINTS.find((p) => p.id === selectedId) ?? scrollMatchedPoint;
  const activeCoord =
    coords.find((c) => c.point.id === activeDatum.id) ?? coords[0];

  // Continuous finger-drag & pointer scrubbing across the SVG plot area
  const selectNearestFromClientX = (clientX: number) => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const rect = svgEl.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((clientX - rect.left) / rect.width) * SVG_WIDTH;
    let nearest = coords[0];
    let bestDist = Infinity;
    for (const c of coords) {
      const dist = Math.abs(c.cx - svgX);
      if (dist < bestDist) {
        bestDist = dist;
        nearest = c;
      }
    }
    setSelectedId((prev) => {
      if (prev !== nearest.point.id) {
        playSplitTick(useRunStore.getState().soundEnabled);
      }
      return nearest.point.id;
    });
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    draggingRef.current = true;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors on synthetic events
    }
    selectNearestFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingRef.current || e.pointerType === 'mouse') {
      selectNearestFromClientX(e.clientX);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    draggingRef.current = false;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
  };

  return (
    <div className={`split-curve-wrap ${compact ? 'is-compact' : ''}`}>
      <svg
        ref={svgRef}
        id={idPrefix ? `${idPrefix}split-curve-svg` : compact ? undefined : 'split-curve-svg'}
        viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
        className="split-curve-svg"
        role="img"
        aria-label={
          locale === 'en'
            ? 'FIS GS and SL list-points progression curve from 127.09 down to 36.84 (#459 world rank) and 34.95 personal best race score.'
            : 'Courbe de progression des points FIS en GS et SL de 127,09 jusqu’à 36,84 (#459 mondial) et record à 34,95.'
        }
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => {
          draggingRef.current = false;
          setSelectedId(null);
        }}
      >
        <defs>
          <clipPath id={clipId}>
            <rect
              ref={pbClipRectRef}
              x={pbStartX}
              y={0}
              width={reducedMotion ? pbSpan : 0}
              height={SVG_HEIGHT}
            />
          </clipPath>
        </defs>

        {/* Horizontal Reference Hairlines */}
        {Y_TICKS.map((tick) => {
          const ty = yScale(tick);
          return (
            <g key={tick}>
              <line
                x1={MARGIN.left}
                x2={SVG_WIDTH - MARGIN.right}
                y1={ty}
                y2={ty}
                className="curve-grid-line"
              />
              <text
                x={MARGIN.left - 8}
                y={ty + 4}
                textAnchor="end"
                className="curve-axis-label"
              >
                {tick}{' '}
              </text>
            </g>
          );
        })}

        {/* Vertical Swiss Timing Scrub Crosshair */}
        {activeCoord && (
          <line
            x1={activeCoord.cx}
            x2={activeCoord.cx}
            y1={MARGIN.top}
            y2={MARGIN.top + innerH}
            className={`curve-scrub-crosshair ${selectedId ? 'is-scrubbing' : ''}`}
          />
        )}

        {/* Ghost under-trace for spatial context prior to gate pass */}
        <path d={slListPath} className="curve-path-ghost" />
        <path d={gsListPath} className="curve-path-ghost" />

        {/* Secondary SL List Points Path */}
        <path ref={slPathRef} d={slListPath} className="curve-path-sl" />

        {/* Primary GS List Points Path (Scroll-scrubbed Signature Trace) */}
        <path ref={gsPathRef} d={gsListPath} className="curve-path-gs" />

        {/* Comeback Single-Race 34.95 PB Dashed Tail */}
        <path
          d={gsPbPath}
          className="curve-path-pb"
          clipPath={`url(#${clipId})`}
        />

        {/* X Axis Tick Labels & Square Nodes */}
        {coords.map((item) => {
          const isSelected = activeDatum.id === item.point.id;
          const isPressed = selectedId === item.point.id;
          const isComebackGate = activeGate === '07' || activeGate === '08';
          const isReached = item.point.isRacePbExtension
            ? reducedMotion || isComebackGate
            : reducedMotion || Number(activeGate) >= Number(item.point.gate);

          return (
            <g key={item.point.id}>
              <text
                x={item.cx}
                y={SVG_HEIGHT - 8}
                textAnchor="middle"
                className={`curve-axis-label ${isSelected ? 'is-active' : ''}`}
              >
                {item.point.xLabel[locale]}{' '}
              </text>

              {item.slY !== null && (
                <rect
                  x={item.cx - 2.5}
                  y={item.slY - 2.5}
                  width={5}
                  height={5}
                  className={`curve-node-sl ${isReached ? 'is-reached' : ''}`}
                />
              )}

              {/* Square Marker + >=44px Accessible Hit Target */}
              <rect
                x={isSelected ? item.cx - 4.5 : item.cx - 3.5}
                y={isSelected ? item.gsY - 4.5 : item.gsY - 3.5}
                width={isSelected ? 9 : 7}
                height={isSelected ? 9 : 7}
                className={`curve-node-gs ${
                  item.point.isRacePbExtension ? 'is-pb-node' : ''
                } ${isReached ? 'is-reached' : ''} ${
                  isSelected ? 'is-selected' : ''
                }`}
              />

              <rect
                x={item.cx - 35}
                y={MARGIN.top}
                width={70}
                height={innerH}
                tabIndex={0}
                role="button"
                aria-pressed={isPressed}
                aria-label={`${item.point.periodLabel[locale]}: GS ${item.point.gsPoints} (${
                  item.point.gsRank === '12th' && locale === 'fr'
                    ? '12e'
                    : item.point.gsRank
                })`}
                className="curve-hit-zone"
                onFocus={() => setSelectedId(item.point.id)}
                onBlur={() => setSelectedId(null)}
                onClick={() =>
                  setSelectedId((prev) =>
                    prev === item.point.id ? null : item.point.id
                  )
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedId(item.point.id);
                  } else if (e.key === 'Escape' && selectedId === item.point.id) {
                    setSelectedId(null);
                  }
                }}
              />
            </g>
          );
        })}

        {/* Terminal 34.95 Apex Callout */}
        <text
          ref={apexTagRef}
          x={(coords[5]?.cx ?? xScale(5)) - 6}
          y={(coords[5]?.gsY ?? yScale(34.95)) - 10}
          textAnchor="end"
          className={`curve-apex-tag ${reducedMotion ? 'is-visible' : ''}`}
        >
          {locale === 'en' ? '34.95 PB' : '34,95 REC'}
        </text>
      </svg>

      {/* Live / Inspected Split Readout Strip Directly Below Chart */}
      <div
        id={idPrefix ? `${idPrefix}curve-readout` : compact ? undefined : 'curve-readout'}
        className="split-active-readout"
        aria-live="polite"
      >
        <div className="readout-row-top">
          <span className="readout-period">{activeDatum.periodLabel[locale]}</span>{' '}
          <span className="readout-note">{activeDatum.note[locale]}</span>
        </div>
        <div className="readout-row-metrics tabular-nums">
          <span className="readout-gs">
            GS {formatDecimal(activeDatum.gsPoints, locale, 2)} (
            {activeDatum.gsRank === '12th' && locale === 'fr'
              ? '12e'
              : activeDatum.gsRank}
            )
          </span>{' '}
          {activeDatum.slPoints !== null && (
            <span className="readout-sl">
              SL {formatDecimal(activeDatum.slPoints, locale, 2)} ({activeDatum.slRank})
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
