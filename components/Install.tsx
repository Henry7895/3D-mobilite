"use client";
import { useEffect, useState } from "react";
import { BASE, set, useStore } from "@/lib/client/store";

let prompt: any = null;
export function setupApp() {
  navigator.serviceWorker?.register(`${BASE}/sw.js`, { scope: `${BASE}/` }).catch(() => {});
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); prompt = e; set({ canInstall: true }); });
  addEventListener("appinstalled", () => { prompt = null; set({ canInstall: false }); });
}
async function install() {
  await prompt?.prompt();
  prompt = null; set({ canInstall: false });
}
const standalone = () => matchMedia("(display-mode: standalone)").matches || (navigator as any).standalone === true;
const ios = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.userAgent.includes("Mac") && navigator.maxTouchPoints > 1);

export function InstallHelp() {
  const can = useStore((s) => s.canInstall);
  const [state, setState] = useState<"" | "done" | "ios" | "other">("");
  useEffect(() => setState(standalone() ? "done" : ios() ? "ios" : "other"), []);
  if (state === "done") return <p className="mute">✓ L’application est installée.</p>;
  if (can) return <button className="btn" onClick={install}>⬇ Installer l’application</button>;
  return <p className="rounded-xl border border-[var(--edge)] p-3 text-sm">{state === "ios"
    ? <>Sur iPhone : ouvrez ce site dans <b>Safari</b>, touchez <b>Partager</b> (carré avec une flèche), puis <b>Sur l’écran d’accueil</b>.</>
    : <>Dans <b>Chrome</b> : menu <b>⋮</b>, puis <b>Installer l’application</b> ou <b>Ajouter à l’écran d’accueil</b>.</>}</p>;
}

/** Proposition unique à la première visite sur téléphone */
export function InstallBanner() {
  const can = useStore((s) => s.canInstall), busy = useStore((s) => !!s.live || s.selected !== null || s.stop !== null);
  const [show, setShow] = useState(false);
  useEffect(() => { try { setShow(innerWidth < 768 && !standalone() && !localStorage.getItem("idf-install")); } catch { /* stockage indisponible */ } }, []);
  if (!show || busy || (!can && !ios())) return null;
  const close = () => { setShow(false); try { localStorage.setItem("idf-install", "1"); } catch { /* stockage indisponible */ } };
  return (
    <div className="island pointer-events-auto absolute inset-x-2 top-[6.25rem] z-30 flex items-center gap-3 p-3 text-sm md:hidden">
      <span className="flex-1">{can ? "Installez l’app sur votre écran d’accueil" : "iPhone : Partager, puis « Sur l’écran d’accueil »"}</span>
      {can && <button className="chip" onClick={() => { install(); close(); }}>Installer</button>}
      <button className="chip" onClick={close} aria-label="Fermer">✕</button>
    </div>
  );
}
