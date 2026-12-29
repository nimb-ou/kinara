// The coast as one line, and what can be looked for in the guides. Plain functions (test/trip.test.ts).
import type { Item, Town } from "./data";
import { straight } from "../trip/plan";
type Pt = { lat: number; lon: number };
export interface StripStop { t: Town; /** straight km from the stop above */ km: number | null; /** off the line: km from the nearest stop on it */ aside?: number }
/** Towns north to south. One that would send the line far inland and back hangs off its nearest stop instead. */
export function strip(towns: Town[]): StripStop[] {
  const all = [...towns].sort((a, b) => b.lat - a.lat), off = new Set<Town>();
  for (let i = 1; i < all.length - 1; i++) {
    const prev = all.slice(0, i).findLast((t) => !off.has(t))!, detour = straight(prev, all[i]) + straight(all[i], all[i + 1]) - straight(prev, all[i + 1]);
    if (detour > 60) off.add(all[i]);
  }
  const main = all.filter((t) => !off.has(t));
  const out: StripStop[] = main.map((t, i) => ({ t, km: i ? straight(main[i - 1], t) : null }));
  for (const t of off) { const near = main.reduce((a, b) => (straight(t, b) < straight(t, a) ? b : a)); out.splice(out.findIndex((s) => s.t === near) + 1, 0, { t, km: null, aside: straight(t, near) }); }
  return out;
}
/** Where you are on the line: after which stop (index in `stops`), and the nearest town. Null when you are not near it. */
export function onStrip(stops: StripStop[], at: Pt, within = 40): { after: number; near: Town; km: number } | null {
  if (!stops.length) return null;
  const near = stops.reduce((a, b) => (straight(at, b.t) < straight(at, a.t) ? b : a)).t, d = straight(at, near);
  if (d > within) return null;
  const main = stops.map((s, i) => ({ s, i })).filter((x) => x.s.aside === undefined);
  const above = main.filter((x) => x.s.t.lat >= at.lat).at(-1);
  if (stops.find((s) => s.t === near)?.aside !== undefined) return { after: stops.findIndex((s) => s.t === near), near, km: d };
  let after = above ? above.i : -1;
  while (above && stops[after + 1]?.aside !== undefined) after++; // below its side towns too
  return { after, near, km: d };
}
const KEYS = ["do", "eat", "drink", "stay", "beaches"] as const;
export type Key = (typeof KEYS)[number];
export interface Want { id: string; t: string; icon?: string }
const has = (kinds: string[]) => (t: Town) => t.do.filter((d) => kinds.includes(d.kind ?? "")).map((d) => d.name);
const WANTS: (Want & { of: (t: Town) => string[] })[] = [
  { id: "swim", t: "Beach to swim at", icon: "person-simple-swim", of: (t) => (t.beaches ?? []).filter((b) => b.swim === "ok").map((b) => b.name) },
  { id: "beach", t: "Beach", icon: "island", of: (t) => (t.beaches ?? []).map((b) => b.name) },
  { id: "back", t: "Backwater", icon: "sailboat", of: (t) => t.known_for.filter((k) => WATER.test(k)).concat(WATER.test(t.about + t.tagline) ? [t.tagline] : []).slice(0, 1) },
  { id: "kayak", t: "Kayak", icon: "boat", of: has(["kayak"]) }, { id: "surf", t: "Surf", icon: "waves", of: has(["surf"]) }, { id: "cycle", t: "Cycle", icon: "bicycle", of: (t) => has(["cycle"])(t).concat(t.known_for.filter((k) => /cycl/i.test(k))) },
  { id: "boat", t: "Boat trip", icon: "sailboat", of: has(["boat"]) }, { id: "dive", t: "Dive", icon: "fish", of: has(["dive"]) }, { id: "yoga", t: "Yoga", icon: "person-simple-tai-chi", of: has(["yoga"]) }, { id: "walk", t: "Walk", icon: "person-simple-walk", of: has(["walk"]) },
  { id: "toddy", t: "Toddy shop", icon: "jar", of: (t) => (t.drink ?? []).filter((d) => d.kind === "toddy").map((d) => d.name) },
  { id: "low", t: "Stay under ₹1,200", icon: "bed", of: (t) => t.stay.filter((s) => s.band === "low").map((s) => s.name) },
];
const WATER = /backwater|kayal|lagoon|lake/i;
/** Only the wishes some guide can answer. */
export const wants = (towns: Town[]): Want[] => WANTS.filter((w) => { const n = towns.filter((t) => w.of(t).length).length; return n > 0 && n < towns.length; });
export const answers = (t: Town, id: string) => WANTS.find((w) => w.id === id)?.of(t) ?? [];

export const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
export interface Hit { t: Town; key?: Key; item?: Item; r: number }
/** Words as they begin, in any order: "surf var" finds surfing in Varkala. Towns first, then entries by name, then by what is said about them. */
export function search(towns: Town[], q: string, limit = 40): Hit[] {
  const ws = plain(q).split(" ").filter(Boolean), out: Hit[] = [];
  if (!ws.length) return out;
  const all = (s: string) => { const p = ` ${plain(s)}`; return ws.every((w) => p.includes(` ${w}`)); };
  for (const t of towns) {
    if (all(t.name)) out.push({ t, r: 0 }); else if (all([t.name, t.tagline, ...t.known_for].join(" "))) out.push({ t, r: 2 });
    for (const key of KEYS) for (const item of t[key] ?? []) { const r = all(item.name) ? 1 : all(`${item.name} ${t.name} ${item.kind ?? ""}`) ? 1.5 : all(`${item.name} ${item.kind ?? ""} ${item.text ?? ""} ${t.name}`) ? 3 : 9; if (r < 9) out.push({ t, key, item, r }); }
  }
  return out.sort((a, b) => a.r - b.r).slice(0, limit);
}
/** The writers' notes as a reader should see them: rupee signs, and no names of our own files. */
export const said = (s = "") => s.replace(/\bINR\s?(?=\d)/g, "₹").replace(/\bRs\.?\s?(?=\d)/g, "₹").replace(/\b(the )?candidate (data|listings?|list|directory|files?)\b/g, "open map listings");
export const link = (src?: string) => (src && /^https?:\/\//.test(src) ? src : null);
export const host = (url: string) => url.replace(/^https?:\/\/(www\.)?/, "").split("/")[0];
