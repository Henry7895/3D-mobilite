"use client";
import { motion } from "framer-motion";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useStore } from "@/lib/client/store";

export function Panel({ title, sub, children, onClose, full }: { title: string; sub?: string; children: ReactNode; onClose?: () => void; full?: boolean }) {
  const router = useRouter();
  const sheet = useStore((s) => s.selected !== null || s.stop !== null); // sur téléphone, une seule feuille à la fois
  return (
    <motion.section key={title} initial={{ opacity: 0, y: 48, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 330, damping: 30 }} aria-label={title}
      className={`${sheet ? "max-md:!hidden " : ""}glass pointer-events-auto absolute z-20 max-md:!bg-[var(--bg)] flex flex-col rounded-2xl inset-x-2 bottom-[4.75rem] ${full ? "panel-full max-md:inset-x-0 max-md:!rounded-none max-md:bottom-[4.6rem]" : "max-h-[55dvh]"} md:inset-x-auto md:left-[calc(5.5rem+0.5rem)] md:top-[4.5rem] md:bottom-3 md:max-h-none md:w-[23rem]`}>
      <header className="flex items-start gap-2 p-4 pb-2">
        <div className="flex-1"><h1 className="text-lg font-semibold leading-tight">{title}</h1>{sub && <p className="mute text-xs">{sub}</p>}</div>
        <button className="chip" onClick={onClose ?? (() => router.push("/"))} aria-label="Fermer le panneau">✕</button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 text-sm">{children}</div>
    </motion.section>
  );
}
export function Badge({ line }: { line: number }) {
  const l = useStore((s) => s.meta?.lines[line]);
  if (!l) return null;
  return <span className="badge" style={{ background: l.color, color: l.text }} title={`${l.mode} ${l.name} — ${l.long}`}>{l.name}</span>;
}
