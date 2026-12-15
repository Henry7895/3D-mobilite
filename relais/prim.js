// Relais Cloudflare Workers : garde la clé PRIM secrète et la fournit au site pour les retards en direct.
// 1. dash.cloudflare.com → Workers → créer un Worker, coller ce fichier, déployer.
// 2. Réglages du Worker → Variables : secret PRIM_API_KEY, variable SITE = https://VOTRE-NOM.github.io
// 3. GitHub → Settings → Secrets and variables → Actions → Variables : PRIM_PROXY = adresse du Worker.
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const headers = { "access-control-allow-origin": env.SITE, "content-type": "application/json" };
    const ref = url.searchParams.get("MonitoringRef") ?? "";
    if (request.headers.get("origin") !== env.SITE) return new Response("{}", { status: 403, headers });
    const line = url.searchParams.get("LineRef") ?? "";
    let query;
    if (url.pathname === "/stop-monitoring" && /^STIF:Stop(Point:Q|Area:SP):\d+:$/.test(ref)) query = "/stop-monitoring?MonitoringRef=" + encodeURIComponent(ref);
    else if (url.pathname === "/estimated-timetable" && /^STIF:Line::C\d+:$/.test(line)) query = "/estimated-timetable?LineRef=" + encodeURIComponent(line);
    else return new Response("{}", { status: 404, headers });
    const target = "https://prim.iledefrance-mobilites.fr/marketplace" + query;
    const cache = caches.default;
    let res = await cache.match(target);
    if (!res) {
      const up = await fetch(target, { headers: { apikey: env.PRIM_API_KEY, accept: "application/json" } });
      if (!up.ok) return new Response("{}", { status: up.status, headers });
      res = new Response(up.body, { headers: { "content-type": "application/json", "cache-control": url.pathname === "/stop-monitoring" ? "max-age=30" : "max-age=120" } });
      ctx.waitUntil(cache.put(target, res.clone()));
    }
    return new Response(res.body, { headers });
  },
};
