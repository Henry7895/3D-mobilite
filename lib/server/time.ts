const make = (timeZone: string) => new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
let fmt = make("Europe/Paris");
export const setTimeZone = (tz?: string) => { if (tz) fmt = make(tz); };
/** Heure de Paris : jour AAAAMMJJ, secondes depuis minuit, jour de semaine (0 = lundi) */
export function paris(epochMs: number) {
  const p = Object.fromEntries(fmt.formatToParts(epochMs).map((x) => [x.type, x.value]));
  const ymd = +`${p.year}${p.month}${p.day}`;
  return { ymd, sec: +p.hour * 3600 + +p.minute * 60 + +p.second, weekday: (new Date(Date.UTC(+p.year, +p.month - 1, +p.day)).getUTCDay() + 6) % 7 };
}
