import type { Store } from "./store";
/** Version sans serveur : les « routes » sont de simples fonctions exécutées dans un Web Worker. */
export const route = (_name: string, fn: (s: Store, q: URLSearchParams) => unknown) => fn;
export class BadRequest extends Error {}
export function nums(v: string | null, n: number): number[] {
  const out = (v ?? "").split(",").map(Number);
  if (!v || out.length !== n || out.some((x) => !Number.isFinite(x))) throw new BadRequest("Paramètre invalide");
  return out;
}
export function int(v: string | null, max: number) {
  const x = Number(v);
  if (v === null || !Number.isInteger(x) || x < 0 || x >= max) throw new BadRequest("Identifiant invalide");
  return x;
}
