export type LinearScale = ((value: number) => number) & {
  invert: (output: number) => number;
  domain: () => [number, number];
  range: () => [number, number];
};

export function createLinearScale(
  domain: readonly [number, number],
  range: readonly [number, number]
): LinearScale {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const dSpan = d1 - d0;
  const rSpan = r1 - r0;

  const scale = ((value: number): number => {
    if (dSpan === 0) return r0 + rSpan / 2;
    return r0 + ((value - d0) / dSpan) * rSpan;
  }) as LinearScale;

  scale.invert = (output: number): number => {
    if (rSpan === 0) return d0 + dSpan / 2;
    return d0 + ((output - r0) / rSpan) * dSpan;
  };
  scale.domain = () => [d0, d1];
  scale.range = () => [r0, r1];
  return scale;
}

export function buildPolylinePath(points: ReadonlyArray<readonly [number, number]>): string {
  if (points.length === 0) return '';
  let d = `M${points[0][0]},${points[0][1]}`;
  for (let i = 1; i < points.length; i += 1) {
    d += `L${points[i][0]},${points[i][1]}`;
  }
  return d;
}
