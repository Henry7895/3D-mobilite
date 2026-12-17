"use client";
import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { BASE, api, get, set, subscribe, type LiveVehicle, type State } from "@/lib/client/store";
import { makeFilter, inZone, troubledLines } from "@/lib/client/filters";
import { loadStyle } from "@/lib/client/style";
import { isEco } from "@/lib/client/store";
import { facade } from "@/lib/client/style";
import { vehicleLayer, scaleFor, SPEC, type Placed } from "@/lib/client/models";
import { along, cumulate, type LL } from "@/lib/geo";

// sur téléphone on démarre au niveau des rues, comme dans une application de suivi
const homeView = () => ({ center: get().city!.center, zoom: innerWidth < 768 ? 14.6 : get().city!.zoom, pitch: innerWidth < 768 ? 60 : 50, bearing: -12 });
let mapRef: maplibregl.Map | null = null;
export const flyTo = (center: LL, zoom = 15.5) => mapRef?.flyTo({ center, zoom, pitch: get().mapMode === "classic" ? 0 : 60, duration: 1800, essential: true });
export const home = () => { set({ follow: false }); mapRef?.flyTo({ ...homeView(), pitch: get().mapMode === "classic" ? 0 : 50, duration: 1500 }); };
export const camera = (a: "left" | "right" | "top" | "tilt" | "in" | "out" | "north") => {
  const m = mapRef; if (!m) return;
  if (a === "in" || a === "out") return void m.easeTo({ zoom: m.getZoom() + (a === "in" ? 1 : -1) });
  if (a === "north") return void m.easeTo({ bearing: 0 });
  if (a === "left" || a === "right") m.easeTo({ bearing: m.getBearing() + (a === "left" ? -45 : 45) });
  else m.easeTo({ pitch: a === "top" ? 0 : 70 });
};
export const mapCenter = (): LL | null => { const c = mapRef?.getCenter(); return c ? [c.lng, c.lat] : null; };
export const fit = (pts: LL[]) => {
  if (!mapRef || !pts.length) return;
  const b = pts.reduce((x, p) => x.extend(p), new maplibregl.LngLatBounds(pts[0], pts[0]));
  mapRef.fitBounds(b, { padding: innerWidth > 900 ? { left: 460, top: 100, right: 80, bottom: 80 } : 40, maxZoom: 15, duration: 1400 });
};

const fc = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });
const line = (coords: LL[], props: object = {}): GeoJSON.Feature => ({ type: "Feature", properties: props, geometry: { type: "LineString", coordinates: coords } });
const point = (p: LL, props: object = {}): GeoJSON.Feature => ({ type: "Feature", properties: props, geometry: { type: "Point", coordinates: p } });

