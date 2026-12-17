"use client";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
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

const android = () => /android/i.test(navigator.userAgent);

const ShareIcon = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 15V3m0 0L8 7m4-4 4 4M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" /></svg>;
const PlusIcon = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><rect x="4" y="4" width="16" height="16" rx="4" /><path d="M12 8v8M8 12h8" /></svg>;
const DotsIcon = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden><circle cx="12" cy="5" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="12" cy="19" r="2" /></svg>;
const DownIcon = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14" /></svg>;

/** Étapes adaptées à la plateforme */
function Steps({ kind }: { kind: "ios" | "android" }) {
  const steps = kind === "ios"
    ? [[<ShareIcon key="a" />, <>Touchez <b>Partager</b> en bas de Safari (ou en haut dans Chrome).</>],
       [<PlusIcon key="b" />, <>Faites défiler puis touchez <b>Sur l’écran d’accueil</b>.</>],
       [<span key="c" className="text-lg">✓</span>, <>Touchez <b>Ajouter</b> : l’icône apparaît, l’app s’ouvre en plein écran.</>]]
    : [[<DotsIcon key="a" />, <>Ouvrez le menu <b>⋮</b> de Chrome.</>],
       [<DownIcon key="b" />, <>Touchez <b>Installer l’application</b> (ou <b>Ajouter à l’écran d’accueil</b>).</>],
       [<span key="c" className="text-lg">✓</span>, <>Confirmez : l’icône apparaît, l’app s’ouvre en plein écran.</>]];
  return (
    <ol className="m-0 flex list-none flex-col gap-2 p-0">
      {steps.map(([icon, text], i) => (
        <motion.li key={i} className="liquid flex items-center gap-3 rounded-2xl p-3 text-sm" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 + i * 0.1, type: "spring", stiffness: 320, damping: 26 }}>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-black">{icon}</span>
          <span className="flex-1">{text}</span>
        </motion.li>
      ))}
    </ol>
  );
}

function Sheet({ onClose }: { onClose: () => void }) {
  const can = useStore((s) => s.canInstall);
  const kind = ios() ? "ios" : "android";
  return (
    <motion.div className="pointer-events-auto fixed inset-0 z-[70] flex items-end justify-center bg-black/45 md:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div role="dialog" aria-modal="true" aria-label="Ajouter à l’écran d’accueil" className="liquid safe-bottom m-2 w-full max-w-md rounded-[2rem] p-5" onClick={(e) => e.stopPropagation()}
        initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", stiffness: 300, damping: 30 }}>
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-[var(--edge)]" />
        <div className="mb-4 flex items-center gap-3">
          <img src={`${BASE}/icon-192.png`} alt="" width={56} height={56} className="rounded-[14px] shadow-lg" />
          <div><b className="text-lg">IDF LIVE 3D</b><div className="mute text-sm">Ajouter à l’écran d’accueil</div></div>
        </div>
        {can ? <p className="mb-3 text-sm">Votre navigateur peut installer l’application en un geste.</p> : <Steps kind={kind} />}
        <div className="mt-4 flex gap-2">
          {can && <button className="btn flex-1" onClick={() => { install(); onClose(); }}>Installer</button>}
          <button className="chip flex-1 justify-center" onClick={onClose}>{can ? "Plus tard" : "J’ai compris"}</button>
        </div>
      </motion.div>
    </motion.div>
  );
}

export function InstallHelp() {
  const can = useStore((s) => s.canInstall);
  const [state, setState] = useState<"" | "done" | "ok">(""), [open, setOpen] = useState(false);
  useEffect(() => setState(standalone() ? "done" : "ok"), []);
  if (state === "done") return <p className="mute">✓ L’application est installée.</p>;
  return (
    <>
      <button className="btn" onClick={() => (can ? install() : setOpen(true))}>⬇ {can ? "Installer l’application" : "Ajouter à l’écran d’accueil"}</button>
      <AnimatePresence>{open && <Sheet onClose={() => setOpen(false)} />}</AnimatePresence>
    </>
  );
}

/** Proposition unique à la première visite sur téléphone */
export function InstallBanner() {
  const can = useStore((s) => s.canInstall), busy = useStore((s) => !!s.live || s.selected !== null || s.stop !== null);
  const [show, setShow] = useState(false), [open, setOpen] = useState(false);
  useEffect(() => { try { setShow(innerWidth < 768 && !standalone() && !localStorage.getItem("idf-install")); } catch { /* stockage indisponible */ } }, []);
  const mobile = typeof navigator !== "undefined" && (ios() || android());
  const close = () => { setShow(false); setOpen(false); try { localStorage.setItem("idf-install", "1"); } catch { /* stockage indisponible */ } };
  return (
    <>
      <AnimatePresence>
        {show && !busy && !open && (can || mobile) && (
          <motion.div className="liquid pointer-events-auto absolute inset-x-2 top-[6.25rem] z-30 flex items-center gap-3 rounded-2xl p-3 text-sm md:hidden"
            initial={{ opacity: 0, y: -18, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -18 }} transition={{ type: "spring", stiffness: 340, damping: 26 }}>
            <img src={`${BASE}/icon-192.png`} alt="" width={36} height={36} className="rounded-[9px]" />
            <span className="flex-1 font-semibold">Ajoutez l’app à votre écran d’accueil</span>
            <button className="chip" onClick={() => (can ? (install(), close()) : setOpen(true))}>{can ? "Installer" : "Comment ?"}</button>
            <button className="chip" onClick={close} aria-label="Fermer">✕</button>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>{open && <Sheet onClose={close} />}</AnimatePresence>
    </>
  );
}
