"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { api, set, get, useStore, hm, age, savePrefs, toggleFavLine, toggleFavStop, type State } from "@/lib/client/store";
import { makeFilter } from "@/lib/client/filters";
import { MODE_LABEL, type Mode, type Alert } from "@/lib/types";
import type { LL } from "@/lib/geo";
import { Panel, Badge } from "./ui";
import { usePlaces, PlaceList, type Place } from "./Search";
import { flyTo, fit, home } from "./MapView";
import { locate } from "./Shell";
import { setQuality } from "@/lib/client/store";
import { followTrip } from "@/lib/client/live";
import { InstallHelp } from "./Install";

export function Home() {
  const stats = useStore((s) => s.stats), alerts = useStore((s) => s.alerts), demo = useStore((s) => s.meta?.demo);
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(innerWidth >= 768), []);
  if (!open) return null;
  return (
    <Panel title="Tous vos transports." sub="Une seule carte. En temps réel." onClose={() => setOpen(false)}>
      {demo && <p className="mb-3 rounded-lg border border-fuchsia-400/50 bg-fuchsia-400/10 p-2 text-xs">Vous voyez un réseau <b>fictif</b>. Pour les données réelles : la préparation GitHub n’a pas utilisé les horaires officiels.</p>}
      <p className="text-3xl font-black tabular-nums">{stats?.total.toLocaleString("fr-FR") ?? "…"}</p>
      <p className="mute mb-3">véhicules en service {demo ? "(démo)" : "d’après les horaires"}</p>
      <Link className="row" href="/carte">◎ Explorer la carte en direct</Link>
      <Link className="row" href="/itineraire">⇄ Chercher un itinéraire</Link>
      <Link className="row" href="/stations">⌖ Trouver une station ou un arrêt proche</Link>
      <Link className="row" href="/trafic">⚠ {alerts.length} alerte{alerts.length > 1 ? "s" : ""} en cours</Link>
    </Panel>
  );
}