export default function MapView() {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    maplibregl.setWorkerUrl(`${BASE}/maplibre/maplibre-gl-worker.mjs`);
    const eco = isEco();
    const map = new maplibregl.Map({ pixelRatio: eco ? Math.min(devicePixelRatio, 1.5) : Math.min(devicePixelRatio, innerWidth < 768 ? 1.75 : 2), fadeDuration: eco ? 0 : 100, maxTileCacheSize: eco ? 40 : undefined, container: el.current!, style: { version: 8, sources: {}, layers: [] }, ...homeView(), maxPitch: 75, attributionControl: false, canvasContextAttributes: { antialias: true } });
    mapRef = map;
    map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: `Transports : ${get().city!.credit} · Fonds : OpenFreeMap / OpenStreetMap` }), "bottom-right");
    if (innerWidth < 768) map.once("idle", () => el.current?.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"));
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "bottom-right");
    const three = vehicleLayer(get().city!.center);
    const patterns = new Map<number, { shape: LL[]; cum: number[] } | null>();
    const shown = new Map<string, { d: number; pattern: number; t: number }>();
    let network: { lines: GeoJSON.FeatureCollection; stations: GeoJSON.FeatureCollection } | null = null;
    let intro = false, ready = false, dead = false, styleKey = "", userMarker: maplibregl.Marker | null = null;
    let seq = 0, lastDots = 0, lastFrame = 0; const coarse = new Map<string, LL>(); let placedIds: LiveVehicle[] = [];

    // ---- données -------------------------------------------------------
    async function refresh() {
      const mine = ++seq;
      const b = map.getBounds(), padX = (b.getEast() - b.getWest()) * 0.3, padY = (b.getNorth() - b.getSouth()) * 0.3;
      const q = new URLSearchParams({ modes: get().modes.join(","), bbox: [b.getWest() - padX, b.getSouth() - padY, b.getEast() + padX, b.getNorth() + padY].map((x) => x.toFixed(4)).join(",") });
      try {
        const r = await api<any>(`/api/vehicles?${q}`);
        const need = [...new Set<number>(r.vehicles.map((v: LiveVehicle) => v.pattern))].filter((p) => !patterns.has(p));
        for (let i = 0; i < need.length; i += 250) {
          const chunk = need.slice(i, i + 250);
          const shapes = await api<Record<string, LL[]>>(`/api/patterns?ids=${chunk.join(",")}`);
          for (const p of chunk) patterns.set(p, shapes[p] ? { shape: shapes[p], cum: cumulate(shapes[p]) } : null);
        }
        if (mine !== seq || dead) return;
        set({ vehicles: r.vehicles, truncated: r.truncated, stats: r.stats, realtime: r.realtime, lastUpdate: r.generatedAt, skew: r.generatedAt - Date.now(), fetchError: null });
      } catch (e) {
        if (!dead) set({ fetchError: (e as Error).message });
      }
    }

    function position(v: LiveVehicle, now: number) {
      const pat = patterns.get(v.pattern); if (!pat) return null;
      const t = (now - v.at) / 1000, k = v.k;
      let i = 0; while (i + 3 < k.length && k[i + 2] <= t) i += 2;
      let d = k[i + 1];
      let stopped = false;
      if (i + 3 < k.length) {
        const x = Math.max(0, Math.min(1, (t - k[i]) / (k[i + 2] - k[i] || 1)));
        stopped = k[i + 3] === k[i + 1];
        // profil d'une rame : accélération, vitesse de croisière, freinage
        const r = 0.22, v = 1 / (1 - r);
        const eased = x < r ? (v * x * x) / (2 * r) : x > 1 - r ? 1 - (v * (1 - x) ** 2) / (2 * r) : v * (x - r / 2);
        d += eased * (k[i + 3] - k[i + 1]);
      }
      // rattrapage progressif quand l'estimation change, au lieu d'un saut
      const prev = shown.get(v.id);
      // (dépend du temps écoulé et non du nombre d'images, sinon les véhicules traînent ou se figent)
      const clock = performance.now();
      if (prev && prev.pattern === v.pattern && clock - prev.t < 1000 && Math.abs(d - prev.d) < 300) d = prev.d + (d - prev.d) * (1 - Math.exp(-(clock - prev.t) / 250));
      shown.set(v.id, { d, pattern: v.pattern, t: clock });
      return { ...along(pat.shape, pat.cum, d), stopped, d, pat };
    }

    function frame() {
      if (dead) return;
      requestAnimationFrame(frame);
      if (!ready || document.hidden) return;
      // 30 images par seconde suffisent et divisent par deux le travail du téléphone
      if (performance.now() - lastFrame < (eco ? 50 : 32)) return;
      lastFrame = performance.now();
      const s = get(), lines = s.meta?.lines; if (!lines) return;
      const zoom = map.getZoom(), t = performance.now();
      // cadence adaptée au nombre de véhicules : fluide quand c'est possible
      const dots = t - lastDots > Math.min(1000, Math.max(zoom < 11 ? 500 : eco ? 250 : 80, s.vehicles.length / (eco ? 3 : 8)));
      const close = zoom >= (eco ? 14 : 12.8), wide = zoom < 11.5;
      if (!dots && !close && !s.follow) return;
      const now = Date.now() + s.skew, ok = makeFilter(), bounds = map.getBounds();
      const placed: Placed[] = [], features: GeoJSON.Feature[] = [];
      placedIds = [];
      const troubled = new Set(get().alerts.filter((a) => a.severity !== "info").flatMap((a) => a.lineIds));
      for (const v of s.vehicles) {
        if (!ok(v)) continue;
        if (wide && lines[v.line].mode === "bus" && v.id !== s.selected) continue;
        const selected = v.id === s.selected;
        // hors écran : pas de calcul, sauf de temps en temps pour le garder à jour
        const last = coarse.get(v.id);
        if (!dots && !selected && last && !bounds.contains(last)) continue;
        const at = position(v, now);
        if (!at) continue;
        coarse.set(v.id, at.p);
        if (!inZone(at.p)) continue;
        placedIds.push(v);
        const l = lines[v.line];
        if (dots) features.push(point(at.p, { id: v.id, color: l.color, text: l.text, name: l.name, img: `pill|${l.color}|${l.text}|${troubled.has(l.id) ? "⚠ " : ""}${at.stopped ? "❚❚ " : ""}${l.name}`, sel: selected ? 1 : 0 }));
        if (close && bounds.contains(at.p)) {
          // chaque voiture est posée sur le tracé, orientée selon sa propre portion de voie
          const spec = SPEC[l.mode], scale = scaleFor(zoom) * (selected ? 1.15 : 1), step = (spec.l + 0.5) * scale, half = step / 2;
          const cars = eco ? Math.min(spec.cars, 2) : spec.cars;
          const first = Math.min(at.pat.cum[at.pat.cum.length - 1], Math.max(at.d, step * (cars - 1)));
          for (let c = 0; c < cars; c++) {
            const d = first - c * step, a = along(at.pat.shape, at.pat.cum, d - half).p, b = along(at.pat.shape, at.pat.cum, d + half).p;
            const k = Math.cos((a[1] * Math.PI) / 180);
            const bearing = a[0] === b[0] && a[1] === b[1] ? at.bearing : (Math.atan2((b[0] - a[0]) * k, b[1] - a[1]) * 180) / Math.PI;
            // circulation à droite : les deux sens ne se chevauchent plus
            const side = spec.w * scale * 0.55, rad = (bearing * Math.PI) / 180;
            placed.push({ mode: l.mode, lng: (a[0] + b[0]) / 2 + (Math.cos(rad) * side) / (111_320 * k), lat: (a[1] + b[1]) / 2 - (Math.sin(rad) * side) / 111_320, bearing,
              color: l.color, selected, head: c === 0 || c === cars - 1, flip: cars > 1 && c === cars - 1 });
          }
        }
        if (selected && s.follow && !map.isMoving()) map.jumpTo({ center: at.p, zoom: Math.max(map.getZoom(), 15) });
      }
      if (dots) { lastDots = t; (map.getSource("veh") as GeoJSONSource)?.setData(fc(features)); }
      if (close && placed.length > (eco ? 160 : 600)) { // garde les plus proches du centre de l'écran
        const c = map.getCenter();
        placed.sort((p, q) => (p.lng - c.lng) ** 2 + (p.lat - c.lat) ** 2 - ((q.lng - c.lng) ** 2 + (q.lat - c.lat) ** 2));
        placed.length = eco ? 160 : 600;
      }
      three.update(close ? placed : [], zoom, get().theme === "dark" && get().mapMode !== "satellite");
      if (close && !eco) map.triggerRepaint(); else if (close) map.triggerRepaint();
    }

    // ---- couches -------------------------------------------------------
    function addLayers() {
      const s = get(), glyphs = !!map.getStyle().glyphs, strong = s.mapMode === "transport" || s.mapMode === "night";
      const empty = fc([]);
      for (const id of ["net", "stations", "busstops", "hl", "hlstops", "zone"]) map.addSource(id, { type: "geojson", data: empty });
      map.addSource("veh", { type: "geojson", data: empty,  });
      const w = (a: number, b: number): any => ["interpolate", ["linear"], ["zoom"], 9, a, 16, b];
      map.addLayer({ id: "zone", type: "line", source: "zone", paint: { "line-color": "#38bdf8", "line-width": 2, "line-dasharray": [2, 2] } });
      map.addLayer({ id: "net-glow", type: "line", source: "net", paint: { "line-color": ["get", "color"], "line-width": w(6, 18), "line-blur": w(5, 12), "line-opacity": strong ? 0.45 : 0.15 } });
      map.addLayer({ id: "net-line", type: "line", source: "net", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": s.mapMode === "transport" ? w(2.5, 9) : w(1.6, 5), "line-opacity": 0.9 } });
      map.addLayer({ id: "net-alert", type: "line", source: "net", filter: ["in", ["get", "lineId"], ["literal", []]], paint: { "line-color": "#fb923c", "line-width": w(2, 4), "line-dasharray": [1.5, 1.5] } });
      map.addLayer({ id: "hl-line", type: "line", source: "hl", layout: { "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": w(4, 10), "line-opacity": 0.55 } });
      map.addLayer({ id: "hl-dash", type: "line", source: "hl", paint: { "line-color": "#ffffff", "line-width": w(1.5, 3), "line-dasharray": [0, 4, 3] } });
      map.addLayer({ id: "hlstops", type: "circle", source: "hlstops", paint: { "circle-radius": w(2, 6), "circle-color": "#fff", "circle-stroke-color": "#0f172a", "circle-stroke-width": 1.5 } });
      map.addLayer({ id: "busstops", type: "circle", source: "busstops", minzoom: 14.5, paint: { "circle-radius": 4, "circle-color": "#0f172a", "circle-stroke-color": "#94a3b8", "circle-stroke-width": 1.5 } });
      map.addLayer({ id: "stations", type: "circle", source: "stations", minzoom: 10.5, paint: { "circle-radius": w(2.5, 9), "circle-color": "#f8fafc", "circle-stroke-color": "#0f172a", "circle-stroke-width": 2 } });
      if (glyphs) map.addLayer({ id: "station-names", type: "symbol", source: "stations", minzoom: 13, layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-size": 12, "text-offset": [0, 1.2], "text-anchor": "top" }, paint: { "text-color": s.theme === "dark" ? "#e2e8f0" : "#0f172a", "text-halo-color": s.theme === "dark" ? "#0b1224" : "#fff", "text-halo-width": 1.5 } });
      map.addLayer({ id: "veh-cluster", type: "circle", source: "veh", filter: ["has", "point_count"], paint: { "circle-color": "#1d4ed8", "circle-radius": ["step", ["get", "point_count"], 13, 20, 17, 100, 23], "circle-stroke-color": "#7dd3fc", "circle-stroke-width": 1.5, "circle-opacity": 0.85 } });
      if (glyphs) map.addLayer({ id: "veh-count", type: "symbol", source: "veh", filter: ["has", "point_count"], layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": ["Noto Sans Bold"], "text-size": 12, "text-allow-overlap": true }, paint: { "text-color": "#fff" } });
      map.addLayer({ id: "veh-dot", type: "circle", source: "veh", filter: ["!", ["has", "point_count"]], paint: {
        "circle-color": ["get", "color"], "circle-radius": ["interpolate", ["linear"], ["zoom"], 9, 3.5, 12, 7, 14, 9, 17, 6],
        "circle-stroke-color": ["case", ["==", ["get", "sel"], 1], "#38bdf8", "#ffffff"], "circle-stroke-width": ["case", ["==", ["get", "sel"], 1], 3, 1],
        "circle-opacity": 1, "circle-stroke-opacity": 1 } });
      if (!map.getLayer("vehicles-3d")) map.addLayer(three.layer);
      if (eco) for (const id of ["net-glow"]) map.removeLayer(id);
      // pastille « numéro de ligne » au-dessus du véhicule : toujours visible, même devant les bâtiments
      map.addLayer({ id: "veh-name", type: "symbol", source: "veh", minzoom: 12, filter: ["!", ["has", "point_count"]], layout: { "icon-image": ["get", "img"], "icon-offset": [0, -26], "icon-allow-overlap": true, "icon-ignore-placement": true } });
    }

    function paintData(s: State) {
      if (!ready) return;
      const src = (id: string) => map.getSource(id) as GeoJSONSource;
      if (network) { src("net").setData(network.lines); src("stations").setData(network.stations); }
      src("hl").setData(fc(((s.highlight ?? s.live?.highlight)?.shapes ?? []).map((c, i) => line(c, { color: (s.highlight ?? s.live!.highlight)!.color[i] ?? "#38bdf8" }))));
      src("hlstops").setData(fc(((s.highlight ?? s.live?.highlight)?.stops ?? []).map((p) => point(p))));
      src("zone").setData(fc((s.zone?.ring ?? []).map((r) => line(r))));
      const only = s.lineFilter.length ? s.lineFilter : s.station?.lines;
      const clauses: any[] = ["all", ["in", ["get", "mode"], ["literal", s.modes]]];
      if (only) clauses.push(["in", ["get", "line"], ["literal", only]]);
      if (s.troubledOnly) clauses.push(["in", ["get", "line"], ["literal", [...troubledLines()]]]);
      if (s.operator) clauses.push(["in", ["get", "line"], ["literal", (s.meta?.lines ?? []).flatMap((l, i) => (l.operator === s.operator ? [i] : []))]]);
      for (const id of eco ? ["net-line"] : ["net-glow", "net-line"]) map.setFilter(id, clauses as any);
      map.setFilter("net-alert", ["all", clauses, ["in", ["get", "lineId"], ["literal", s.alerts.filter((a) => a.severity !== "info").flatMap((a) => a.lineIds)]]] as any);
      lastDots = 0;
    }

    async function applyStyle() {
      const s = get(), key = s.mapMode + s.theme;
      if (key === styleKey) return;
      styleKey = key; ready = false;
      const { style, ok } = await loadStyle(s.mapMode, s.theme);
      if (dead || key !== styleKey) return;
      map.once("style.load", () => {
        if (key !== styleKey) return;
        addLayers(); ready = true; paintData(get());
        const flat = get().mapMode === "classic";
        map.setMaxPitch(flat ? 0 : 75);
        if (!intro) { intro = true; // ouverture en vol : on part d'une vue haute puis on plonge vers la ville
          if (!flat) { const h = homeView(); map.jumpTo({ ...h, zoom: h.zoom - 1.8, pitch: 0, bearing: 0 }); map.once("idle", () => { map.easeTo({ ...h, duration: 2600, easing: (t) => 1 - (1 - t) ** 3 }); set({ mapReady: true }); }); }
          else map.once("idle", () => set({ mapReady: true }));
          setTimeout(() => set({ mapReady: true }), 12_000);
        } else if (!flat && map.getPitch() < 5) map.easeTo({ pitch: 55 });
      });
      map.setStyle(style, { diff: false });
      set({ basemapOk: ok });
    }

    async function busStops() {
      if (!ready || map.getZoom() < 14.5) return;
      const b = map.getBounds();
      if (b.getEast() - b.getWest() > 0.1 || b.getNorth() - b.getSouth() > 0.1) return;
      const list = await api<any[]>(`/api/stops?bbox=${[b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].join(",")}`).catch(() => []);
      if (!dead && ready) (map.getSource("busstops") as GeoJSONSource).setData(fc(list.map((x) => point([x.lon, x.lat], { i: x.i }))));
    }

    let debounce: ReturnType<typeof setTimeout>;
    map.on("moveend", (e) => { if (!(e as any).originalEvent && get().follow) return; clearTimeout(debounce); debounce = setTimeout(() => { refresh(); busStops(); window.dispatchEvent(new Event("idf-move")); }, 500); });
    map.on("dragstart", () => { window.dispatchEvent(new Event("idf-compact")); if (get().follow) set({ follow: false }); });
    map.on("click", (e) => {
      if (!ready) return;
      const box: [maplibregl.PointLike, maplibregl.PointLike] = [[e.point.x - 14, e.point.y - 14], [e.point.x + 14, e.point.y + 14]];
      const hit = map.queryRenderedFeatures(box, { layers: ["veh-cluster", "veh-dot", "stations", "busstops"] });
      const top = hit.find((f) => f.layer.id === "veh-dot") ?? hit[0];
      if (!top) return;
      if (top.layer.id === "veh-cluster") map.easeTo({ center: (top.geometry as GeoJSON.Point).coordinates as LL, zoom: map.getZoom() + 2 });
      else if (top.layer.id === "veh-dot") set({ selected: top.properties.id, stop: null });
      else set({ stop: top.properties.i, selected: null });
    });

    // les pastilles sont dessinées à la demande (ne dépend pas des polices du fond de carte)
    map.on("styleimagemissing", (e: { id: string }) => {
      const [kind, color, text, name] = e.id.split("|");
      if (kind === "facade") return void (!map.hasImage(e.id) && map.addImage(e.id, facade(color), { pixelRatio: 2 }));
      if (kind !== "pill" || map.hasImage(e.id)) return;
      const c = document.createElement("canvas"), g = c.getContext("2d")!, font = "bold 26px system-ui, sans-serif";
      g.font = font;
      c.width = Math.ceil(Math.max(52, g.measureText(name).width + 28)); c.height = 48;
      g.font = font; g.textAlign = "center"; g.textBaseline = "middle";
      g.beginPath(); g.roundRect(3, 3, c.width - 6, 42, 21); g.fillStyle = color; g.fill(); g.lineWidth = 4; g.strokeStyle = "#fff"; g.stroke();
      g.fillStyle = text; g.fillText(name, c.width / 2, 25);
      map.addImage(e.id, g.getImageData(0, 0, c.width, c.height), { pixelRatio: 2 });
    });

    let prev = get();
    const unsub = subscribe(() => {
      const s = get(), p = prev; prev = s;
      if (s.selected !== p.selected) {
        if (innerWidth < 768) map.setPadding({ top: 0, left: 0, right: 0, bottom: s.selected ? 260 : 0 });
        if (s.selected && !s.follow) set({ follow: true });
      }
      if (s.mapMode !== p.mapMode || s.theme !== p.theme) applyStyle();
      if (s.highlight !== p.highlight || s.zone !== p.zone || s.lineFilter !== p.lineFilter || s.station !== p.station || s.modes !== p.modes || s.alerts !== p.alerts || s.operator !== p.operator || s.troubledOnly !== p.troubledOnly || s.destination !== p.destination || s.meta !== p.meta || s.live !== p.live) paintData(s);
      if (s.modes !== p.modes) refresh();
      if (s.userPos !== p.userPos && s.userPos) {
        const dot = document.createElement("div"); dot.setAttribute("aria-label", "Votre position"); const inner = document.createElement("div"); inner.className = "user-dot"; dot.appendChild(inner);
        userMarker?.remove(); userMarker = new maplibregl.Marker({ element: dot }).setLngLat(s.userPos).addTo(map);
      }
      lastDots = 0;
    });

    api<typeof network>("/api/network").then((n) => { network = n; paintData(get()); }).catch(() => {});
    applyStyle();
    refresh();
    requestAnimationFrame(frame);
    const slow = (navigator as any).connection?.saveData;
    const poll = setInterval(() => !document.hidden && refresh(), slow ? 45_000 : 20_000);
    const resume = () => !document.hidden && refresh();
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    // les bus arrivent après le réseau ferré
    window.addEventListener("idf-bus", resume);
    let step = 0;
    const dash = setInterval(() => {
      if (!ready || !(get().highlight || get().live?.highlight)) return;
      step = (step + 1) % 7;
      const seqs = [[0, 4, 3], [0.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, 0.5], [3, 4, 0]];
      map.setPaintProperty("hl-dash", "line-dasharray", seqs[step]);
    }, 90);
    return () => { dead = true; unsub(); clearInterval(poll); clearInterval(dash); clearTimeout(debounce); document.removeEventListener("visibilitychange", resume); window.removeEventListener("online", resume); window.removeEventListener("idf-bus", resume); mapRef = null; map.remove(); };
  }, []);
  return <div className="absolute inset-0"><div ref={el} className="h-full w-full" role="application" aria-label="Carte 3D des transports. Une liste des véhicules est disponible dans les panneaux." /></div>;
}
