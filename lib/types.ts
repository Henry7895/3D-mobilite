export type Mode = "bus" | "metro" | "rer" | "transilien" | "tram" | "other";
export const MODES: Mode[] = ["bus", "metro", "rer", "transilien", "tram", "other"];
export const MODE_LABEL: Record<Mode, string> = { bus: "Bus", metro: "Métro", rer: "RER", transilien: "Transilien / TER", tram: "Tramway", other: "Navettes & autres" };

export interface Line { id: string; name: string; long: string; mode: Mode; color: string; text: string; operator: string }
export interface Stop { id: string; name: string; lon: number; lat: number; station: number; parent: number }
export interface Service { days: number; start: number; end: number; add: number[]; del: number[] }
export interface Pattern { line: number; head: string; stops: number[]; shape: [number, number][]; dist: number[] }
export interface Network {
  meta: { demo: boolean; generatedAt: string; source: string; tz?: string; city?: string };
  lines: Line[]; stops: Stop[]; services: Service[]; patterns: Pattern[];
  profiles: number[][]; trips: number[]; transfers: [number, number, number][];
}
/** Aucune source ne fournit de GPS : "rt" = position estimée à partir des prochains passages, "th" = horaire théorique. */
export type Source = "rt" | "th";
export interface Vehicle {
  id: string; line: number; pattern: number; src: Source; next: number; dest: string;
  delay: number | null; at: number; updated: number;
  /** paires [secondes à partir de `at`, distance en mètres sur le tracé] */
  k: number[];
}
export interface Alert {
  id: string; title: string; message: string; kind: string; severity: "bloquant" | "perturbe" | "info";
  lineIds: string[]; area: string; published: string | null; begin: string | null; end: string | null;
}
