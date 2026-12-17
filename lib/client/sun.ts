// Lever et coucher du soleil (équation du temps + déclinaison, précision ~ 3 min) : pas de service externe.
export function sunTimes(lat: number, lon: number, date = new Date()) {
  const rad = Math.PI / 180, day0 = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const N = Math.round((day0 - Date.UTC(date.getUTCFullYear(), 0, 0)) / 86_400_000), B = (360 / 365) * (N - 81) * rad;
  const eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B); // minutes
  const dec = 23.45 * Math.sin(B) * rad, cosH = (Math.sin(-0.833 * rad) - Math.sin(lat * rad) * Math.sin(dec)) / (Math.cos(lat * rad) * Math.cos(dec));
  if (cosH > 1) return { rise: NaN, set: NaN, polar: "night" as const };
  if (cosH < -1) return { rise: NaN, set: NaN, polar: "day" as const };
  const H = (Math.acos(cosH) / rad) * 4, noon = 720 - 4 * lon - eot; // minutes UTC
  return { rise: day0 + (noon - H) * 60_000, set: day0 + (noon + H) * 60_000, polar: null };
}
/** Nuit = hors de [lever + 15 min, coucher − 15 min] pour la veille, le jour même ou le lendemain */
export function isNight(lat: number, lon: number, now = Date.now()) {
  const dayMs = 86_400_000, margin = 15 * 60_000;
  for (const off of [-1, 0, 1]) {
    const t = sunTimes(lat, lon, new Date(now + off * dayMs));
    if (t.polar) return t.polar === "night";
    let { rise, set } = t;
    if (set < rise) set += dayMs;
    if (now >= rise + margin && now < set - margin) return false;
  }
  return true;
}
