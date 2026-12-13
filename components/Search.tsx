"use client";
import { useEffect, useState } from "react";
import { api, set, useStore } from "@/lib/client/store";
import { Badge } from "./ui";
import { flyTo } from "./MapView";
import type { LL } from "@/lib/geo";

export interface Place { label: string; lon: number; lat: number; stop?: number; lines?: number[]; citycode?: string; type?: string }

export function usePlaces(term: string) {
  const [out, setOut] = useState<Place[]>([]);
  useEffect(() => {
    if (term.trim().length < 2) return setOut([]);
    let off = false;
    const t = setTimeout(async () => {
      const [stops, addresses] = await Promise.all([
        api<any[]>(`/api/stops?q=${encodeURIComponent(term)}`).catch(() => []),
        api<any[]>(`/api/geocode?q=${encodeURIComponent(term)}`).catch(() => []),
      ]);
      if (!off) setOut([...stops.slice(0, 6).map((s) => ({ label: s.name, lon: s.lon, lat: s.lat, stop: s.i, lines: s.lines })), ...addresses]);
    }, 250);
    return () => { off = true; clearTimeout(t); };
  }, [term]);
  return out;
}

export function PlaceList({ places, onPick }: { places: Place[]; onPick: (p: Place) => void }) {
  return <ul>{places.map((p, i) => (
    <li key={i}><button type="button" className="row" onClick={() => onPick(p)}>
      <span className="flex-1">{p.label}<span className="mute block text-xs">{p.stop !== undefined ? "Arrêt / gare" : p.type === "municipality" ? "Commune" : "Adresse"}</span></span>
      <span className="flex max-w-40 flex-wrap justify-end gap-1">{p.lines?.slice(0, 6).map((l) => <Badge key={l} line={l} />)}</span>
    </button></li>
  ))}</ul>;
}

export async function filterCommune(p: Place) {
  const geo = await api<any>(`/api/commune?code=${p.citycode}`).catch(() => null);
  const g = geo?.geometry;
  if (!g) return;
  const ring: LL[][] = g.type === "Polygon" ? [g.coordinates[0]] : g.coordinates.map((c: LL[][]) => c[0]);
  set({ zone: { label: p.label, ring } });
}

/** Barre de recherche globale : arrêts, communes, adresses et lignes */
export default function SearchBar() {
  const [term, setTerm] = useState("");
  const places = usePlaces(term);
  const lines = useStore((s) => s.meta?.lines);
  const q = term.trim().toLowerCase();
  const matches = q ? (lines ?? []).map((l, i) => ({ l, i })).filter(({ l }) => l.name.toLowerCase() === q || `${l.mode} ${l.name}`.toLowerCase() === q).slice(0, 4) : [];
  const done = () => setTerm("");
  return (
    <div className="relative min-w-0 flex-1 max-w-xl">
      <input className="field" type="search" value={term} onChange={(e) => setTerm(e.target.value)} onKeyDown={(e) => e.key === "Escape" && done()} placeholder="Gare, station, commune, ligne…" aria-label="Rechercher" />
      {(places.length > 0 || matches.length > 0) && term && (
        <div className="glass absolute inset-x-0 top-11 z-50 max-h-[60dvh] overflow-y-auto rounded-xl p-2 text-sm max-md:fixed max-md:inset-x-2 max-md:top-14">
          {matches.map(({ l, i }) => <button key={l.id} className="row" onClick={() => { set({ lineFilter: [i] }); done(); }}><Badge line={i} /> Afficher uniquement la ligne {l.name}</button>)}
          <PlaceList places={places} onPick={(p) => {
            done();
            flyTo([p.lon, p.lat], p.type === "municipality" ? 13.5 : 16);
            if (p.stop !== undefined) set({ stop: p.stop, selected: null });
            else if (p.type === "municipality") filterCommune(p);
          }} />
        </div>
      )}
    </div>
  );
}
