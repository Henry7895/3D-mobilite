"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { api, set, get, useStore, loadPrefs, savePrefs, loadCities, changeCity, resetFilters, age, zone, type MapMode } from "@/lib/client/store";
import { makeFilter } from "@/lib/client/filters";
import { MODES, MODE_LABEL, type Mode } from "@/lib/types";
import SearchBar from "./Search";
import { VehicleDetails, StopDetails } from "./details";
import LiveCard from "./LiveCard";
import Nearby from "./Nearby";
import Whatsnew from "./Whatsnew";
import { isNight } from "@/lib/client/sun";
import { setupApp, InstallBanner } from "./Install";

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

let watch: number | null = null;
export function locate(): Promise<[number, number] | null> {
  return new Promise((ok) => {
    if (!navigator.geolocation) { alert("La géolocalisation n’est pas disponible sur ce navigateur."); return ok(null); }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const at: [number, number] = [p.coords.longitude, p.coords.latitude]; set({ userPos: at }); ok(at);
        // puis la position s'affine et suit vos déplacements
        watch ??= navigator.geolocation.watchPosition((n) => get().userPos && set({ userPos: [n.coords.longitude, n.coords.latitude] }), () => {}, { enableHighAccuracy: true, maximumAge: 5000 });
      },
      (e) => { alert(e.code === 1 ? "Autorisation de localisation refusée." : "Position introuvable."); ok(null); },
      { enableHighAccuracy: true, timeout: 10_000 });
  });
}

const PATHS: Record<string, string> = {
  route: "M6 19a2 2 0 1 0 0-.1M18 5a2 2 0 1 0 0-.1M8 19h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7",
  map: "M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Zm0 0v14m6-12v14", info: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 8v6m0-10v.5",
  star: "m12 3 2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 17l-5.4 2.8 1.1-6.1-4.5-4.3 6.1-.8Z", cog: "M4 7h10m4 0h2M4 17h2m4 0h10M14 4v6M10 14v6",
  layers: "m12 3 9 5-9 5-9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5",
  search: "m20 20-4-4m-5 2a7 7 0 1 1 0-14 7 7 0 0 1 0 14Z", target: "M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0-5v4m0 12v4M2 12h4m12 0h4",
  north: "m12 3 5 16-5-4-5 4Z", tilt: "M4 19h16L15 7H9Zm4-6h8", filter: "M4 6h16M7 12h10m-7 6h4",
};
const Icon = ({ n }: { n: string }) => <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={PATHS[n]} /></svg>;

