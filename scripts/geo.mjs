export function meters(a, b) {
  const k = Math.cos(((a[1] + b[1]) / 2) * Math.PI / 180);
  return Math.hypot((b[0] - a[0]) * 111320 * k, (b[1] - a[1]) * 110540);
}
/** Douglas-Peucker, tolérance en mètres */
export function simplify(pts, tol = 2.5) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    const ax = pts[i][0] * 73000, ay = pts[i][1] * 110540;
    const bx = pts[j][0] * 73000, by = pts[j][1] * 110540;
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    let max = tol, at = -1;
    for (let k = i + 1; k < j; k++) {
      const px = pts[k][0] * 73000, py = pts[k][1] * 110540;
      const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
      const d = Math.hypot(px - ax - t * dx, py - ay - t * dy);
      if (d > max) { max = d; at = k; }
    }
    if (at > 0) { keep[at] = 1; stack.push([i, at], [at, j]); }
  }
  return pts.filter((_, i) => keep[i]);
}
/** Distance cumulée de chaque arrêt le long du tracé (avance monotone). null si le tracé ne colle pas. */
export function projectStops(shape, stops) {
  const cum = [0];
  for (let i = 1; i < shape.length; i++) cum.push(cum[i - 1] + meters(shape[i - 1], shape[i]));
  const out = []; let seg = 0, last = 0;
  for (const s of stops) {
    const k = Math.cos(s[1] * Math.PI / 180) * 111320;
    let best = Infinity, bestD = last, bestSeg = seg;
    for (let i = seg; i < shape.length - 1; i++) {
      const ax = (shape[i][0] - s[0]) * k, ay = (shape[i][1] - s[1]) * 110540;
      const dx = (shape[i + 1][0] - shape[i][0]) * k, dy = (shape[i + 1][1] - shape[i][1]) * 110540;
      const l2 = dx * dx + dy * dy;
      const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
      const d = Math.hypot(ax + t * dx, ay + t * dy);
      if (d < best) { best = d; bestD = cum[i] + t * (cum[i + 1] - cum[i]); bestSeg = i; }
      if (best < 60 && d > best + 300) break;
    }
    if (best > 400) return null;
    last = Math.max(last, bestD); seg = bestSeg; out.push(Math.round(last));
  }
  return out;
}
