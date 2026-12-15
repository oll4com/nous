// The Load tab's graph (web NousLoad.tsx LoadWave) as an SVG path, apart from the screen so load-logic.check.ts runs it in Node. No imports.

/** A graph's floor and top: 0-100 for a share; the Score's hold zero and every point (dock NousScore bounds). */
export type Bounds = readonly [number, number];
/** y for a value between the bounds (a share 0-100 by default) in a box `height` tall with `pad` above and below. */
export const yOf = (value: number, height: number, pad: number, [low, high]: Bounds = [0, 100]) =>
  height - pad - ((Math.min(high, Math.max(low, value)) - low) / (high - low || 1)) * (height - 2 * pad);

/** A smooth curve through the series (Catmull-Rom as cubic Béziers), and the same curve closed to the floor for the fill. */
export function wavePaths(values: number[], width: number, height: number, pad = 6, bounds?: Bounds): { line: string; area: string; head: [number, number] } {
  const series = values.length > 1 ? values : [values[0] ?? 0, values[0] ?? 0];
  const step = width / (series.length - 1);
  const points = series.map((value, index): [number, number] => [index * step, yOf(value, height, pad, bounds)]);
  const f = (n: number) => Math.round(n * 10) / 10;
  let line = `M${f(points[0]![0])} ${f(points[0]![1])}`;
  for (let index = 0; index < points.length - 1; index += 1) {
    const [p0, p1, p2, p3] = [points[index - 1] ?? points[index]!, points[index]!, points[index + 1]!, points[index + 2] ?? points[index + 1]!];
    line += ` C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return { line, area: `${line} L${f(width)} ${f(height)} L0 ${f(height)} Z`, head: points.at(-1)! };
}

/** An average's move against the period before: up or down past 0.4 points, else flat; null without both values. */
export function trendOf(value: number | null, previous: number | null): { trend: 'up' | 'down' | 'flat'; change: number } | null {
  if (value === null || previous === null) return null;
  const change = Math.round((value - previous) * 10) / 10;
  return { trend: change > 0.4 ? 'up' : change < -0.4 ? 'down' : 'flat', change };
}

/** A range such as "10m", "24h" or "30d" fits the History period (days); one that is not a length fits (web use-history-period.ts rangeFits). */
export function rangeFits(range: string, days: number): boolean {
  const match = /^(\d+)([mhd])$/.exec(range);
  return !match || Number(match[1]) / { m: 1440, h: 24, d: 1 }[match[2] as 'm' | 'h' | 'd'] <= days;
}

/** The Score's floor and top: zero and every point, with a little room around them (dock NousScore). */
export function scoreBounds(values: number[]): Bounds {
  const low = Math.min(0, ...values), high = Math.max(0, ...values);
  const pad = Math.max(5, (high - low) * 0.1);
  return [low - pad, high + pad];
}

/** The Score's one list (dock 96fe0c6f5c scoreRows): costs first, biggest share of the negative first, then what gives points, biggest first. */
export function scoreRows<T extends { points: number }>(tiles: T[]): Array<T & { share: number | null }> {
  const lost = tiles.reduce((sum, tile) => sum + Math.min(0, tile.points), 0);
  const rank = (tile: T) => (tile.points < 0 ? 0 : tile.points > 0 ? 1 : 2);
  return [...tiles].sort((a, b) => rank(a) - rank(b) || Math.abs(b.points) - Math.abs(a.points))
    .map((tile) => ({ ...tile, share: tile.points < 0 && lost < 0 ? (tile.points / lost) * 100 : null }));
}

/** "+12.5", "−3" (a real minus), "0": points as the dock writes them. */
export const signedPoints = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${(Math.abs(Math.round(value * 10) / 10)).toLocaleString('en-US')}`;

/** The API's English Load and Pressure details (api nous/utilization.ts) through t(), so Greek shows Greek; any other text stays as sent. */
export function loadPartDetail(t: (text: string, vars?: Record<string, string>) => string, detail: string): string {
  const load = /^(\S+) on (\d+) cores \(5 min\)$/.exec(detail);
  if (load) return t('{load} on {cores} cores (5 min)', { load: load[1]!, cores: load[2]! });
  const psi = /^this VM: stalls cpu (\S+)%, memory (\S+)%, io (\S+)% · swap (\S+)%$/.exec(detail);
  if (psi) return t('this VM: stalls cpu {cpu}%, memory {memory}%, io {io}% · swap {swap}%', { cpu: psi[1]!, memory: psi[2]!, io: psi[3]!, swap: psi[4]! });
  return detail;
}
