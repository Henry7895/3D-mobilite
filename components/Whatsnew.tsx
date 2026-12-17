"use client";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { VERSION, NEWS } from "@/lib/version";

const KEY = "idf-seen-version";
export default function Whatsnew() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let seen: string | null = null;
    try { seen = localStorage.getItem(KEY); } catch { /* stockage indisponible */ }
    if (seen === VERSION) return;
    const t = setTimeout(() => setOpen(true), 3400); // après l'animation de lancement
    return () => clearTimeout(t);
  }, []);
  const close = () => { setOpen(false); try { localStorage.setItem(KEY, VERSION); } catch { /* stockage indisponible */ } };
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/45 p-3 md:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close}>
          <motion.section role="dialog" aria-modal="true" aria-label={`Nouveautés de la version ${VERSION}`} className="glass w-full max-w-md rounded-[2rem] p-5 !bg-[var(--bg)]"
            initial={{ y: 80, scale: 0.94, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} exit={{ y: 60, opacity: 0 }} transition={{ type: "spring", stiffness: 320, damping: 28 }} onClick={(e) => e.stopPropagation()}>
            <p className="text-xs font-bold uppercase tracking-widest text-[var(--accent)]">Mise à jour</p>
            <h2 className="text-2xl font-black">Version {VERSION}</h2>
            <ul className="my-4 space-y-3">
              {NEWS.map((n, i) => (
                <motion.li key={n.title} className="flex gap-3" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.25 + i * 0.09 }}>
                  <span className="text-2xl" aria-hidden>{n.icon}</span>
                  <span><b className="block">{n.title}</b><span className="mute text-sm">{n.text}</span></span>
                </motion.li>
              ))}
            </ul>
            <button className="btn" onClick={close} autoFocus>C’est parti</button>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
