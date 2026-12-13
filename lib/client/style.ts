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
      const at = style.layers.findIndex((l) => l.type === "symbol");
      style.layers.splice(at < 0 ? style.layers.length : at, 0, buildings("#e7e1d8", 0.93, "#d5dbe6", "#b9c9e0"));
      style.light = { anchor: "viewport", color: "#ffffff", intensity: 0.35, position: [1.3, 210, 35] };
    }
    return { ok: true, style };
  } catch {
    if (mode === "satellite") return { ok: false, style: { version: 8, sources: { ign: { type: "raster", tiles: [IGN], tileSize: 256, maxzoom: 19, attribution: "Orthophotos © IGN" } }, layers: [...blank(dark).layers, { id: "ign", type: "raster", source: "ign" }] } };
    return { ok: false, style: blank(dark) };
  }
}
