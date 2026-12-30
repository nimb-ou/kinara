// Every listed place in the area, on the phone: about 136,000 rows from Overture Maps and OpenStreetMap
// (pipeline/places.py, checked by pipeline/sane.py), plus what the guides say about some of them.
import { json, lazy } from "../app/data";
import { km } from "../app/location";
import { rail } from "../app/rail";
import type { Spot } from "../app/types";
import { slips } from "../core/fuzzy";
import { loadGuide, towns, type Item, type Town } from "../guide/data";
import { findStations } from "../trains/search";
type Raw = { cats: string[]; areas: string[]; rows: [name: string, cat: number, lat: number, lon: number, phone: string, web: string, area: number, score: number, hours: string][]; /** rows whose position is only the middle of a town */ rough: number[]; ok: Record<string, [string, string, string]>; okSeen: string; /** numbers of booking centres, each shared by many houses */ central: string[] };
interface Index { raw: Raw; low: string[]; cell: Map<number, number[]>; rough: Set<number>; central: Set<string> }
const G = 50; // grid cells per degree, about 2 km
const cellOf = (lat: number, lon: number) => Math.floor(lat * G) * 100_000 + Math.floor(lon * G);
export const loadPlaces = () => lazy<Index>("places", async () => {
  const raw = await json<Raw>("places.json.gz"), cell = new Map<number, number[]>(), low: string[] = new Array(raw.rows.length);
  raw.rows.forEach((r, i) => { const k = cellOf(r[2] / 1e5, r[3] / 1e5); const c = cell.get(k); if (c) c.push(i); else cell.set(k, [i]); low[i] = plain(r[0]); });
  return { raw, low, cell, rough: new Set(raw.rough), central: new Set(raw.central) };
});
export const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const spot = (x: Index, i: number): Spot => { const r = x.raw.rows[i]; return { name: r[0], cat: x.raw.cats[r[1]], lat: r[2] / 1e5, lon: r[3] / 1e5, phone: r[4] || undefined, web: r[5] || undefined, area: x.raw.areas[r[6]] || undefined, score: r[7] / 100, hours: r[8] || undefined, rough: x.rough.has(i) || undefined, ok: x.raw.ok[i], central: x.central.has(r[4]) || undefined }; };
export interface Found { spot: Spot; km: number; /** why it is in the answer, when its name does not say it: "also Alleppey", "Public boat to Kottayam" */ note?: string }
const itemCat = (k: "stay" | "eat" | "drink" | "do" | "beaches", i: Item) => (k === "stay" ? (i.kind ?? "hotel") : k === "eat" ? "restaurant" : k === "drink" ? (i.kind === "beer" ? "bar" : (i.kind ?? "bar")) : k === "beaches" ? "beach" : ({ see: "sight", craft: "sight", festival: "sight", food: "restaurant" } as Record<string, string>)[i.kind ?? ""] ?? i.kind ?? "sight");
/** A guide entry as a place. Without a position of its own it stands at the town. */
export const fromGuide = (t: Town, k: "stay" | "eat" | "drink" | "do" | "beaches", i: Item): Spot => ({ name: i.name, cat: itemCat(k, i), lat: i.lat ?? t.lat, lon: i.lon ?? t.lon, phone: i.phone || undefined, web: i.web || undefined, area: t.name, text: i.text, price: i.price, good: i.good, watch: i.watch, src: i.src, town: t.id, hours: i.hours, score: 2.2, band: i.band });
/** Everything the guides mention, as places. */
export function guideSpots(): Spot[] {
  const out: Spot[] = [];
  for (const t of towns.value) for (const k of ["stay", "eat", "drink", "do", "beaches"] as const) for (const i of t[k] ?? []) if (i.lat && i.lon) out.push(fromGuide(t, k, i));
  return out;
}
/** A name without its ending words and vowels: "Hotel Royal Park Alleppey" begins like "Royale Park". */
const bones = (s: string) => plain(s).replace(/\b(the|hotels?|resorts?|home ?stays?|house|by|and)\b/g, "").replace(/[aeiou ]/g, "").replace(/(.)\1+/g, "$1");
const alike = (a: string, b: string) => { const p = bones(a), q = bones(b); return Math.min(p.length, q.length) > 4 && (p.startsWith(q) || q.startsWith(p)); };
const same = (a: Spot, b: Spot) => { const p = plain(a.name), q = plain(b.name); return km(a, b) < 0.35 && (p === q || p.startsWith(q) || q.startsWith(p) || (km(a, b) < 0.15 && alike(p, q)) || (!!a.phone && a.phone === b.phone && !a.central && !b.central)); };
/** Places of some kinds around a point, nearest first; those without an exact position count as 1.5 km further. Guide entries replace the bare listing of the same place. */
export async function near(at: { lat: number; lon: number }, o: { cats: string[]; km: number; limit: number; by?: "near" | "best"; /** only those on the official list */ ok?: boolean }): Promise<Found[]> {
  const [x] = await Promise.all([loadPlaces(), loadGuide().catch(() => {})]);
  const want = new Set(o.cats.map((c) => x.raw.cats.indexOf(c)).filter((c) => c >= 0)), names = new Set(o.cats), dLat = o.km / 111, dLon = o.km / (111 * Math.cos((at.lat * Math.PI) / 180)), out: Found[] = [];
  for (let a = Math.floor((at.lat - dLat) * G); a <= Math.floor((at.lat + dLat) * G); a++) for (let b = Math.floor((at.lon - dLon) * G); b <= Math.floor((at.lon + dLon) * G); b++) for (const i of x.cell.get(a * 100_000 + b) ?? []) {
    const r = x.raw.rows[i]; if (!want.has(r[1]) || (o.ok && !x.raw.ok[i])) continue;
    const d = km(at, { lat: r[2] / 1e5, lon: r[3] / 1e5 }); if (d <= o.km) out.push({ spot: spot(x, i), km: d });
  }
  const told = guideSpots().filter((s) => names.has(s.cat)).map((s) => ({ spot: s, km: km(at, s) })).filter((f) => f.km <= o.km);
  for (const t of told) { const j = out.findIndex((f) => same(f.spot, t.spot)); if (j >= 0) { const l = out[j].spot; out[j] = { ...t, spot: { ...t.spot, phone: l.ok ? l.phone : (t.spot.phone ?? l.phone), web: t.spot.web ?? l.web, rough: l.rough, ok: l.ok } }; } else if (!o.ok) out.push(t); }
  const rank = (f: Found) => (o.by === "best" ? f.km / 6 - (f.spot.score ?? 0) + (f.spot.rough ? 0.4 : 0) : f.km + (f.spot.rough ? 1.5 : 0));
  return out.sort((p, q) => rank(p) - rank(q)).slice(0, o.limit);
}
/** How many places of a kind are close, for "12 stays within 3 km". */
export async function countNear(at: { lat: number; lon: number }, cats: string[], within: number) { return (await near(at, { cats, km: within, limit: 9999 })).length; }
/** Names of towns that people still say though the map and the guide print another. */
const SAID: Record<string, string[]> = { alappuzha: ["Alleppey"], kozhikode: ["Calicut"], kannur: ["Cannanore"], thalassery: ["Tellicherry"], vadakara: ["Badagara"], kollam: ["Quilon"], trivandrum: ["Trivandrum"], thrissur: ["Trichur"], palakkad: ["Palghat"], mangaluru: ["Mangalore"], ernakulam: ["Kochi", "Cochin"], "fort-kochi": ["Fort Cochin", "Cochin", "Kochi"], kanyakumari: ["Cape Comorin", "Kanniyakumari"], kodungallur: ["Cranganore"], anchuthengu: ["Anjengo"] };
/** Find by name: towns, stations, then places; close and well-listed ones first. Old names and a slip of the finger still find a town or station. Also understands "9.60, 76.29". */
export async function find(q: string, at: { lat: number; lon: number } | null, limit = 30): Promise<Found[]> {
  const m = q.match(/(-?\d{1,2}\.\d+)[,\s]+(\d{2,3}\.\d+)/);
  if (m) { const s = { name: `${m[1]}, ${m[2]}`, cat: "pin", lat: +m[1], lon: +m[2] }; return [{ spot: s, km: at ? km(at, s) : 0 }]; }
  const k = plain(q); if (k.length < 2) return [];
  const ws = k.split(" "), out: { f: Found; r: number }[] = [], d = (s: { lat: number; lon: number }) => (at ? km(at, s) : 0);
  const fit = (n: string) => (n === k ? 0 : n.startsWith(k) ? 1 : ws.every((w) => n.startsWith(w) || n.includes(` ${w}`)) ? 2 : ws.every((w) => n.includes(w)) ? 3.4 : 9);
  const also = (via?: string) => (via ? `also ${via}` : undefined);
  const town = (t: Town, r: number, note?: string) => out.push({ f: { spot: { name: t.name, cat: "town", lat: t.lat, lon: t.lon, town: t.id, text: t.tagline }, km: d(t), note }, r: r - 3 });
  const best = (l: string[], f: (n: string) => number) => l.reduce<[number, string?]>((a, n) => { const r = f(plain(n)); return r < a[0] ? [r, n] : a; }, [Infinity]);
  for (const t of towns.value) { const own = fit(plain(t.name)), [r, via] = best(SAID[t.id] ?? [], fit), [f, famous] = best(t.known_for, fit); if (own < 9 && own <= r) town(t, own); else if (r < 9) town(t, r + 0.1, also(via)); else if (f < 3) town(t, f + 1.6, famous); }
  const sure = out.some((o) => o.r < 0); // a town of that very name: then nothing that only sounds like it
  if (!sure) for (const t of towns.value) { const own = best(t.name.split(/ and |[()]/), (n) => slips(k, n))[0], [r, via] = best(SAID[t.id] ?? [], (n) => slips(k, n)); if (Math.min(own, r) < Infinity) town(t, 1.5 + Math.min(own, r) / 2, r < own ? also(via) : undefined); }
  if (rail.value) for (const { st: s, via } of findStations(rail.value, [], q, 60)) if (s.lat !== null && s.lon !== null) { const r = s.code.toLowerCase() === k ? 0 : Math.min(fit(plain(s.name)), via ? fit(plain(via)) + 0.1 : 9, sure ? 6 : 2.4), p = { lat: s.lat, lon: s.lon }; out.push({ f: { spot: { name: s.name, cat: "rail", ...p, area: s.code }, km: d(p), note: via && !plain(s.name).includes(plain(via)) ? also(via) : undefined }, r: r - 1.2 - Math.min(1, s.halts / 80) + Math.min(2, d(p) / 700) }); }
  const told = guideSpots(); for (const s of told) { const r = fit(plain(s.name)); if (r < 9) out.push({ f: { spot: s, km: d(s) }, r: r - 0.8 + Math.min(2, d(s) / 200) }); }
  const x = await loadPlaces().catch(() => null);
  if (x) for (let i = 0; i < x.low.length; i++) { if (!x.low[i].includes(ws[0])) continue; const r = fit(x.low[i]); if (r >= 9) continue; const s = spot(x, i); if (r < 3 || out.length < 4000) out.push({ f: { spot: s, km: d(s) }, r: r - (s.score ?? 0) * 0.4 + Math.min(4, d(s) / 45) }); }
  out.sort((a, b) => a.r - b.r);
  const res: Found[] = []; for (const { f } of out) { if (res.length >= limit) break; if (!res.some((g) => g.spot.cat !== "town" && f.spot.cat !== "town" && g.spot.cat !== "rail" && f.spot.cat !== "rail" && same(g.spot, f.spot))) res.push(f); }
  return res;
}
/** The full record behind a page address (position and name). */
export async function lookup(lat: number, lon: number, name: string): Promise<Spot | null> {
  await loadGuide().catch(() => {}); const at = { lat, lon, name, cat: "" };
  const g = guideSpots().find((s) => s.name === name && km(s, at) < 0.05);
  const t = towns.value.flatMap((t) => (["stay", "eat", "drink", "do", "beaches"] as const).flatMap((k) => (t[k] ?? []).filter((i) => i.name === name && km(at, { lat: i.lat ?? t.lat, lon: i.lon ?? t.lon }) < 0.05).map((i) => fromGuide(t, k, i))))[0];
  const x = await loadPlaces().catch(() => null); let l: Spot | null = null;
  if (x) for (const [a, b] of [[0, 0], [0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [-1, -1], [1, -1], [-1, 1]]) for (const i of x.cell.get(cellOf(lat + a / G, lon + b / G)) ?? []) { const s = spot(x, i); if ((s.name === name && km(s, at) < 0.05) || same(s, at as Spot)) { l = s; if (s.name === name) break; } }
  const w = g ?? t; return w ? { ...w, phone: l?.ok ? l.phone : (w.phone ?? l?.phone), web: w.web ?? l?.web, hours: w.hours ?? l?.hours, rough: l?.rough, ok: l?.ok } : l;
}
