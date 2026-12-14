"use client";
import { useEffect, useState } from "react";
import { useStore, hm } from "@/lib/client/store";
import { view, stopLive, lockOn, lockOff, askPermission, liveAlert } from "@/lib/client/live";

export default function LiveCard() {
  const live = useStore((s) => s.live), lock = useStore((s) => s.lockCard);
  const [open, setOpen] = useState(false), [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t); }, []);
  useStore((s) => s.alerts);
  if (!live) return null;
  const alert = liveAlert(live);
  const v = view(live);
  const perm = typeof Notification === "undefined" ? "unsupported" : Notification.permission;
  const strip = live.steps.slice(Math.max(0, v.index - 1), v.index + 3);
  return (
    <section className="island pointer-events-auto absolute inset-x-2 top-[4.75rem] z-30 p-3 md:left-auto md:right-3 md:top-[4.5rem] md:w-[22rem]" aria-label="Suivi en direct">
      <button className="flex w-full items-center gap-3 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="badge !h-9 !min-w-11 !text-sm" style={{ background: live.badge.color, color: live.badge.text }}>{live.badge.name}</span>
        <span className="min-w-0 flex-1"><small className="block leading-tight opacity-70">{v.step.title}</small><b className="block leading-tight">{v.step.place}</b></span>
        <b className="shrink-0 text-xl tabular-nums">{v.wait}</b>
      </button>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full" style={{ width: `${v.progress * 100}%`, background: live.badge.color }} /></div>
      {live.status && <p className={`mt-1 text-xs font-bold ${live.status === "à l’heure" ? "text-emerald-400" : "text-orange-400"}`}>● Temps réel : {live.status}</p>}
      {alert && <p className="mt-1 text-xs text-orange-300">⚠ {alert.title}</p>}
      {open && <>
        <ol className="timeline" style={{ ["--c" as string]: live.badge.color }}>
          {strip.map((s, n) => <li key={n} className={s === v.step ? "now" : ""}><i /><span>{s.place}</span><b>{hm(s.at)}</b></li>)}
        </ol>
        <div className="mt-2 flex flex-wrap gap-2">
          <button className="chip" aria-pressed={lock} onClick={() => (lock ? lockOff() : lockOn())}>{lock ? "Écran verrouillé : activé" : "🔒 Afficher sur l’écran verrouillé"}</button>
          {perm === "default" && <button className="chip" onClick={() => askPermission().then(() => tick((x) => x + 1))}>Autoriser les notifications</button>}
          <button className="chip" onClick={stopLive}>Arrêter</button>
        </div>
        <p className="mt-2 text-[11px] opacity-60">
          {perm === "denied" ? "Notifications refusées : réactivez-les dans les réglages du navigateur. " : perm === "unsupported" ? "Notifications indisponibles ici (sur iPhone : installez d’abord l’app). " : ""}
          {live.status ? "" : "Heures prévues. "}La carte d’écran verrouillé coupe votre musique.
        </p>
      </>}
    </section>
  );
}