/** Liste des lignes et des véhicules : alternative accessible à la carte */
export function ModePanel({ mode }: { mode?: Mode }) {
  const lines = useStore((s) => s.meta?.lines), vehicles = useStore((s) => s.vehicles), lineFilter = useStore((s) => s.lineFilter), favs = useStore((s) => s.favLines);
  const [q, setQ] = useState("");
  const list = useMemo(() => (lines ?? []).map((l, i) => ({ l, i })).filter(({ l }) => (!mode || l.mode === mode) && `${l.name} ${l.long}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => a.l.name.localeCompare(b.l.name, "fr", { numeric: true })), [lines, mode, q]);
  const shown = vehicles.filter(makeFilter()).slice(0, 40);
  const select = async (i: number) => {
    if (lineFilter[0] === i) { set({ lineFilter: [], highlight: null }); return; }
    const r = await api<any>(`/api/line?id=${i}`);
    set({ lineFilter: [i], modes: [lines![i].mode], highlight: { shapes: r.shapes, color: r.shapes.map(() => lines![i].color), stops: r.stations.map((s: any) => [s.lon, s.lat]) } });
    fit(r.shapes.flat());
  };
  useEffect(() => () => set({ lineFilter: [], highlight: null }), [mode]);
  return (
    <Panel title={mode ? MODE_LABEL[mode] : "Carte en direct"} sub={`${list.length} lignes`}>
      <input className="field" placeholder="Filtrer les lignes…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filtrer les lignes" />
      <ul className="my-2 max-h-52 overflow-y-auto">{list.slice(0, 200).map(({ l, i }) => (
        <li key={l.id} className="flex"><button className="row" aria-pressed={lineFilter.includes(i)} onClick={() => select(i)}><Badge line={i} /><span className="flex-1 truncate">{l.long || l.name}</span>{lineFilter.includes(i) && "✓"}</button>
          <button className="px-2" onClick={() => toggleFavLine(l.id)} aria-label={`Favori ligne ${l.name}`}>{favs.includes(l.id) ? "★" : "☆"}</button></li>
      ))}</ul>
      {list.length > 200 && <p className="mute text-xs">Précisez la recherche pour voir les {list.length - 200} autres.</p>}
      <h2 className="mt-3 font-semibold">Véhicules de la zone affichée</h2>
      {shown.length === 0 && <p className="mute">Aucun véhicule avec ces filtres à cet endroit.</p>}
      <ul>{shown.map((v) => <li key={v.id}><button className="row" onClick={() => set({ selected: v.id, stop: null })}><Badge line={v.line} /><span className="flex-1 truncate">→ {v.dest}<span className="mute block text-xs">Prochain : {v.nextName}</span></span></button></li>)}</ul>
    </Panel>
  );
}

export function Traffic() {
  const alerts = useStore((s) => s.alerts), error = useStore((s) => s.alertsError), lines = useStore((s) => s.meta?.lines), demo = useStore((s) => s.meta?.demo);
  const [kind, setKind] = useState("");
  const at = useStore((s) => s.alertsAt);
  const kinds = [...new Set(alerts.map((a) => a.kind))];
  const rank = { bloquant: 0, perturbe: 1, info: 2 };
  const show = async (a: Alert) => {
    const ids = (lines ?? []).flatMap((l, i) => (a.lineIds.includes(l.id) ? [i] : [])).slice(0, 4);
    if (!ids.length) return;
    const rs = await Promise.all(ids.map((i) => api<any>(`/api/line?id=${i}`)));
    const shapes = rs.flatMap((r) => r.shapes);
    set({ lineFilter: ids, highlight: { shapes, color: shapes.map(() => (a.severity === "bloquant" ? "#ef4444" : "#fb923c")), stops: [] } });
    fit(shapes.flat());
  };
  useEffect(() => () => set({ lineFilter: [], highlight: null }), []);
  return (
    <Panel title="Alertes trafic" sub={demo ? "Exemple fictif" : at ? `Île-de-France Mobilités · relevé à ${age(at)}` : "Île-de-France Mobilités (PRIM)"}>
      {error && <p className="mb-2 rounded-lg border border-amber-400/40 bg-amber-400/10 p-2 text-xs">Information trafic indisponible : {error}. </p>}
      <select className="field mb-2" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Type de problème"><option value="">Tous les types</option>{kinds.map((k) => <option key={k}>{k}</option>)}</select>
      {!error && alerts.length === 0 && <p className="mute">Aucune perturbation signalée.</p>}
      {[...alerts].filter((a) => !kind || a.kind === kind).sort((a, b) => rank[a.severity] - rank[b.severity]).slice(0, 150).map((a) => (
        <article key={a.id} className="mb-2 rounded-xl border border-[var(--edge)] p-3">
          <div className="flex flex-wrap items-center gap-1">{(lines ?? []).flatMap((l, i) => (a.lineIds.includes(l.id) ? [<Badge key={l.id} line={i} />] : [])).slice(0, 10)}
            <span className="chip !cursor-default" style={{ borderColor: a.severity === "bloquant" ? "#ef4444" : a.severity === "perturbe" ? "#fb923c" : undefined }}>{a.kind}</span></div>
          <h2 className="mt-1 font-semibold">{a.title}</h2>
          <p className="mute whitespace-pre-line text-xs">{a.message}</p>
          <p className="mute mt-1 text-[11px]">Zone : {a.area || "ligne entière ou non précisée"} · Publié : {a.published?.replace("T", " ") ?? "non communiqué"} · Fin prévue : {a.end?.replace("T", " ") ?? "non communiquée"}</p>
          <button className="chip mt-2" onClick={() => show(a)}>Voir sur la carte</button>
        </article>
      ))}
    </Panel>
  );
}

type Form = { from: Place | null; to: Place | null; fromText: string; toText: string };
let saved: Form = { from: null, to: null, fromText: "", toText: "" }; // conservé quand on change d'onglet
let savedResult: any = null;

function PlaceField({ label, value, text, onChange }: { label: string; value: Place | null; text: string; onChange: (p: Place | null, text: string) => void }) {
  const [focus, setFocus] = useState(false);
  const places = usePlaces(value || !focus ? "" : text);
  return (
    <div className="mb-2 min-w-0"><input className="field" aria-label={label} value={text} placeholder={label} autoComplete="off"
      onFocus={(e) => { setFocus(true); if (value?.label === "Ma position") e.target.select(); }} onChange={(e) => onChange(null, e.target.value)} />
      {!value && places.length > 0 && <PlaceList places={places} onPick={(p) => { onChange(p, p.label); setFocus(false); }} />}
    </div>
  );
}
/** Texte saisi sans toucher une suggestion : on prend la première */
async function resolve(text: string): Promise<Place | null> {
  if (text.trim().length < 2) return null;
  const stops = await api<any[]>(`/api/stops?q=${encodeURIComponent(text)}`).catch(() => []);
  if (stops[0]) return { label: stops[0].name, lon: stops[0].lon, lat: stops[0].lat };
  return (await api<Place[]>(`/api/geocode?q=${encodeURIComponent(text)}`).catch(() => []))[0] ?? null;
}

export function Journey() {
  const router = useRouter();
  const [form, setForm] = useState<Form>(() => {
    const at = get().userPos;
    return !saved.from && !saved.fromText && at ? { ...saved, from: { label: "Ma position", lon: at[0], lat: at[1] }, fromText: "Ma position" } : saved;
  });
  const [when, setWhen] = useState(""), [arrive, setArrive] = useState(false);
  const [res, setRes] = useState<any>(savedResult), [busy, setBusy] = useState(false), [error, setError] = useState(""), [chosen, setChosen] = useState(0);
  const lines = useStore((s) => s.meta?.lines);
  useEffect(() => { saved = form; }, [form]);
  useEffect(() => { savedResult = res; }, [res]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur();
    setBusy(true); setError(""); setRes(null); setChosen(0);
    try {
      const from = form.from ?? (await resolve(form.fromText)), to = form.to ?? (await resolve(form.toText));
      if (!from || !to) throw new Error(`Lieu introuvable : précisez ${!from ? "le départ" : "la destination"} (gare, arrêt ou adresse).`);
      setForm({ from, to, fromText: from.label, toText: to.label });
      const q = new URLSearchParams({ from: `${from.lon},${from.lat}`, to: `${to.lon},${to.lat}`, arrive: arrive ? "1" : "0" });
      if (when) q.set("when", String(new Date(when).getTime()));
      setRes(await api<any>(`/api/journeys?${q}`));
    } catch (err) { setError((err as Error).message); }
    setBusy(false);
  };
  const go = (it: any) => { followTrip(it); router.push("/"); fit(it.legs.flatMap((l: any) => l.geometry)); };
  const mine = async () => { const p = await locate(); if (p) setForm((f) => ({ ...f, from: { label: "Ma position", lon: p[0], lat: p[1] }, fromText: "Ma position" })); };

  return (
    <Panel full title="Itinéraire" sub="Horaires prévus, sans temps réel">
      <form onSubmit={submit}>
        <div className="flex gap-2">
          <div className="min-w-0 flex-1">
            <PlaceField label="Départ" value={form.from} text={form.fromText} onChange={(from, fromText) => setForm((f) => ({ ...f, from, fromText }))} />
            <PlaceField label="Destination" value={form.to} text={form.toText} onChange={(to, toText) => setForm((f) => ({ ...f, to, toText }))} />
          </div>
          <button type="button" className="chip h-10 self-center" aria-label="Inverser départ et destination" onClick={() => setForm((f) => ({ from: f.to, to: f.from, fromText: f.toText, toText: f.fromText }))}>⇅</button>
        </div>
        <button type="button" className="chip mb-2" onClick={mine}>◉ Partir de ma position</button>
        <div className="mb-3 flex gap-2">
          <select className="field !w-32" value={arrive ? "a" : "d"} onChange={(e) => setArrive(e.target.value === "a")} aria-label="Départ ou arrivée"><option value="d">Partir</option><option value="a">Arriver</option></select>
          <input type="datetime-local" className="field" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Date et heure (vide : maintenant)" />
        </div>
        <button className="btn" disabled={busy}>{busy ? "Calcul…" : "Rechercher"}</button>
      </form>
      {error && <p role="alert" className="mt-3 rounded-xl border border-amber-500/50 bg-amber-400/10 p-3">{error}</p>}
      {res?.note && <p className="mt-3">{res.note}</p>}
      {res?.itineraries.length === 0 && <p className="mt-3">Aucun trajet trouvé. Vérifiez que les deux lieux sont desservis par le réseau de la ville choisie.</p>}
      {res?.itineraries.map((it: any, i: number) => (
        <article key={i} className="mt-3 rounded-2xl border-2 p-3" style={{ borderColor: i === chosen ? "var(--accent)" : "var(--edge)" }}>
          <button className="w-full text-left" onClick={() => setChosen(i)} aria-expanded={i === chosen}>
            <span className="flex items-baseline justify-between gap-2"><b className="text-2xl">{Math.round(it.duration / 60)} min</b><span className="font-semibold">{hm(it.departure)} → {hm(it.arrival)}</span></span>
            <span className="legbar">{it.legs.map((l: any, n: number) => <span key={n} style={{ flexGrow: Math.max(1, (l.end - l.start) / 60000), background: l.type === "walk" ? "var(--edge)" : lines?.[l.line]?.color, color: l.type === "walk" ? "inherit" : lines?.[l.line]?.text }}>{l.type === "walk" ? "🚶" : lines?.[l.line]?.name}</span>)}</span>
            <span className="mute block text-xs">{it.tags.join(" · ")}{it.tags.length ? " · " : ""}{Math.max(0, it.transfers)} correspondance(s) · {Math.round(it.walk / 60)} min à pied</span>
          </button>
          {i === chosen && <>
            <ol className="my-3 space-y-2">{it.legs.map((l: any, n: number) => (
              <li key={n} className="flex gap-2"><b className="w-12 shrink-0 tabular-nums">{hm(l.start)}</b><span>{l.type === "walk" ? `Marcher ${Math.max(1, Math.round((l.end - l.start) / 60000))} min jusqu’à ${l.to}` : `${lines?.[l.line]?.name ?? ""} direction ${l.dest} : de ${l.from} à ${l.to} (${hm(l.end)})`}
                {l.stops?.length > 2 && <details className="mute text-xs"><summary>{l.stops.length - 1} arrêts</summary>{l.stops.join(" · ")}</details>}</span></li>
            ))}</ol>
            <button className="btn" onClick={() => go(it)}>▶ Démarrer et me notifier</button>
          </>}
          {it.alerts.map((a: string, n: number) => <p key={n} className="mt-1 text-xs">⚠ {a}</p>)}
        </article>
      ))}
    </Panel>
  );
}

export function Stations() {
  const [term, setTerm] = useState(""), [near, setNear] = useState<any[] | null>(null);
  const places = usePlaces(term);
  const router = useRouter();
  const pick = (p: { lon: number; lat: number; stop?: number }) => { if (innerWidth < 768) router.push("/"); flyTo([p.lon, p.lat], 16); if (p.stop !== undefined) set({ stop: p.stop, selected: null }); };
  return (
    <Panel title="Stations et arrêts" sub="Gare, métro, bus, tram, commune">
      <input className="field" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Rechercher…" aria-label="Rechercher une station" />
      <button className="chip my-2" onClick={async () => { const p = await locate(); if (!p) return; flyTo(p, 15); setNear(await api<any[]>(`/api/stops?near=${p.join(",")}`)); }}>◉ Arrêts proches de moi</button>
      <PlaceList places={places} onPick={pick} />
      {near && <><h2 className="mt-3 font-semibold">À proximité</h2>{near.length === 0 && <p className="mute">Aucun arrêt à moins de 1,2 km.</p>}
        {near.map((s) => <button key={s.i} className="row" onClick={() => pick({ ...s, stop: s.i })}><span className="flex-1">{s.name}<span className="mute block text-xs">{s.m} m</span></span><span className="flex flex-wrap gap-1">{s.lines.slice(0, 6).map((l: number) => <Badge key={l} line={l} />)}</span></button>)}</>}
    </Panel>
  );
}

export function Favorites() {
  const favLines = useStore((s) => s.favLines), favStops = useStore((s) => s.favStops), lines = useStore((s) => s.meta?.lines);
  const router = useRouter();
  return (
    <Panel full title="Favoris" sub="Enregistrés uniquement dans ce navigateur">
      {!favLines.length && !favStops.length && <p className="mute">Ajoutez des favoris avec l’étoile ☆ d’une ligne ou d’un arrêt.</p>}
      {favLines.map((id) => { const i = lines?.findIndex((l) => l.id === id) ?? -1; return i < 0 ? null : (
        <div key={id} className="flex"><button className="row" onClick={() => { router.push("/carte"); setTimeout(() => set({ lineFilter: [i] }), 300); }}><Badge line={i} /> Voir sur la carte</button><button onClick={() => toggleFavLine(id)} aria-label="Retirer">✕</button></div>); })}
      {favStops.map((s) => <div key={s.i} className="flex"><button className="row" onClick={() => set({ stop: s.i })}>⌖ {s.name}</button><button onClick={() => toggleFavStop(s.i, s.name)} aria-label="Retirer">✕</button></div>)}
    </Panel>
  );
}

export function Settings() {
  const mapMode = useStore((s) => s.mapMode), theme = useStore((s) => s.theme), meta = useStore((s) => s.meta), rt = useStore((s) => s.realtime);
  return (
    <Panel full title="Réglages" sub="Préférences et état des données">
      <div className="mb-3"><InstallHelp /></div>
      <div className="md:hidden">
        <label className="mb-2 block">Fond de carte<select className="field" value={mapMode} onChange={(e) => savePrefs({ mapMode: e.target.value as State["mapMode"] })}><option value="3d">3D</option><option value="night">Nuit</option><option value="satellite">Satellite</option><option value="classic">Plan 2D</option><option value="transport">Transport</option></select></label>
        <div className="mb-2 flex flex-wrap gap-2">{[["/stations", "Arrêts"], ["/bus", "Bus"], ["/metro", "Métro"], ["/rer", "RER"], ["/tram", "Tram"], ["/trains", "Trains"], ["/about", "À propos"]].map(([h, l]) => <Link key={h} className="chip" href={h}>{l}</Link>)}</div>
      </div>
      <label className="mb-2 block">Performance<select className="field" defaultValue={(() => { try { return localStorage.getItem("idf-quality") ?? "auto"; } catch { return "auto"; } })()} onChange={(e) => setQuality(e.target.value as "auto")}><option value="auto">Automatique</option><option value="eco">Économique (appareil modeste)</option><option value="high">Qualité maximale</option></select></label>
      <label className="mb-2 flex items-center gap-2"><input type="checkbox" checked={useStore((s) => s.auto)} onChange={(e) => savePrefs({ auto: e.target.checked })} /> Nuit automatique (selon le soleil)</label>
      <label className="block">Thème<select className="field" value={theme} onChange={(e) => savePrefs({ auto: false, theme: e.target.value as "dark" | "light" })}><option value="dark">Sombre</option><option value="light">Clair</option></select></label>
      <button className="chip my-3" onClick={() => { set({ favLines: [], favStops: [], userPos: null }); savePrefs({}); home(); }}>Effacer favoris et position</button>
      <h2 className="font-semibold">État des données</h2>
      <ul className="mute text-xs">
        <li>Source : {meta?.source}</li><li>Préparées le : {meta ? new Date(meta.generatedAt).toLocaleString("fr-FR") : "—"}</li>
        <li>Temps réel : non disponible dans la version GitHub</li>
        <li>Dernier flux temps réel : {age(rt?.fetchedAt ?? null)} {rt?.error ? `(${rt.error})` : ""}</li>
      </ul>
    </Panel>
  );
}

export function About() {
  const credit = useStore((s) => s.city?.credit);
  return (
    <Panel full title="À propos" sub="IDF LIVE 3D — projet indépendant, non affilié">
      <h2 className="font-semibold">Ce que montrent les véhicules</h2>
      <p>Les sources utilisées ne publient pas de position GPS. Chaque position est <b>calculée</b> : d’après les horaires théoriques : cette version n’a pas de temps réel ni d’alertes trafic. Les mouvements entre deux calculs sont interpolés.</p>
      <h2 className="mt-3 font-semibold">Sources</h2>
      <ul className="list-disc pl-4">
        <li>Horaires et tracés : {credit} (GTFS)</li>
        <li>Fonds : OpenFreeMap, © contributeurs OpenStreetMap</li><li>Satellite et adresses : IGN Géoplateforme</li><li>Contours des communes : geo.api.gouv.fr</li>
      </ul>
      <h2 className="mt-3 font-semibold">Limites</h2>
      <p>Les bâtiments sont des volumes issus d’OpenStreetMap, sans modèles détaillés des monuments.</p>
    </Panel>
  );
}
