// Every listed place in the area, on the phone: about 136,000 rows from Overture Maps and OpenStreetMap
// (pipeline/places.py, checked by pipeline/sane.py), plus what the guides say about some of them.
import { computed } from "@preact/signals";
import { json, lazy } from "../app/data";
import { km } from "../app/location";
import { rail } from "../app/rail";
import type { Spot } from "../app/types";
import { slips } from "../core/fuzzy";
import { loadGuide, numberIs, towns, type Item, type Town } from "../guide/data";
import { findStations } from "../trains/search";
import { GROUPS } from "./cats";
import { loadSights, sights } from "./sights";
import { loadThings, things } from "./things";
type Raw = { cats: string[]; areas: string[]; rows: [name: string, cat: number, lat: number, lon: number, phone: string, web: string, area: number, score: number, hours: string][]; /** rows whose position is only the middle of a town */ rough: number[]; ok: Record<string, [string, string, string]>; okSeen: string; /** numbers of booking centres, each shared by many houses */ central: string[]; /** official lists of government liquor shops and toddy shops (pipeline/licensed.py), by row */ lic?: Record<string, [list: number, no: string, address: string]>; lists?: Licence[]; licSeen?: string };
export interface Licence { id: string; title: string; publisher: string; url: string; date: string }
interface Index { raw: Raw; low: string[]; cell: Map<number, number[]>; rough: Set<number>; central: Set<string> }
const G = 50; // grid cells per degree, about 2 km
const cellOf = (lat: number, lon: number) => Math.floor(lat * G) * 100_000 + Math.floor(lon * G);
export const loadPlaces = () => lazy<Index>("places", async () => {
  const raw = await json<Raw>("places.json.gz"), cell = new Map<number, number[]>(), low: string[] = new Array(raw.rows.length);
  raw.rows.forEach((r, i) => { const k = cellOf(r[2] / 1e5, r[3] / 1e5); const c = cell.get(k); if (c) c.push(i); else cell.set(k, [i]); low[i] = plain(r[0]); });
  return { raw, low, cell, rough: new Set(raw.rough), central: new Set(raw.central) };
});
export const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const spot = (x: Index, i: number): Spot => { const r = x.raw.rows[i]; return { name: r[0], cat: x.raw.cats[r[1]], lat: r[2] / 1e5, lon: r[3] / 1e5, phone: r[4] || undefined, web: r[5] || undefined, area: x.raw.areas[r[6]] || undefined, score: r[7] / 100, hours: r[8] || undefined, rough: x.rough.has(i) || undefined, ok: x.raw.ok[i], central: x.central.has(r[4]) || undefined, lic: licOf(x.raw, i) }; };
const licOf = (d: Raw, i: number) => { const l = d.lic?.[i]; return l ? { list: d.lists![l[0]].id, no: l[1], address: l[2] } : undefined; };
/** The official lists themselves: who publishes them and of what day they are. */
export const licences = async () => { const { raw } = await loadPlaces(); return { lists: raw.lists ?? [], seen: raw.licSeen ?? "" }; };
export interface Found { spot: Spot; km: number; /** why it is in the answer, when its name does not say it: "also Alleppey", "Public boat to Kottayam" */ note?: string }
const itemCat = (k: "stay" | "eat" | "drink" | "do" | "beaches", i: Item) => (k === "stay" ? (i.kind ?? "hotel") : k === "eat" ? "restaurant" : k === "drink" ? (i.kind === "beer" ? "bar" : (i.kind ?? "bar")) : k === "beaches" ? "beach" : doCat(i));
/** What the guides only call something to see, swim or walk at has a kind of its own in its name. */
const NAMED: [RegExp, string][] = [[/\b(museum|planetarium)\b/i, "museum"], [/\btemple\b/i, "temple"], [/\b(church|cathedral|basilica|shrine|palli)\b/i, "church"], [/\blighthouse\b/i, "lighthouse"], [/\bfort\b/i, "fort"], [/\bfalls\b/i, "waterfall"], [/\bbeach\b/i, "beach"], [/\b(sanctuary|bird)/i, "nature"], [/ayurved|kalari/i, "ayurveda"]];
const doCat = ({ kind = "see", name }: Item) => (["see", "craft", "walk", "swim"].includes(kind) || (kind === "boat" && / beach$/i.test(name)) ? NAMED.find(([r]) => r.test(name))?.[1] : undefined) ?? (({ see: "sight", craft: "sight", festival: "sight", food: "restaurant" } as Record<string, string>)[kind] ?? kind);
/** A guide entry as a place. Without a position of its own it stands at the town. */
export const fromGuide = (t: Town, k: "stay" | "eat" | "drink" | "do" | "beaches", i: Item): Spot => ({ name: i.name, cat: itemCat(k, i), lat: i.lat ?? t.lat, lon: i.lon ?? t.lon, phone: i.phone || undefined, web: i.web || undefined, area: t.name, text: i.text, price: i.price, good: i.good, watch: i.watch, src: i.src, town: t.id, hours: i.hours, score: i.doubt ? 1.2 : 2.2, band: i.band || undefined, num: (i.phone && numberIs(i)) || undefined, alt: i.alt, doubt: i.doubt ? true : undefined });
/** A name without its ending words and vowels: "Hotel Royal Park Alleppey" begins like "Royale Park". */
const bones = (s: string) => plain(s).replace(/\b(the|hotels?|resorts?|home ?stays?|house|by|and)\b/g, "").replace(/[aeiou ]/g, "").replace(/(.)\1+/g, "$1");
const alike = (a: string, b: string) => { const p = bones(a), q = bones(b); return Math.min(p.length, q.length) > 4 && (p.startsWith(q) || q.startsWith(p)); };
const same = (a: Spot, b: Spot) => { const p = plain(a.name), q = plain(b.name); return km(a, b) < 0.35 && (p === q || p.startsWith(q) || q.startsWith(p) || (km(a, b) < 0.15 && alike(p, q)) || (!!a.phone && a.phone === b.phone && !a.central && !b.central)); };
/** Beaches and sights: two maps may put them a little apart, and there are not two of one name side by side. */
const ONE = new Set(["beach", ...GROUPS.find((g) => g.id === "see")!.cats]);
/** Things to do that are about being at a place: where a sight stands, the sight says what it is. */
const SEEN = new Set(["walk", "village", "nature", "show", "swim"]);
const alikeSight = (a: Spot, b: Spot) => ONE.has(a.cat) && ONE.has(b.cat) && km(a, b) < 1.5 && (plain(a.name) === plain(b.name) || (km(a, b) < 0.7 && alike(a.name, b.name)));
/** Two entries of one name are one thing only when their kinds go together: a kayak school is not the toddy shop beside it. */
const KIN = [new Set([...ONE, ...SEEN]), new Set(["cycle", "scooter"]), new Set(["kayak", "boat"]), new Set(["yoga", "ayurveda", "show"])];
const kin = (a: string, b: string) => a === b || a === "town" || KIN.some((k) => k.has(a) && k.has(b));
/** What is sold there: two shops at one spot stay two. */
const TRADE = new Set(GROUPS.filter((g) => ["stay", "eat", "drink"].includes(g.id)).flatMap((g) => g.cats));
/** Words that many temples, churches and parks share. */
const COMMON = new Set("temple church beach devi siva shiva mahadeva krishna sreekrishna swamy swami bhagavathy bhagavathi saint mary marys joseph josephs george georges antony antonys sebastian sebastians thomas sacred heart catholic orthodox syrian latin forane our lady major new old juma masjid mosque museum park fort lighthouse light house subramanya subrahmanya ayyappa durga vishnu ganapathy ganapathi narasimha lord palace view point viewpoint garden gardens municipal children childrens syro malabar cathedral shrine chapel csi jacobite marthoma mar thoma sastha dharma dharmasastha bhadrakali kali maha lakshmi narayana kerala india town".split(" "));
const words = (s: Spot) => plain(s.name).split(" ").filter((w) => w.length > 2 && !["the", "and", "sree", "sri", "shri"].includes(w));
/** At one spot, and every word of the shorter name is in the longer: "Guruvayur Temple", "Guruvayur Sri Krishna Temple"; a word may be the end of another: "Devi", "Sreedevi". */
const within = (a: Spot, b: Spot) => {
  if (TRADE.has(a.cat) || TRADE.has(b.cat) || !kin(a.cat, b.cat)) return false;
  const d = km(a, b), spot = d <= (a.cat === "beach" && b.cat === "beach" ? 0.7 : 0.08); if (!spot && (a.cat !== b.cat || !ONE.has(a.cat) || d > 0.32)) return false;
  const [p, q] = [words(a), words(b)].sort((x, y) => x.length - y.length), part = (v: string, w: string) => v.startsWith(w) || (w.length > 3 && v.endsWith(w)), miss = p.filter((w) => !q.some((v) => part(v, w) || part(w, v))).length;
  if (q.length - p.length > 3) return false;
  return spot ? p.length > 1 && (miss === 0 || (miss === 1 && p.length > 3)) : miss === 0 && p.some((w) => !COMMON.has(w)); // not at one spot: it takes a name of its own, "Padmanabhaswamy", not only "Devi Temple"
};
const isSame = (a: Spot, b: Spot) => same(a, b) || alikeSight(a, b) || within(a, b);
/** Places by small squares of the map, to find the one that is meant without comparing them all. */
class Near { private m = new Map<number, number[]>(); constructor(readonly list: Spot[] = []) { list.forEach((s, i) => this.put(s, i)); }
  private put(s: Spot, i: number) { const k = cellOf(s.lat, s.lon), c = this.m.get(k); if (c) c.push(i); else this.m.set(k, [i]); }
  add(s: Spot) { this.put(s, this.list.length); this.list.push(s); }
  find(s: Spot, fits: (had: Spot) => boolean = () => true) { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const i of this.m.get(cellOf(s.lat + a / G, s.lon + b / G)) ?? []) if (isSame(this.list[i], s) && fits(this.list[i])) return i; return -1; } }