function CityPicker() {
  const city = useStore((s) => s.city), cities = useStore((s) => s.cities);
  return (
    <select className="field !w-auto max-w-32 !rounded-full font-semibold md:max-w-52" value={city?.id ?? ""} onChange={(e) => changeCity(e.target.value)} aria-label="Ville">
      {[...new Set(cities.map((c) => c.country))].map((k) => <optgroup key={k} label={k}>{cities.filter((c) => c.country === k).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>)}
    </select>
  );
}

function TopBar() {
  const path = usePathname().replace(/(.)\/$/, "$1");
  const full = ["/itineraire", "/favoris", "/parametres", "/about"].includes(path);
  const [searching, setSearching] = useState(false);
  const meta = useStore((s) => s.meta), rt = useStore((s) => s.realtime), err = useStore((s) => s.fetchError);
  const theme = useStore((s) => s.theme), pos = useStore((s) => s.userPos), last = useStore((s) => s.lastUpdate);
  const status = err ? ["#f87171", "Hors ligne"] : !meta ? ["#94a3b8", "Connexion…"] : meta.demo ? ["#e879f9", "DÉMO fictive"]
    : rt?.fetchedAt ? ["#4ade80", "Temps réel"] : ["#fbbf24", "Horaires"];
  const detail = err ?? (meta?.demo ? "Réseau inventé, aucune donnée réelle" : !meta?.primConfigured ? "Positions calculées d’après les horaires" : rt?.error ?? `Actualisé à ${age(rt?.fetchedAt ?? last)}`);
  return (
    <header className={`${full ? "max-md:!hidden " : ""}glass safe-top pointer-events-auto absolute inset-x-2 top-2 z-40 flex h-14 items-center gap-2 rounded-2xl px-3`}>
      <Link href="/" className="shrink-0 font-black tracking-tight max-md:hidden">IDF <span style={{ color: "var(--accent)" }}>LIVE 3D</span><span className="mute block text-[10px] font-normal tracking-normal max-lg:hidden">Tous vos transports. Une seule carte. En temps réel.</span></Link>
      <CityPicker />
      <Link href="/itineraire" className={`min-w-0 flex-1 truncate rounded-full bg-[var(--edge)] px-4 py-2 text-sm font-semibold md:hidden ${searching ? "invisible" : ""}`}>Où allez-vous ?</Link>
      <button className="chip md:!hidden" aria-label="Rechercher" aria-expanded={searching} onClick={() => setSearching(!searching)}><Icon n="search" /></button>
      <div className={`min-w-0 flex-1 md:flex ${searching ? "max-md:absolute max-md:inset-x-0 max-md:top-16 max-md:flex max-md:rounded-2xl max-md:bg-[var(--bg)]" : "max-md:hidden"}`}><SearchBar /></div>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        <span className="chip !cursor-default" title={detail} role="status"><span className="h-2 w-2 rounded-full" style={{ background: status[0] }} /><span className="max-md:hidden">{status[1]}</span></span>
        <span className="mute text-xs max-xl:hidden">{pos ? `${pos[1].toFixed(3)}, ${pos[0].toFixed(3)}` : "Position non partagée"}</span>
        <button className="chip max-md:!hidden" aria-label="Me géolocaliser" title="Me géolocaliser" onClick={async () => { const p = await locate(); if (p) (await import("./MapView")).flyTo(p, 15); }}>◉</button>
        <Clock />
        <button className="chip max-md:!hidden" aria-label="Changer de thème" onClick={() => { const next = theme === "dark" ? "light" : "dark"; savePrefs({ auto: false, theme: next, mapMode: next === "light" && get().mapMode === "night" ? "3d" : get().mapMode }); }}>{theme === "dark" ? "☀" : "☾"}</button>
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
    <div className="pointer-events-auto absolute left-2 right-16 top-[4.75rem] z-10 max-md:hidden md:left-[calc(23rem+6.5rem)] md:right-14">
      <button className="chip glass md:!hidden" aria-expanded={open} onClick={() => setOpen(!open)}><Icon n="filter" /> Lignes</button>
      <div className={`gap-1.5 overflow-x-auto pb-1 pt-1 md:flex ${open ? "flex" : "hidden"}`}>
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
      {open && <div className="glass mt-2 max-h-[45dvh] overflow-y-auto grid max-w-md gap-2 rounded-xl p-3 text-sm">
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
  const live = useStore((s) => !!s.live);
  const mode = useStore((s) => s.mapMode), ok = useStore((s) => s.basemapOk), path = usePathname().replace(/(.)\/$/, "$1");
  const cam = async (a: Cam) => { const m = await import("./MapView"); if (a === "home") m.home(); else m.camera(a); };
  const near = async () => { const p = await locate(); if (p) (await import("./MapView")).flyTo(p, 16); };
  const b = "flex h-11 w-11 items-center justify-center text-lg font-bold cursor-pointer";
  return (
    <>
      <div className={`pointer-events-auto absolute right-2 ${live ? "top-[11rem]" : "top-[4.75rem]"} z-10 flex flex-col items-center gap-2 md:hidden ${path !== "/" || drawer ? "hidden" : ""}`}>
        <div className="glass flex flex-col divide-y divide-[var(--edge)] rounded-full">
          <button className={b} onClick={() => savePrefs({ mapMode: mode === "classic" ? "3d" : "classic" })} aria-label="Basculer 2D / 3D"><span className="text-sm">{mode === "classic" ? "3D" : "2D"}</span></button>
          <button className={b} onClick={() => savePrefs({ mapMode: mode === "satellite" ? "3d" : "satellite" })} aria-label="Photo aérienne" aria-pressed={mode === "satellite"}><Icon n="layers" /></button>
          <button className={b} onClick={() => cam("tilt")} aria-label="Vue au niveau de la rue"><Icon n="tilt" /></button>
          <button className={b} onClick={near} aria-label="Ma position"><Icon n="target" /></button>
          <button className={`${b} text-red-500`} onClick={() => cam("north")} aria-label="Orienter au nord"><Icon n="north" /></button>
        </div>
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

const TABS = [["/", "map", "Carte"], ["/itineraire", "route", "Itinéraire"], ["/trafic", "info", "Infos"], ["/favoris", "star", "Favoris"], ["/parametres", "cog", "Réglages"]] as const;

function MapLoader() {
  const ready = useStore((s) => s.mapReady), city = useStore((s) => s.city?.name);
  return (
    <div aria-hidden={ready} className={`map-loader pointer-events-none absolute inset-x-0 top-[40%] z-20 flex flex-col items-center gap-3 ${ready ? "done" : ""}`} role="status">
      <div className="loader-bar"><i /></div>
      <span className="text-sm font-semibold">Chargement de la carte{city ? ` de ${city}` : ""}…</span>
    </div>
  );
}

/** Barre flottante « verre » : la pastille glisse sous le doigt, la barre se réduit quand on déplace la carte. */
function TabBar({ path }: { path: string }) {
  const router = useRouter();
  const [small, setSmall] = useState(false), [drag, setDrag] = useState<number | null>(null);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const shrink = () => { setSmall(true); clearTimeout(t); t = setTimeout(() => setSmall(false), 2500); };
    addEventListener("idf-compact", shrink);
    return () => { removeEventListener("idf-compact", shrink); clearTimeout(t); };
  }, []);
  const current = TABS.findIndex((t) => t[0] === path), active = drag ?? current;
  const under = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(TABS.length - 1, Math.floor(((e.clientX - r.left) / r.width) * TABS.length)));
  };
  return (
    <div className="safe-bottom pointer-events-none absolute inset-x-2 bottom-2 z-30 flex items-end justify-center gap-2 md:hidden">
      <motion.nav aria-label="Onglets" className="liquid pointer-events-auto relative flex touch-none rounded-full p-1" initial={false}
        animate={{ width: small ? "68%" : "100%" }} transition={{ type: "spring", stiffness: 380, damping: 34 }}
        onPointerDown={(e) => { setSmall(false); setDrag(under(e)); }} onPointerMove={(e) => drag !== null && setDrag(under(e))}
        onPointerUp={(e) => { if (drag !== null) { const i = under(e); if (i !== current) router.push(TABS[i][0]); setDrag(null); } }} onPointerCancel={() => setDrag(null)}>
        {TABS.map(([href, icon, label], i) => (
          <Link key={href} href={href} draggable={false} aria-current={path === href ? "page" : undefined}
            className={`relative flex min-w-0 flex-1 flex-col items-center justify-center rounded-full text-[10.5px] ${small ? "h-10" : "h-13"} ${active === i ? "font-bold text-[var(--accent)]" : ""}`}>
            {active === i && <motion.span layoutId="tab-pill" className="liquid-pill absolute inset-0 rounded-full" animate={{ scale: drag === null ? 1 : 1.12 }} transition={{ type: "spring", stiffness: 420, damping: 30 }} />}
            <span className="relative flex flex-col items-center"><Icon n={icon} />{!small && label}</span>
          </Link>
        ))}
      </motion.nav>
      <Link href="/stations" aria-label="Rechercher un arrêt" className={`liquid pointer-events-auto flex shrink-0 items-center justify-center rounded-full ${small ? "h-12 w-12" : "h-[3.75rem] w-[3.75rem]"}`}><Icon n="search" /></Link>
    </div>
  );
}

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname().replace(/(.)\/$/, "$1"), theme = useStore((s) => s.theme), demo = useStore((s) => s.meta?.demo), primOk = useStore((s) => s.meta?.primConfigured);
  const bus = useStore((s) => s.bus);
  const err = useStore((s) => s.fetchError), metaOk = useStore((s) => !!s.meta), city = useStore((s) => !!s.city);

  useEffect(() => {
    loadPrefs();
    setupApp();
    loadCities().then(start).catch(() => set({ fetchError: "Liste des villes introuvable : la préparation des données a échoué." }));
    let off = false, t: ReturnType<typeof setInterval>;
    const loadMeta = () => api<any>("/api/meta").then((meta) => !off && set({ meta })).catch((e) => { if (!off) { set({ fetchError: e.message }); setTimeout(loadMeta, 5000); } });
    // sur GitHub Pages : https://<compte>.github.io/<dépôt>/
    const owner = location.hostname.endsWith(".github.io") ? location.hostname.split(".")[0] : null;
    const feed = owner ? `https://raw.githubusercontent.com/${owner}/${location.pathname.split("/")[1]}/trafic/traffic.json` : "";
    const loadAlerts = () => api<any>(`/api/traffic?feed=${encodeURIComponent(feed)}`).then((r) => !off && set({ alerts: r.alerts, alertsError: r.error, alertsAt: r.fetchedAt })).catch(() => {});
    function start() {
      loadMeta(); loadAlerts();
      t = setInterval(() => !document.hidden && loadAlerts(), 120_000);
    }
    return () => { off = true; clearInterval(t); };
  }, []);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  // nuit / jour automatiques selon le soleil de la ville ; ne change que lors du passage jour ↔ nuit (vos choix manuels restent)
  useEffect(() => {
    let last: boolean | null = null;
    const check = () => {
      const s = get(), c = s.city; if (!s.auto || !c) return;
      const night = isNight(c.center[1], c.center[0]);
      if (night === last) return;
      const first = last === null; last = night;
      if (night) savePrefs({ theme: "dark", mapMode: ["satellite", "classic", "transport"].includes(s.mapMode) && !first ? s.mapMode : "night" });
      else savePrefs({ theme: "light", mapMode: s.mapMode === "night" ? "3d" : s.mapMode });
    };
    check();
    const t = setInterval(check, 60_000);
    return () => clearInterval(t);
  }, [city]);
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
        <TabBar path={path} />
        {children}
        <Filters />
        <MapControls />
        <Dashboard />
        {path === "/" && <Nearby />}
        <MapLoader />
        <Whatsnew />
        <LiveCard />
        <InstallBanner />
        <VehicleDetails />
        <StopDetails />
        {bus !== "ok" && metaOk && <p className="glass absolute bottom-[17rem] left-1/2 z-10 w-max -translate-x-1/2 rounded-full px-3 py-1 text-xs md:bottom-3" role="status">{bus === "loading" ? "Chargement des bus…" : "Bus indisponibles : fichier trop lourd ou absent"}</p>}
        {(demo || (err && !metaOk)) && (
          <p className="glass pointer-events-none absolute left-1/2 top-[4.4rem] z-10 w-max max-w-[70vw] -translate-x-1/2 rounded-full px-4 py-1.5 text-center text-xs font-semibold md:left-[60%]" role="status">
            {err && !metaOk ? err : "DÉMO — véhicules fictifs"}
          </p>
        )}
      </div>
    </main>
  );
}
