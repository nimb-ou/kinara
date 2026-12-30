// Things to do, bikes to hire and festivals (content/act.json and content/rent.json, built by pipeline/things.py).
import { signal } from "@preact/signals";
import { json, lazy } from "../app/data";
import type { Spot } from "../app/types";
import { isoDay } from "../core/days";
import { towns } from "../guide/data";
interface Row { name: string; cat: string; town: string; lat: number; lon: number; text?: string; phone?: string[]; web?: string; price?: string; priced?: string; src: string[]; date: string; rough?: boolean; book?: "call" | "online" | "go"; length?: string; best?: string; months?: number[]; rents?: string[]; address?: string; hours?: string; papers?: string; station?: string }
export interface Festival { name: string; /** a town of the guide, or empty */ id: string; town: string; /** YYYY-MM-DD; missing where the days are not fixed yet */ from?: string; to?: string; /** the same days each year, MM-DD */ every?: [string, string]; /** its last day is not announced */ open?: boolean; text: string; rule: string; src: string[]; date: string }
export interface Rule { t: string; text: string; src: string[]; date: string }
export const things = signal<Spot[]>([]), festivals = signal<Festival[]>([]), rideRules = signal<Rule[]>([]);
export const loadThings = () => lazy("things", async () => {
  const d = await json<{ seen: string; do: Row[]; hire: Row[]; events: Festival[]; rules: Rule[] }>("things.json.gz"), area = (id: string) => towns.value.find((t) => t.id === id)?.name;
  festivals.value = d.events; rideRules.value = d.rules;
  return (things.value = [...d.do, ...d.hire].map((r) => ({ name: r.name, cat: r.cat, lat: r.lat, lon: r.lon, text: r.text, phone: r.phone?.[0], phone2: r.phone?.[1], web: r.web, price: r.price, priced: r.priced, src: r.src[0], town: r.town, area: r.address ?? area(r.town), rough: r.rough || undefined, book: r.book, length: r.length, best: r.best, months: r.months, rents: r.rents, hours: r.hours, papers: r.papers, asof: r.date, score: 2.1 })));
});
export interface Dated { f: Festival; from: string; to: string }
/** Its next days from `day` (YYYY-MM-DD) on, those that run now included; null when over or not fixed. */
export function nextOf(f: Festival, day: string): Dated | null {
  if (f.every) { const [a, b] = f.every, y = +day.slice(0, 4); for (const k of [y - 1, y, y + 1]) { const from = `${k}-${a}`, to = `${b < a ? k + 1 : k}-${b}`; if (to >= day) return { f, from, to }; } }
  const to = f.to || (f.open && f.from ? isoDay(new Date(Date.parse(f.from) + 60 * 86_400_000)) : f.from); // where no last day is announced: two months
  return f.from && to! >= day ? { f, from: f.from, to: to! } : null;
}
/** Festivals with fixed days from a day on, the next first. */
export const soon = (day: string, until = "9999") => festivals.value.map((f) => nextOf(f, day)).filter((d): d is Dated => !!d && d.from <= until).sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** [10, 11, 12, 1, 2] is "October to February". */
export function season(m: number[]): string {
  const has = new Set(m), first = m.filter((x) => !has.has(((x + 10) % 12) + 1)); if (!first.length) return "";
  return first.map((a) => { let b = a; while (has.has((b % 12) + 1)) b = (b % 12) + 1; return a === b ? MONTH[a - 1] : `${MONTH[a - 1]} to ${MONTH[b - 1]}`; }).join(", ");
}
