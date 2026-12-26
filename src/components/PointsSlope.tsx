'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRunStore } from '@/data/runStore';
import { playSplitTick } from '@/lib/alpineAudio';

export interface SlopePoint {
  id: string;
  gs: number;
  sl: number | null;
  tick: string;
  /** Already formatted for the page's language. */
  gsText: string;
  slText: string | null;
  place: string;
}

interface PointsSlopeProps {
  points: SlopePoint[];
  chartLabel: string;
  /** What the big number measures. */
  name: string;
}

const W = 1200;
const H = 400;
const HEADER = 72;
/** The axis reads like a hill: 130 points at the top, 20 at the bottom. */
const py = (points: number) => ((130 - points) / 110) * H;

/** Level at every season, steep in between: how a hill actually rolls. */
function rollingPath(points: ReadonlyArray<readonly [number, number]>): string {
  return points.reduce((d, [x, y], i) => {
    if (i === 0) return `M${x} ${y.toFixed(1)}`;
    const [x0, y0] = points[i - 1];
    const mid = (x0 + x) / 2;
    return `${d}C${mid} ${y0.toFixed(1)} ${mid} ${y.toFixed(1)} ${x} ${y.toFixed(1)}`;
  }, '');
}

export function PointsSlope({ points, chartLabel, name }: PointsSlopeProps) {
  const last = points.length - 1;
  // Half a column of air at each end, so the first and last labels stay inside the frame.
  const col = W / points.length;
  const { gs, gsPath, bestPath, slPath, hillPath } = useMemo(() => {
    const x = (index: number) => (W / points.length) * (index + 0.5);
    const line = points.map((p, i) => [x(i), py(p.gs)] as const);
    const slalom = points.flatMap((p, i) => (p.sl === null ? [] : [[x(i), py(p.sl)] as const]));
    const path = rollingPath(line);
    // The last mark is one race, not a list: it gets its own, broken, stretch of line.
    const best = line.length - 2;
    return {
      gs: line,
      gsPath: rollingPath(line.slice(0, best + 1)),
      bestPath: rollingPath(line.slice(best)),
      slPath: rollingPath(slalom),
      hillPath: `M0 ${line[0][1].toFixed(1)}L${path.slice(1)}L${W} ${line[line.length - 1][1].toFixed(1)}L${W} ${H}L0 ${H}Z`,
    };
  }, [points]);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const clipRef = useRef<SVGRectElement | null>(null);
  const [reached, setReached] = useState(last);
  const [picked, setPicked] = useState<number | null>(null);

  // The descent is tied to the scroll: the line is skied as the chart rises into view, and is done
  // the moment all of it is on screen, while its number is still there to read.
  useEffect(() => {
    const root = rootRef.current;
    if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    let raf = 0;
    const read = () => {
      raf = 0;
      const vh = window.innerHeight || 900;
      const rect = root.getBoundingClientRect();
      const start = vh * 0.92;
      const end = Math.min(start - vh * 0.2, Math.max(HEADER, vh - rect.height + 24));
      const run = Math.min(1, Math.max(0, (start - rect.top) / (start - end)));
      clipRef.current?.setAttribute('width', String(run >= 1 ? W : (W / (last + 1)) * (run * last + 0.5)));
      setReached(Math.min(last, Math.floor(run * last + 0.02)));
    };
    const queue = () => {
      if (!raf) raf = requestAnimationFrame(read);
    };
    read();
    // Measure only while the chart is near the screen, not along the whole page.
    const near = new IntersectionObserver(
      ([entry]) => {
        queue();
        const change = entry.isIntersecting ? window.addEventListener : window.removeEventListener;
        change('scroll', queue, { passive: true } as AddEventListenerOptions);
      },
      { rootMargin: '100px 0px' }
    );
    near.observe(root);
    window.addEventListener('resize', queue, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      near.disconnect();
      window.removeEventListener('scroll', queue);
      window.removeEventListener('resize', queue);
    };
  }, [last]);

  const pick = (index: number) => {
    if (index !== picked) playSplitTick(useRunStore.getState().soundEnabled);
    setPicked(index);
  };

  const shown = picked ?? reached;
  const point = points[shown];

  return (
    <div className="slope" ref={rootRef}>
      <div id="curve-readout" className="slope-readout tabular-nums">
        <b className="slope-value">{point.gsText}</b>{' '}
        <span className="story-row">
          <span className="slope-key">{name}</span> <span>{point.tick}</span> <span>{point.place}</span>{' '}
          {point.slText && <span className="slope-key is-slalom">{point.slText}</span>}
        </span>
      </div>

      <div className="slope-chart">
        <svg
          id="split-curve-svg"
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          role="group"
          aria-label={chartLabel}
          onPointerLeave={(event) => {
            // A tapped or clicked season stays; only a passing mouse lets go.
            if (event.pointerType === 'mouse' && !event.currentTarget.contains(document.activeElement)) {
              setPicked(null);
            }
          }}
        >
          <defs>
            <clipPath id="slope-run">
              <rect ref={clipRef} x={0} y={-20} width={W} height={H + 40} />
            </clipPath>
            <linearGradient id="slope-dusk" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" className="slope-dusk-top" />
              <stop offset="1" className="slope-dusk-foot" />
            </linearGradient>
          </defs>
          <path d={hillPath} className="slope-hill" />
          <path d={gsPath} className="slope-line is-ahead" />
          <path d={bestPath} className="slope-line is-ahead is-best" />
          <path d={slPath} className="slope-line is-slalom" clipPath="url(#slope-run)" />
          <path d={gsPath} className="slope-line" clipPath="url(#slope-run)" />
          <path d={bestPath} className="slope-line is-best" clipPath="url(#slope-run)" />
          <line x1={gs[shown][0]} x2={gs[shown][0]} y1={gs[shown][1]} y2={H} className="slope-plumb" />
          {/* Zero-length strokes: square markers that keep their shape while the chart stretches. */}
          {gs.map(([x, y], i) => (
            <path
              key={points[i].id}
              d={`M${x} ${y.toFixed(1)}h0.01`}
              className={`slope-gate ${i === shown ? 'is-shown' : i <= reached ? 'is-reached' : ''}`}
            />
          ))}
          {points.map((p, i) => (
            <rect
              key={p.id}
              x={col * i}
              y={0}
              width={col}
              height={H}
              tabIndex={0}
              role="button"
              aria-pressed={picked === i}
              aria-label={[`${p.tick}: ${p.gsText}`, p.place, p.slText].filter(Boolean).join(', ')}
              className="slope-hit"
              onPointerEnter={() => pick(i)}
              onPointerDown={() => pick(i)}
              onFocus={() => pick(i)}
              onBlur={() => setPicked(null)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  pick(i);
                } else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
                  event.preventDefault();
                  const next =
                    event.key === 'ArrowRight'
                      ? event.currentTarget.nextElementSibling
                      : event.currentTarget.previousElementSibling;
                  if (next instanceof SVGRectElement) next.focus();
                } else if (event.key === 'Escape') {
                  setPicked(null);
                }
              }}
            />
          ))}
        </svg>
        <ol className="slope-ticks" aria-hidden="true">
          {points.map((p, i) => (
            <li
              key={p.id}
              className={i === shown ? 'is-shown' : undefined}
              onPointerDown={() => pick(i)}
            >
              {/* "2021–22" sheds its century on the narrowest phones. */}
              {p.tick.split(/(20)(?=\d\d)/).map((part, k) => (k === 1 ? <i key={k}>{part}</i> : part))}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
