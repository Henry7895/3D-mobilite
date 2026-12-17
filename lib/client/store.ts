"use client";
import { useSyncExternalStore } from "react";
import { MODES, type Line, type Mode, type Alert, type Vehicle } from "../types";
import type { LL } from "../geo";

export type MapMode = "3d" | "night" | "satellite" | "classic" | "transport";
export type LiveVehicle = Vehicle & { nextName: string };
export interface City { id: string; name: string; country: string; center: LL; zoom: number; tz: string; credit: string }
export interface Step { at: number; title: string; place: string; stop?: number; line?: number; aimed?: number }
export interface Live {
  kind: "vehicle" | "trip"; id: string; start: number; end: number;
  badge: { name: string; color: string; text: string }; heading: string; steps: Step[];
  highlight: State["highlight"]; lines: string[]; status?: string;
}
export interface State {
  meta: { demo: boolean; source: string; generatedAt: string; primConfigured: boolean; lines: Line[] } | null;
  vehicles: LiveVehicle[]; truncated: number; skew: number; lastUpdate: number | null; fetchError: string | null;
  stats: { total: number; byMode: Record<Mode, number>; lines: number; estimatedRealtime: number; theoretical: number; gps: number } | null;
  realtime: { fetchedAt: number | null; error: string | null; journeys: number } | null;
  alerts: Alert[]; alertsError: string | null; alertsAt: number | null;
  modes: Mode[]; lineFilter: number[]; operator: string; destination: string; troubledOnly: boolean;
  zone: { label: string; ring: LL[][] } | null; station: { name: string; lines: number[] } | null;
  theme: "dark" | "light"; mapMode: MapMode; basemapOk: boolean; mapReady: boolean; auto: boolean;
  city: City | null; cities: City[]; bus: "loading" | "ok" | "failed";
  selected: string | null; follow: boolean; stop: number | null; userPos: LL | null;
  highlight: { shapes: LL[][]; color: string[]; stops: LL[] } | null;
  live: Live | null; lockCard: boolean; canInstall: boolean;
  favLines: string[]; favStops: { i: number; name: string }[];
}
let state: State = {
  meta: null, vehicles: [], truncated: 0, skew: 0, lastUpdate: null, fetchError: null, stats: null, realtime: null,
  alerts: [], alertsError: null, alertsAt: null, modes: [...MODES], lineFilter: [], operator: "", destination: "", troubledOnly: false,
  zone: null, station: null, theme: "dark", mapMode: "night", basemapOk: true, mapReady: false, auto: true,
  city: null, cities: [], bus: "loading", selected: null, follow: false, stop: null, userPos: null, highlight: null, favLines: [], favStops: [],
  live: null, lockCard: false, canInstall: false,
};
const subs = new Set<() => void>();
export const get = () => state;
export function set(patch: Partial<State>) { state = { ...state, ...patch }; subs.forEach((f) => f()); }
export const subscribe = (f: () => void) => { subs.add(f); return () => void subs.delete(f); };
export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => sel(state), () => sel(state));
}

export const BASE = process.env.NEXT_PUBLIC_BASE ?? "";
export const PRIM = process.env.NEXT_PUBLIC_PRIM ?? "";
let worker: Worker | null = null, nextId = 0;
const waiting = new Map<number, { ok: (v: any) => void; ko: (e: Error) => void }>();
/** Même interface que l'ancienne API serveur, servie par un Web Worker */
export function api<T>(url: string): Promise<T> {
  if (!worker) {
    worker = new Worker(`${BASE}/worker.js`);
    worker.onmessage = ({ data }) => {
      if (data.busReady || data.busFailed) set({ bus: data.busReady ? "ok" : "failed" });
      if (data.busReady || data.busFailed) return void window.dispatchEvent(new Event(data.busReady ? "idf-bus" : "idf-bus-failed"));
      const w = waiting.get(data.id); waiting.delete(data.id);
      if (data.error) w?.ko(new Error(data.error)); else w?.ok(data.body);
    };
  }
  const id = ++nextId;
  return new Promise<T>((ok, ko) => { waiting.set(id, { ok, ko }); worker!.postMessage({ id, url, city: get().city?.id ?? "idf", prim: PRIM, base: new URL(BASE || "/", location.href).href.replace(/\/$/, "") }); });
}

/** Qualité : « auto » choisit l'économie sur téléphone modeste (peu de mémoire/cœurs, économiseur de données). */
export function isEco() {
  let q = "auto";
  try { q = localStorage.getItem("idf-quality") ?? "auto"; } catch { /* stockage indisponible */ }
  if (q !== "auto") return q === "eco";
  const n = navigator as any;
  return Boolean(n.connection?.saveData) || (n.deviceMemory ?? 8) <= 4 || (n.hardwareConcurrency ?? 8) <= 4 || (innerWidth < 768 && devicePixelRatio >= 2.5);
}
export function setQuality(q: "auto" | "high" | "eco") {
  try { localStorage.setItem("idf-quality", q); } catch { /* stockage indisponible */ }
  location.reload();
}
const KEY = "idf-live-3d-v3"; // nouvelle clé : les réglages par défaut s'appliquent
export function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    const phone = innerWidth < 768;
    set({ auto: p.auto ?? true, favLines: p.favLines ?? [], favStops: p.favStops ?? [], theme: p.theme ?? (phone ? "light" : "dark"), mapMode: p.mapMode ?? (phone ? "3d" : "night") });
  } catch { /* stockage indisponible */ }
}
export async function loadCities() {
  const cities = await (await fetch(`${BASE}/data/cities.json`)).json() as City[];
  let id: string | null = null;
  try { id = localStorage.getItem(KEY + "-city"); } catch { /* stockage indisponible */ }
  set({ cities, city: cities.find((c) => c.id === id) ?? cities[0] });
}
export function changeCity(id: string) {
  try { localStorage.setItem(KEY + "-city", id); } catch { /* stockage indisponible */ }
  location.reload(); // repart proprement : données, carte et filtres de la nouvelle ville
}
export const zone = () => get().city?.tz ?? "Europe/Paris";
export function savePrefs(patch: Partial<State>) {
  set(patch);
  try {
    const { favLines, favStops, theme, mapMode, auto } = state;
    localStorage.setItem(KEY, JSON.stringify({ favLines, favStops, theme, mapMode, auto }));
  } catch { /* stockage indisponible */ }
}
export const toggleFavLine = (id: string) => savePrefs({ favLines: state.favLines.includes(id) ? state.favLines.filter((x) => x !== id) : [...state.favLines, id] });
export const toggleFavStop = (i: number, name: string) => savePrefs({ favStops: state.favStops.some((x) => x.i === i) ? state.favStops.filter((x) => x.i !== i) : [...state.favStops, { i, name }] });
export const resetFilters = () => set({ modes: [...MODES], lineFilter: [], operator: "", destination: "", troubledOnly: false, zone: null, station: null });
export const age = (t: number | null) => (t ? new Date(t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "—");
export const hm = (t: number) => new Date(t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: zone() });
