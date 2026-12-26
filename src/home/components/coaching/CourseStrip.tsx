/** A course seen from the side of the hill. Set gates stand in colour; the rest are only drawn. */

interface CourseStripProps {
  goal: number;
  /** How many gates stand. */
  set: number;
  /** The visitor's own gate, planted a moment ago. */
  planted: boolean;
  /** Runs from right to left, so three courses read as one switchback. */
  back: boolean;
}

const TOP = 24;
const DROP = 52;
/** In % of the strip's height: how far the skis swing, and where the poles stand so the line clears the flags. */
const SWING = 12;
const FOOT = 4;

const round = (n: number) => Math.round(n * 100) / 100;

export function CourseStrip({ goal, set, planted, back }: CourseStripProps) {
  const at = (i: number) => {
    const t = (i + 0.5) / goal;
    const x = 3 + 94 * t;
    return { x: round(back ? 100 - x : x), y: TOP + DROP * t };
  };
  const start = back ? 101 : -1;
  const end = back ? -1 : 101;

  /** Level at every gate, so the line swings like a skier rather than zigzagging. */
  const line = (gates: number) => {
    let d = `M${start} ${TOP}`;
    let from = { x: start, y: TOP };
    const stops = Array.from({ length: gates }, (_, i) => {
      const { x, y } = at(i);
      return { x, y: round(y + (i % 2 ? SWING : -SWING)) };
    });
    if (gates === goal) stops.push({ x: end, y: TOP + DROP });
    for (const to of stops) {
      const mid = round((from.x + to.x) / 2);
      d += `C${mid} ${from.y} ${mid} ${to.y} ${to.x} ${to.y}`;
      from = to;
    }
    return d;
  };

  return (
    <svg className="strip" aria-hidden="true">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="strip-lines" aria-hidden="true">
        <path d={line(goal)} className="strip-ahead" />
        {set > 0 && <path d={line(set)} className="strip-skied" />}
      </svg>
      {Array.from({ length: goal }, (_, i) => {
        const { x, y } = at(i);
        const state = i >= set ? 'is-ahead' : i % 2 ? 'is-orange' : 'is-blue';
        const isNew = planted && i === set - 1;
        return (
          <svg key={i} x={`${x}%`} y={`${round(y + FOOT)}%`} width="1" height="1" className="strip-spot" aria-hidden="true">
            <g className={`strip-gate ${state} ${isNew ? 'is-new' : ''}`}>
              <path d="M0 2V-34" />
              <path d="M0 -33H17V-20H0Z" className="strip-flag" />
            </g>
          </svg>
        );
      })}
    </svg>
  );
}
