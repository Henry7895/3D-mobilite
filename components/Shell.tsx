"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { api, set, get, useStore, loadPrefs, savePrefs, loadCities, changeCity, resetFilters, age, zone, type MapMode } from "@/lib/client/store";
import { makeFilter } from "@/lib/client/filters";
import { MODES, MODE_LABEL, type Mode } from "@/lib/types";
import SearchBar from "./Search";
import { VehicleDetails, StopDetails } from "./details";

const MapView = dynamic(() => import("./MapView"), { ssr: false });

export const ROUTE_MODE: Record<string, Mode> = { "/bus": "bus", "/metro": "metro", "/rer": "rer", "/tram": "tram", "/trains": "transilien" };
const NAV = [
  ["/", "⌂", "Accueil"], ["/carte", "◎", "En direct"], ["/bus", "🚌", "Bus"], ["/metro", "Ⓜ", "Métro"], ["/rer", "🚆", "RER"], ["/tram", "🚊", "Tramway"],
  ["/trains", "🚄", "Trains"], ["/stations", "⌖", "Stations"], ["/favoris", "★", "Favoris"], ["/trafic", "⚠", "Trafic"], ["/itineraire", "⇄", "Itinéraire"], ["/parametres", "⚙", "Paramètres"], ["/about", "ⓘ", "À propos"],
] as const;
const MAP_MODES: [MapMode, string][] = [["3d", "3D"], ["night", "Nuit"], ["satellite", "Satellite"], ["classic", "Plan 2D"], ["transport", "Transport"]];

function Clock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => { setNow(new Date()); const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  return <time className="tabular-nums text-sm font-semibold max-sm:hidden">{now?.toLocaleTimeString("fr-FR", { timeZone: zone() })}</time>;
}

export function locate(): Promise<[number, number] | null> {
  return new Promise((ok) => {
    if (!navigator.geolocation) { alert("La géolocalisation n’est pas disponible sur ce navigateur."); return ok(null); }
    navigator.geolocation.getCurrentPosition(
      (p) => { const at: [number, number] = [p.coords.longitude, p.coords.latitude]; set({ userPos: at }); ok(at); },
      (e) => { alert(e.code === 1 ? "Autorisation de localisation refusée." : "Position introuvable."); ok(null); },
      { enableHighAccuracy: true, timeout: 10_000 });
  });
}

