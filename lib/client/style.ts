import type { StyleSpecification, LayerSpecification } from "maplibre-gl";
import type { MapMode } from "./store";

const OFM = "https://tiles.openfreemap.org";
const IGN = "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/jpeg";

const buildings = (color: string, opacity: number, mid = "#4f6aa8", top = "#7dd3fc"): LayerSpecification => ({
  id: "idf-buildings", type: "fill-extrusion", source: "openmaptiles", "source-layer": "building", minzoom: 13,
  paint: {
    "fill-extrusion-color": ["interpolate", ["linear"], ["coalesce", ["get", "render_height"], 8], 0, color, 80, mid, 250, top],
    "fill-extrusion-height": ["interpolate", ["linear"], ["zoom"], 13, 0, 14.2, ["coalesce", ["get", "render_height"], 8]],
    "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
    "fill-extrusion-opacity": opacity,
  },
});

/** Façade dessinée (illustrative) : fenêtres et corniches, répétées sur les murs */
export function facade(wall: string) {
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = wall; g.fillRect(0, 0, 64, 64);
  for (const x of [6, 38]) for (const y of [8, 40]) {
    g.fillStyle = "#ffffff"; g.fillRect(x - 2, y - 2, 24, 20);
    g.fillStyle = "#6d8199"; g.fillRect(x, y, 20, 16);
    g.fillStyle = "#9db4cc"; g.fillRect(x, y, 8, 16);
    g.fillStyle = "rgba(0,0,0,.18)"; g.fillRect(x - 3, y + 18, 26, 3);
  }
  return g.getImageData(0, 0, 64, 64);
}
const height: any = ["coalesce", ["get", "render_height"], 8];
const tone = (a: string, b: string, c: string): any => ["step", height, a, 14, b, 30, c];
/** Façades, toits, voies ferrées et marquage au sol, à partir des données OpenStreetMap de la carte */
function details(style: StyleSpecification) {
  const at = style.layers.findIndex((l) => l.type === "symbol");
  const base = ["coalesce", ["get", "render_min_height"], 0] as any;
  const rail: any = ["match", ["get", "class"], ["rail", "transit"], true, false];
  const open: any = ["!=", ["get", "brunnel"], "tunnel"];
  const ground: LayerSpecification[] = [
    { id: "idf-sleepers", type: "line", source: "openmaptiles", "source-layer": "transportation", minzoom: 14.5, filter: ["all", rail, open], paint: { "line-color": "#8b7d6b", "line-width": ["interpolate", ["exponential", 2], ["zoom"], 15, 3, 18, 18], "line-dasharray": [0.18, 0.3] } },
    { id: "idf-rails", type: "line", source: "openmaptiles", "source-layer": "transportation", minzoom: 14.5, filter: ["all", rail, open], paint: { "line-color": "#5b626b", "line-width": ["interpolate", ["exponential", 2], ["zoom"], 15, 0.6, 18, 2.2], "line-gap-width": ["interpolate", ["exponential", 2], ["zoom"], 15, 1.2, 18, 8] } },
    { id: "idf-marking", type: "line", source: "openmaptiles", "source-layer": "transportation", minzoom: 15.5, filter: ["all", ["match", ["get", "class"], ["primary", "secondary", "tertiary", "trunk"], true, false], open], paint: { "line-color": "#ffffff", "line-width": ["interpolate", ["linear"], ["zoom"], 15.5, 0.6, 18, 2], "line-dasharray": [5, 5] } },
    { id: "idf-shadow", type: "fill", source: "openmaptiles", "source-layer": "building", minzoom: 15, paint: { "fill-color": "#3b4252", "fill-opacity": 0.22, "fill-translate": [5, 6], "fill-translate-anchor": "map" } },
  ];
  const walls: LayerSpecification[] = [
    { ...buildings("#e7e1d8", 1, "#d5dbe6", "#b9c9e0"), id: "idf-buildings", maxzoom: 15.6 } as LayerSpecification,
    { id: "idf-facades", type: "fill-extrusion", source: "openmaptiles", "source-layer": "building", minzoom: 15.6, paint: { "fill-extrusion-pattern": tone("facade|#e8dcc6", "facade|#d9d3cc", "facade|#c3ccd8"), "fill-extrusion-height": height, "fill-extrusion-base": base, "fill-extrusion-opacity": 1 } },
    { id: "idf-roofs", type: "fill-extrusion", source: "openmaptiles", "source-layer": "building", minzoom: 15.6, paint: { "fill-extrusion-color": tone("#b9785f", "#8f9aa8", "#aeb8c6"), "fill-extrusion-base": height, "fill-extrusion-height": ["+", height, 0.8], "fill-extrusion-opacity": 1 } },
  ];
  style.layers.splice(at < 0 ? style.layers.length : at, 0, ...ground, ...walls);
  style.sky = { "sky-color": "#8fc3f0", "horizon-color": "#eef6fd", "fog-color": "#eef2f7", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.8 };
}

/** Fond neutre si le fournisseur de tuiles est injoignable : les transports restent visibles. */
const blank = (dark: boolean): StyleSpecification => ({ version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": dark ? "#070d1c" : "#e8edf5" } }] });

export async function loadStyle(mode: MapMode, theme: "dark" | "light"): Promise<{ style: StyleSpecification; ok: boolean }> {
  const dark = theme === "dark";
  const name = mode === "night" ? "dark" : mode === "transport" ? (dark ? "dark" : "positron") : mode === "satellite" ? "liberty" : dark && mode === "3d" ? "dark" : "liberty";
  try {
    const res = await fetch(`${OFM}/styles/${name}`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error();
    const style = (await res.json()) as StyleSpecification;
    if (mode === "satellite") {
      return { ok: true, style: { ...style,
        sources: { openmaptiles: style.sources.openmaptiles, ign: { type: "raster", tiles: [IGN], tileSize: 256, maxzoom: 19, attribution: "Orthophotos © IGN" } },
        layers: [{ id: "ign", type: "raster", source: "ign" }, buildings("#cbd5e1", 0.55), ...style.layers.filter((l) => l.type === "symbol")] } };
    }
    if (mode === "classic") style.layers = style.layers.filter((l) => l.type !== "fill-extrusion");
    else if (mode !== "transport" && name === "dark") {
      const at = style.layers.findIndex((l) => l.type === "symbol");
      style.layers.splice(at < 0 ? style.layers.length : at, 0, buildings("#1b2a4a", mode === "night" ? 0.85 : 0.95));
    }
    else if (mode !== "transport" && name === "liberty") {
      style.layers = style.layers.filter((l) => l.type !== "fill-extrusion");
      if (document.documentElement.dataset.q === "eco") style.layers.splice(Math.max(0, style.layers.findIndex((l) => l.type === "symbol")), 0, buildings("#e7e1d8", 1, "#d5dbe6", "#b9c9e0"));
      else details(style);
      style.light = { anchor: "viewport", color: "#ffffff", intensity: 0.35, position: [1.3, 210, 35] };
    }
    return { ok: true, style };
  } catch {
    if (mode === "satellite") return { ok: false, style: { version: 8, sources: { ign: { type: "raster", tiles: [IGN], tileSize: 256, maxzoom: 19, attribution: "Orthophotos © IGN" } }, layers: [...blank(dark).layers, { id: "ign", type: "raster", source: "ign" }] } };
    return { ok: false, style: blank(dark) };
  }
}
