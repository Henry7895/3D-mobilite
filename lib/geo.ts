export type LL = [number, number];
export function meters(a: LL, b: LL) {
  const k = Math.cos(((a[1] + b[1]) / 2) * Math.PI / 180);
  return Math.hypot((b[0] - a[0]) * 111320 * k, (b[1] - a[1]) * 110540);
}
export function cumulate(shape: LL[]) {
  const c = [0];
  for (let i = 1; i < shape.length; i++) c.push(c[i - 1] + meters(shape[i - 1], shape[i]));
  return c;
}
/** Point et cap (degrés depuis le nord) à la distance d le long d'un tracé */
export function along(shape: LL[], cum: number[], d: number): { p: LL; bearing: number } {
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
  const a = shape[lo], b = shape[hi] ?? a;
  const span = cum[hi] - cum[lo];
  const t = span ? Math.max(0, Math.min(1, (d - cum[lo]) / span)) : 0;
  const k = Math.cos(a[1] * Math.PI / 180);
  return { p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], bearing: (Math.atan2((b[0] - a[0]) * k, b[1] - a[1]) * 180) / Math.PI };
}
export function slice(shape: LL[], cum: number[], from: number, to: number): LL[] {
  const mid = shape.filter((_, i) => cum[i] > from && cum[i] < to);
  return [along(shape, cum, from).p, ...mid, along(shape, cum, to).p];
}
export function inRing(p: LL, ring: LL[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