function CityPicker() {
  const city = useStore((s) => s.city), cities = useStore((s) => s.cities);
  return (
    <select className="field !w-auto max-w-32 !rounded-full font-semibold md:max-w-52" value={city?.id ?? ""} onChange={(e) => changeCity(e.target.value)} aria-label="Ville">
      {[...new Set(cities.map((c) => c.country))].map((k) => <optgroup key={k} label={k}>{cities.filter((c) => c.country === k).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>)}
    </select>
  );
}

function TopBar() {
  const meta = useStore((s) => s.meta), rt = useStore((s) => s.realtime), err = useStore((s) => s.fetchError);
  const theme = useStore((s) => s.theme), pos = useStore((s) => s.userPos), last = useStore((s) => s.lastUpdate);
  const status = err ? ["#f87171", "Hors ligne"] : !meta ? ["#94a3b8", "Connexion…"] : meta.demo ? ["#e879f9", "DÉMO fictive"]
    : rt?.fetchedAt ? ["#4ade80", "Temps réel"] : ["#fbbf24", "Horaires théoriques"];
  const detail = err ?? (meta?.demo ? "Réseau inventé, aucune donnée réelle" : !meta?.primConfigured ? "Version GitHub : horaires théoriques" : rt?.error ?? `Actualisé à ${age(rt?.fetchedAt ?? last)}`);
  return (
    <header className="glass safe-top pointer-events-auto absolute inset-x-2 top-2 z-40 flex h-14 items-center gap-2 rounded-2xl px-3">
      <Link href="/" className="shrink-0 font-black tracking-tight max-md:hidden">IDF <span style={{ color: "var(--accent)" }}>LIVE 3D</span><span className="mute block text-[10px] font-normal tracking-normal max-lg:hidden">Tous vos transports. Une seule carte. En temps réel.</span></Link>
      <CityPicker />
      <SearchBar />
      <div className="ml-auto flex shrink-0 items-center gap-2">
        <span className="chip !cursor-default" title={detail} role="status"><span className="h-2 w-2 rounded-full" style={{ background: status[0] }} /><span className="max-md:sr-only">{status[1]}</span></span>
        <span className="mute text-xs max-xl:hidden">{pos ? `${pos[1].toFixed(3)}, ${pos[0].toFixed(3)}` : "Position non partagée"}</span>
        <button className="chip max-md:!hidden" aria-label="Me géolocaliser" title="Me géolocaliser" onClick={async () => { const p = await locate(); if (p) (await import("./MapView")).flyTo(p, 15); }}>◉</button>
        <Clock />
        <button className="chip max-md:!hidden" aria-label="Changer de thème" onClick={() => { const next = theme === "dark" ? "light" : "dark"; savePrefs({ theme: next, mapMode: next === "light" && get().mapMode === "night" ? "3d" : get().mapMode }); }}>{theme === "dark" ? "☀" : "☾"}</button>
      </div>
    </header>
  );
}

function Filters() {
  const modes = useStore((s) => s.modes), zone = useStore((s) => s.zone), station = useStore((s) => s.station), lineFilter = useStore((s) => s.lineFilter);
  const operator = useStore((s) => s.operator), destination = useStore((s) => s.destination), troubled = useStore((s) => s.troubledOnly), lines = useStore((s) => s.meta?.lines);
  const [open, setOpen] = useState(false);
  const operators = useMemo(() => [...new Set((lines ?? []).map((l) => l.operator))].sort(), [lines]);
  const all = modes.length === MODES.length;
  const active = !all || zone || station || lineFilter.length || operator || destination || troubled;
  return (
    <div className="pointer-events-auto absolute left-2 right-2 top-[4.5rem] z-10 md:left-[calc(23rem+6.5rem)] md:right-14">
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        <button className="chip glass" aria-pressed={all} onClick={() => set({ modes: all ? [] : [...MODES] })}>Tous</button>
        {MODES.map((m) => <button key={m} className="chip glass" aria-pressed={modes.includes(m)} onClick={() => set({ modes: modes.includes(m) ? modes.filter((x) => x !== m) : [...modes, m] })}>{MODE_LABEL[m]}</button>)}
        <button className="chip glass" aria-expanded={open} onClick={() => setOpen(!open)}>Filtres ▾</button>
        {active ? <button className="chip glass" onClick={resetFilters}>Réinitialiser</button> : null}
      </div>
      {(zone || station || lineFilter.length > 0) && <div className="mt-1 flex flex-wrap gap-1">
        {zone && <button className="chip glass" onClick={() => set({ zone: null })}>Commune : {zone.label} ✕</button>}
        {station && <button className="chip glass" onClick={() => set({ station: null })}>Lignes de {station.name} ✕</button>}
        {lineFilter.length > 0 && <button className="chip glass" onClick={() => set({ lineFilter: [] })}>Ligne {lineFilter.map((i) => lines?.[i]?.name).join(", ")} ✕</button>}
      </div>}
      {open && <div className="glass mt-2 grid max-w-md gap-2 rounded-xl p-3 text-sm">
        <label>Numéro de ligne<input className="field" placeholder="Ex. 174, A, T3a" onChange={(e) => { const q = e.target.value.trim().toLowerCase(); set({ lineFilter: q ? (lines ?? []).flatMap((l, i) => (l.name.toLowerCase() === q ? [i] : [])) : [] }); }} /></label>
        <label>Opérateur<select className="field" value={operator} onChange={(e) => set({ operator: e.target.value })}><option value="">Tous</option>{operators.map((o) => <option key={o}>{o}</option>)}</select></label>
        <label>Destination<input className="field" value={destination} onChange={(e) => set({ destination: e.target.value })} placeholder="Ex. La Défense" /></label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={troubled} onChange={(e) => set({ troubledOnly: e.target.checked })} /> Seulement les lignes perturbées</label>
        <p className="mute text-xs">Commune, gare ou station : utilisez la barre de recherche (pour une gare, puis « Filtrer la carte »).</p>
      </div>}
    </div>
  );
}

function Dashboard() {
  const stats = useStore((s) => s.stats), vehicles = useStore((s) => s.vehicles), alerts = useStore((s) => s.alerts), truncated = useStore((s) => s.truncated);
  const filters = useStore((s) => [s.modes, s.lineFilter, s.operator, s.destination, s.troubledOnly, s.station].map((x) => JSON.stringify(x)).join());
  const [open, setOpen] = useState(true);
  useEffect(() => { if (innerWidth < 900) setOpen(false); }, []);
  const visible = useMemo(() => vehicles.filter(makeFilter()).length, [vehicles, filters, alerts]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!stats) return null;
  const cells: [string, number][] = [
    ["Affichés (zone)", visible], ["Bus", stats.byMode.bus], ["Trains + RER", stats.byMode.rer + stats.byMode.transilien], ["Métros", stats.byMode.metro], ["Trams", stats.byMode.tram],
    ["Lignes suivies", stats.lines], ["Alertes", alerts.length], ["Estimés temps réel", stats.estimatedRealtime], ["Théoriques", stats.theoretical], ["GPS réels", stats.gps],
  ];
  return (
    <div className="glass pointer-events-auto absolute bottom-16 right-14 z-10 rounded-2xl p-2 max-md:hidden md:bottom-10">
      <button className="mute px-2 text-xs" onClick={() => setOpen(!open)} aria-expanded={open}>Tableau de bord {open ? "▾" : "▴"}</button>
      {open && <div className="grid grid-cols-5 gap-x-4 gap-y-1 px-2 pb-1">{cells.map(([k, v]) => <div key={k}><div className="text-lg font-bold tabular-nums">{v.toLocaleString("fr-FR")}</div><div className="mute text-[10px]">{k}</div></div>)}</div>}
      {open && truncated > 0 && <p className="mute px-2 text-[10px]">{truncated} véhicules non affichés : zoomez.</p>}
    </div>
  );
}

type Cam = "left" | "right" | "top" | "tilt" | "home" | "in" | "out" | "north";
function MapControls() {
  const drawer = useStore((s) => s.selected !== null || s.stop !== null);
  const mode = useStore((s) => s.mapMode), ok = useStore((s) => s.basemapOk), path = usePathname().replace(/(.)\/$/, "$1");
  const cam = async (a: Cam) => { const m = await import("./MapView"); if (a === "home") m.home(); else m.camera(a); };
  const near = async () => { const p = await locate(); if (p) (await import("./MapView")).flyTo(p, 16); };
  const round = "glass flex h-11 w-11 items-center justify-center rounded-full text-base font-bold cursor-pointer";
  return (
    <>
      <div className={`pointer-events-auto absolute right-2 top-[8rem] z-10 flex flex-col gap-2 md:hidden ${path !== "/" ? "hidden" : ""}`}>
        <button className={round} onClick={() => savePrefs({ mapMode: mode === "classic" ? "3d" : "classic" })} aria-label="Basculer 2D / 3D">{mode === "classic" ? "3D" : "2D"}</button>
        <button className={round} onClick={() => cam("tilt")} aria-label="Vue au niveau de la rue">⌂</button>
        <button className={round} onClick={near} aria-label="Ma position">◎</button>
        <button className={round} onClick={() => cam("north")} aria-label="Orienter au nord">▲</button>
        <button className={round} onClick={() => cam("in")} aria-label="Zoomer">+</button>
        <button className={round} onClick={() => cam("out")} aria-label="Dézoomer">−</button>
      </div>
      <div className={`pointer-events-auto absolute top-[8rem] z-10 flex flex-col items-end gap-1 max-md:hidden ${drawer ? "right-[23.5rem]" : "right-3"}`}>
        {MAP_MODES.map(([m, label]) => <button key={m} className="chip glass" aria-pressed={mode === m} onClick={() => savePrefs({ mapMode: m })}>{label}</button>)}
        <div className="mt-2 flex gap-1">
          <button className="chip glass" onClick={() => cam("left")} aria-label="Tourner à gauche">⟲</button>
          <button className="chip glass" onClick={() => cam("right")} aria-label="Tourner à droite">⟳</button>
          <button className="chip glass" onClick={() => cam("top")}>Dessus</button>
          <button className="chip glass" onClick={() => cam("tilt")} disabled={mode === "classic"}>Rue</button>
          <button className="chip glass" onClick={() => cam("home")}>Vue générale</button>
        </div>
      </div>
      {!ok && <p className="glass absolute left-2 top-[11rem] z-10 max-w-48 rounded-lg p-2 text-xs md:left-auto md:right-3 md:top-[24rem]" role="alert">Fond de carte injoignable : seuls les transports sont dessinés.</p>}
    </>
  );
}

const TABS = [["/", "🗺", "Carte"], ["/stations", "◷", "Départs"], ["/itineraire", "⇄", "Trajet"], ["/favoris", "★", "Favoris"], ["/parametres", "⚙", "Réglages"]] as const;

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname().replace(/(.)\/$/, "$1"), theme = useStore((s) => s.theme), demo = useStore((s) => s.meta?.demo), primOk = useStore((s) => s.meta?.primConfigured);
  const err = useStore((s) => s.fetchError), metaOk = useStore((s) => !!s.meta), city = useStore((s) => !!s.city);

  useEffect(() => {
    loadPrefs();
    loadCities().then(start).catch(() => set({ fetchError: "Liste des villes introuvable : la préparation des données a échoué." }));
    let off = false, t: ReturnType<typeof setInterval>;
    const loadMeta = () => api<any>("/api/meta").then((meta) => !off && set({ meta })).catch((e) => { if (!off) { set({ fetchError: e.message }); setTimeout(loadMeta, 5000); } });
    const loadAlerts = () => api<any>("/api/traffic").then((r) => !off && set({ alerts: r.alerts, alertsError: r.error })).catch(() => {});
    function start() {
      loadMeta(); loadAlerts();
      t = setInterval(() => !document.hidden && loadAlerts(), 120_000);
    }
    return () => { off = true; clearInterval(t); };
  }, []);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => { const m = ROUTE_MODE[path]; set({ modes: m ? [m] : [...MODES], selected: null }); }, [path]);

  return (
    <main className="relative h-dvh w-screen overflow-hidden">
      {city && <MapView />}
      <div className="pointer-events-none absolute inset-0 *:pointer-events-auto">
        <TopBar />
        <nav aria-label="Navigation principale" className="glass absolute z-30 flex gap-0.5 rounded-2xl p-1 max-md:!hidden md:inset-x-auto md:left-2 md:top-[4.5rem] md:bottom-3 md:w-[5.5rem] md:flex-col md:overflow-y-auto">
          {NAV.map(([href, icon, label]) => (
            <Link key={href} href={href} aria-current={path === href ? "page" : undefined}
              className={`flex min-w-16 shrink-0 flex-col items-center rounded-xl px-1 py-1.5 text-[11px] ${path === href ? "bg-sky-500/25 font-semibold" : "mute"}`}>
              <span aria-hidden className="text-lg leading-none">{icon}</span>{label}
            </Link>
          ))}
        </nav>
        <nav aria-label="Onglets" className="glass safe-bottom absolute inset-x-2 bottom-2 z-30 grid grid-cols-5 rounded-3xl p-1 md:hidden">
          {TABS.map(([href, icon, label]) => (
            <Link key={href} href={href} aria-current={path === href ? "page" : undefined} className={`flex flex-col items-center rounded-2xl py-1.5 text-[11px] ${path === href ? "bg-[var(--accent)]/15 font-bold text-[var(--accent)]" : "mute"}`}>
              <span aria-hidden className="text-lg leading-none">{icon}</span>{label}
            </Link>
          ))}
        </nav>
        {children}
        <Filters />
        <MapControls />
        <Dashboard />
        <VehicleDetails />
        <StopDetails />
        {(demo || (metaOk && !primOk) || (err && !metaOk)) && (
          <p className="glass pointer-events-none absolute left-1/2 top-[7.25rem] z-10 w-max max-w-[70vw] -translate-x-1/2 rounded-full px-4 py-1.5 text-center text-xs font-semibold md:left-[60%]" role="status">
            {err && !metaOk ? err : demo ? "MODE DÉMONSTRATION — réseau et véhicules fictifs" : "Positions théoriques d’après les horaires (pas de temps réel)"}
          </p>
        )}
      </div>
    </main>
  );
}
