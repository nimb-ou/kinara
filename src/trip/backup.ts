// Everything you made, as one file and back again: for safety, and to move from Safari into the iPhone app or to a new phone.
// Reading never takes anything away: what is already here stays, what is missing is added. A file is checked entry by entry.
import { big } from "../app/store";
import { spotKey } from "../app/types";
import type { P } from "../record/meter";
import { open, tracks } from "../record/rec";
import { KINDS as WAYS, type Saved as Track } from "../record/words";
import { calls, type Called } from "./calls";
import { KINDS, type Spend } from "./money";
import { budget, spent } from "./moneyview";
import { notes, type Note } from "./notes";
import type { Plan, Stop } from "./plan";
import { planOn, plans } from "./plans";
import { saved, type Saved } from "./saved";

export interface Things { saved: Saved[]; plans: Plan[]; notes: Note[]; money: Spend[]; calls: Called[]; tracks: Track[]; budget: number; planOn: string }
export interface Points { points: P[]; pauses: [number, number | null][] }
export interface Copy { app: "kinara"; v: 1; made: number; things: Things; points: Record<string, Points> }
type Any = Record<string, unknown>;
const text = (x: unknown): x is string => typeof x === "string", num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const id = (x: unknown): x is string => text(x) && /^[\w-]{3,60}$/.test(x);
const place = (x: Any) => text(x.name) && num(x.lat) && num(x.lon) && Math.abs(x.lat) <= 90 && Math.abs(x.lon) <= 180;
const list = <T,>(x: unknown, ok: (e: Any) => boolean, fix: (e: any) => T = (e) => e): T[] => (Array.isArray(x) ? x.filter((e) => e && typeof e === "object" && ok(e as Any)).map(fix) : []);
/** A web address or a number from a file is used only when it is one. */
const spot = <T extends { web?: string; phone?: string }>(s: T): T => ({ ...s, web: text(s.web) && /^https?:\/\//.test(s.web) ? s.web : undefined, phone: text(s.phone) && /^\+?\d{3,15}$/.test(s.phone) ? s.phone : undefined });
const stopOk = (s: Any) => id(s.id) && text(s.name);
const pt = (x: unknown) => { const p = x as Any | null; return p && typeof p === "object" && num(p.lat) && num(p.lon) ? { lat: p.lat, lon: p.lon } : null; };
/** A train, a bed or a time of a stop only counts when it is whole. */
const stop = (s: Any): Stop => { const { ride: r, bed: b, at, note, remind, ...rest } = s as any, o = { ...rest } as Stop;
  if (text(at) && /^\d\d:\d\d$/.test(at)) o.at = at; if (text(note)) o.note = note; if (remind === false) o.remind = false;
  if (r && typeof r === "object" && [r.no, r.name, r.from, r.to, r.fromName, r.toName].every(text) && num(r.dep) && num(r.arr) && r.arr > r.dep && r.arr - r.dep < 6 * 86_400_000) o.ride = { no: r.no, name: r.name, from: r.from, to: r.to, fromName: r.fromName, toName: r.toName, dep: r.dep, arr: r.arr, a: pt(r.a), b: pt(r.b), ...(text(r.coach) ? { coach: r.coach } : {}), ...(text(r.seat) ? { seat: r.seat } : {}), ...(text(r.pnr) && /^\d{6,12}$/.test(r.pnr) ? { pnr: r.pnr } : {}), ...(r.wake === false ? { wake: false } : {}), ...(r.own === true ? { own: true } : {}) };
  if (b && typeof b === "object" && num(b.nights) && b.nights >= 1 && b.nights <= 60) o.bed = { nights: Math.floor(b.nights), ...(text(b.phone) && /^\+?\d{3,15}$/.test(b.phone) ? { phone: b.phone } : {}) };
  return o; };

/** What a file holds, or null when it is not one of ours. */
export function readCopy(json: string): Copy | null {
  let c: Any; try { c = JSON.parse(json); } catch { return null; }
  if (!c || typeof c !== "object" || c.app !== "kinara" || c.v !== 1 || !c.things || typeof c.things !== "object") return null;
  const t = c.things as Any, pts = (c.points && typeof c.points === "object" ? c.points : {}) as Record<string, Any>, points: Record<string, Points> = {};
  const things: Things = {
    saved: list<Saved>(t.saved, (e) => place(e) && text(e.cat) && num(e.at), spot),
    plans: list<Plan>(t.plans, (e) => id(e.id) && text(e.name) && num(e.at) && Array.isArray(e.days), (p: Plan) => ({ ...p, days: list(p.days, (d) => id(d.id), (d) => ({ ...d, stops: list<Stop>(d.stops, stopOk, stop) })) })).filter((p) => p.days.length),
    notes: list<Note>(t.notes, (e) => id(e.id) && num(e.at) && text(e.text)),
    money: list<Spend>(t.money, (e) => id(e.id) && num(e.at) && text(e.day) && /^\d{4}-\d\d-\d\d$/.test(e.day) && num(e.rs) && e.rs > 0 && KINDS.some((k) => k[0] === e.kind)),
    calls: list<Called>(t.calls, (e) => text(e.key) && text(e.name) && text(e.path) && e.path.startsWith("place/") && num(e.t)),
    tracks: list<Track>(t.tracks, (e) => id(e.id) && text(e.name) && text(e.kind) && Object.hasOwn(WAYS, e.kind) && num(e.started) && num(e.ended) && num(e.km) && num(e.secs)),
    budget: num(t.budget) && t.budget > 0 ? t.budget : 0, planOn: id(t.planOn) ? t.planOn : "",
  };
  for (const { id: k } of things.tracks) { const f = Object.hasOwn(pts, k) ? pts[k] : null; if (!f) continue;
    points[k] = { points: (Array.isArray(f.points) ? f.points : []).filter((p) => Array.isArray(p) && p.length >= 4 && p.slice(0, 4).every(num)) as P[], pauses: (Array.isArray(f.pauses) ? f.pauses : []).filter((p) => Array.isArray(p) && num(p[0])) as Points["pauses"] }; }
  return { app: "kinara", v: 1, made: num(c.made) ? c.made : 0, things, points };
}
/** Mine with what only theirs has, newest first. The order of plans stays. */
const join = <T,>(mine: T[], theirs: T[], key: (x: T) => string, when?: (x: T) => number) => {
  const have = new Set(mine.map(key)), more = theirs.filter((x) => !have.has(key(x)) && have.add(key(x))), all = [...mine, ...more];
  return { all: when ? all.sort((a, b) => when(b) - when(a)) : all, more };
};
export function merge(mine: Things, theirs: Things) {
  const s = join(mine.saved, theirs.saved, spotKey, (x) => x.at), p = join(mine.plans, theirs.plans, (x) => x.id), n = join(mine.notes, theirs.notes, (x) => x.id, (x) => x.at), m = join(mine.money, theirs.money, (x) => x.id, (x) => x.at),
    c = join(mine.calls, theirs.calls, (x) => x.key, (x) => x.t), t = join(mine.tracks, theirs.tracks, (x) => x.id, (x) => x.started);
  return { all: { saved: s.all, plans: p.all, notes: n.all, money: m.all, calls: c.all, tracks: t.all, budget: mine.budget || theirs.budget, planOn: mine.planOn || theirs.planOn } as Things,
    more: { saved: s.more.length, plans: p.more.length, notes: n.more.length, money: m.more.length, tracks: t.more.length }, tracks: t.more };
}
export const mine = (): Things => ({ saved: saved.value, plans: plans.value, notes: notes.value, money: spent.value, calls: calls.value, tracks: tracks.value, budget: budget.value, planOn: planOn.value });
export type Counts = ReturnType<typeof merge>["more"];
export const counts = (t: Things): Counts => ({ saved: t.saved.length, plans: t.plans.filter((p) => p.days.some((d) => d.stops.length)).length, notes: t.notes.length, money: t.money.length, tracks: t.tracks.length });
/** The whole file, with every point of every recording. */
export async function makeCopy(): Promise<string> {
  const things = mine(), points: Copy["points"] = {};
  for (const t of things.tracks) { const f = await open(t.id).catch(() => null); if (f) points[t.id] = { points: f.points, pauses: f.pauses }; }
  return JSON.stringify({ app: "kinara", v: 1, made: Date.now(), things, points } satisfies Copy);
}
/** Adds what is missing here. Recordings first get their points, so that none shows up empty. */
export async function bringIn(c: Copy): Promise<Counts> {
  const m = merge(mine(), c.things);
  for (const t of m.tracks) await big.put(`track/${t.id}`, { info: t, points: c.points[t.id]?.points ?? [], pauses: c.points[t.id]?.pauses ?? [] });
  const a = merge(mine(), c.things).all; // read again: something may have been written down in between
  saved.value = a.saved; plans.value = a.plans; notes.value = a.notes; spent.value = a.money; calls.value = a.calls; tracks.value = a.tracks; budget.value = a.budget; planOn.value = a.planOn;
  return m.more;
}