/** Every place with something written about it, once: what the guides mention, joined with the sights. */
export const told = computed<Near>(() => {
  const out = new Near();
  for (const t of towns.value) for (const k of ["stay", "eat", "drink", "do", "beaches"] as const) for (const i of t[k] ?? []) if (i.lat && i.lon) { const s = fromGuide(t, k, i), j = out.find(s, (h) => kin(h.cat, s.cat)), had = out.list[j]; if (!had || !(ONE.has(s.cat) || (had.cat === s.cat && km(had, s) < 0.1) || (had.name === s.name && km(had, s) < 0.05))) out.add(s); } // one beach in two guides is one beach
  for (const s of things.value) { const j = out.find(s, (g) => kin(g.cat, s.cat) || (ONE.has(g.cat) && !TRADE.has(s.cat) && plain(g.name) === plain(s.name))), g = out.list[j]; if (!g || g.cat === "town") out.add(s); else out.list[j] = { ...s, ...Object.fromEntries(Object.entries(g).filter(([, v]) => v !== undefined)), cat: g.cat === "sight" ? s.cat : g.cat, price: s.price ?? g.price, phone: s.phone ?? g.phone, rents: s.rents, score: 2.4, doubt: undefined } as Spot; }
  for (const s of sights.value) { const j = out.find(s, (g) => !g.id && (ONE.has(g.cat) || SEEN.has(g.cat)) && (plain(g.name) === plain(s.name) || (g.cat === "beach") === (s.cat === "beach"))); if (j < 0) out.add(s); else { const g = out.list[j], own = ONE.has(g.cat) && g.cat !== "sight" && g.cat !== s.cat; out.list[j] = { ...g, cat: own ? g.cat : s.cat, word: own ? undefined : s.word, local: s.local, fame: s.fame, wiki: g.text ? undefined : s.wiki, text: g.text ?? s.text, id: s.id, big: s.big, score: Math.max(g.score ?? 0, s.score ?? 0) + 0.3 }; } }
  return out;
});
const written = () => Promise.all([loadGuide(), loadSights(), loadThings()].map((p) => p.catch(() => {})));
export type Box = [south: number, west: number, north: number, east: number];
/** Places of some kinds inside a box, each once: a written entry takes the phone and the rest from its bare listing. */
export async function collect(cats: Iterable<string>, box: Box, inside: (s: { lat: number; lon: number }) => boolean, /** only those on the official list */ ok = false): Promise<Spot[]> {
  const [x] = await Promise.all([loadPlaces(), written()]), names = new Set(cats), want = new Set([...names].map((c) => x.raw.cats.indexOf(c)).filter((c) => c >= 0)), [s, w, n, e] = box;
  const t = new Near(told.value.list.filter((p) => names.has(p.cat) && p.lat >= s && p.lat <= n && p.lon >= w && p.lon <= e && inside(p))), out = [...t.list], seen = new Set<number>();
  for (let a = Math.floor(s * G); a <= Math.floor(n * G); a++) for (let b = Math.floor(w * G); b <= Math.floor(e * G); b++) for (const i of x.cell.get(a * 100_000 + b) ?? []) {
    const r = x.raw.rows[i]; if (!want.has(r[1]) || (ok && !x.raw.ok[i])) continue; const p = { lat: r[2] / 1e5, lon: r[3] / 1e5 }; if (p.lat < s || p.lat > n || p.lon < w || p.lon > e || !inside(p)) continue;
    const l = spot(x, i), j = t.find(l); if (j < 0) { out.push(l); continue; }
    if (seen.has(j)) continue; seen.add(j); const g = t.list[j]; out[j] = { ...g, phone: l.ok ? l.phone : (g.phone ?? l.phone), web: g.web ?? l.web, hours: g.hours ?? l.hours, rough: l.rough, ok: l.ok, lic: l.lic, central: l.central, single: undefined };
  }
  return ok ? out.filter((p) => p.ok) : out;
}
export const boxAround = (at: { lat: number; lon: number }, r: number): Box => { const a = r / 111, b = r / (111 * Math.cos((at.lat * Math.PI) / 180)); return [at.lat - a, at.lon - b, at.lat + a, at.lon + b]; };
/** Places of some kinds around a point, nearest first; those without an exact position count as 1.5 km further. */
export async function near(at: { lat: number; lon: number }, o: { cats: string[]; km: number; limit: number; by?: "near" | "best"; ok?: boolean }): Promise<Found[]> {
  const out = (await collect(o.cats, boxAround(at, o.km), (p) => km(at, p) <= o.km, o.ok)).map((s) => ({ spot: s, km: km(at, s) }));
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
  for (const s of told.value.list) { const r = fit(plain(s.name)); if (r < 9) out.push({ f: { spot: s, km: d(s) }, r: r - 0.8 + Math.min(2, d(s) / 200) }); }
  const x = await loadPlaces().catch(() => null);
  if (x) for (let i = 0; i < x.low.length; i++) { if (!x.low[i].includes(ws[0])) continue; const r = fit(x.low[i]); if (r >= 9) continue; const s = spot(x, i); if (r < 3 || out.length < 4000) out.push({ f: { spot: s, km: d(s) }, r: r - (s.score ?? 0) * 0.4 + Math.min(4, d(s) / 45) }); }
  out.sort((a, b) => a.r - b.r);
  const res: Found[] = []; for (const { f } of out) { if (res.length >= limit) break; if (!res.some((g) => g.spot.cat !== "town" && f.spot.cat !== "town" && g.spot.cat !== "rail" && f.spot.cat !== "rail" && same(g.spot, f.spot))) res.push(f); }
  return res;
}
/** The full record behind a page address (position and name). */
export async function lookup(lat: number, lon: number, name: string): Promise<Spot | null> {
  await written(); const at = { lat, lon, name, cat: "" };
  const g = told.value.list.find((s) => s.name === name && km(s, at) < 0.05);
  const t = towns.value.flatMap((t) => (["stay", "eat", "drink", "do", "beaches"] as const).flatMap((k) => (t[k] ?? []).filter((i) => i.name === name && km(at, { lat: i.lat ?? t.lat, lon: i.lon ?? t.lon }) < 0.05).map((i) => fromGuide(t, k, i))))[0];
  const x = await loadPlaces().catch(() => null); let l: Spot | null = null, exact = false;
  if (x) for (const [a, b] of [[0, 0], [0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [-1, -1], [1, -1], [-1, 1]]) for (const i of x.cell.get(cellOf(lat + a / G, lon + b / G)) ?? []) { const s = spot(x, i), own = s.name === name && km(s, at) < 0.05; if (own ? !exact || (!l?.lic && s.lic) : !exact && same(s, at as Spot)) { l = s; exact = own; } }
  const w = g ?? t; return w ? { ...w, phone: l?.ok ? l.phone : (w.phone ?? l?.phone), num: l?.ok ? undefined : w.num, web: w.web ?? l?.web, hours: w.hours ?? l?.hours, rough: l?.rough, ok: l?.ok, lic: l?.lic } : l;
}
