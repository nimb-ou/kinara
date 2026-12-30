// The story of a trip as data: what has really happened, day by day, and where the names stand on the picture. Plain functions (test/tale.test.ts).
import { sun } from "../app/sun";
import { dayMs, daysBetween } from "../core/days";
import type { Network, Station, Train } from "../core/network";
import { metres, type P } from "../record/meter";
import type { Saved } from "../record/words";
import { seatOf } from "../trains/kinds";
import type { Spend } from "./money";
import type { Note } from "./notes";
import { isoNo, placed, type Plan, type Ride, type Stop } from "./plan";
import { isoOf, rideNow } from "./ride";

type Pt = { lat: number; lon: number };
export interface End extends Pt { code: string; name: string; local: string }
/** A train you were on. `km` null: no train of the timetable goes that way, so nobody knows. */
export interface Went { id: string; no: string; from: End | null; to: End | null; fromName: string; toName: string; dep: number; arr: number; km: number | null; /** stations it stopped at, with both ends */ halts: string[]; line: Pt[]; /** every coach of it was unreserved */ open: boolean }
/** `still`: you sleep there tonight as well, so its name is nobody's business. */
export interface Slept { name: string; at: Pt | null; still: boolean }
/** One day. The one without a date holds what was ticked off without any. */
export interface Told { iso: string; rides: Went[]; tracks: Saved[]; places: Stop[]; slept: Slept | null; /** still aboard at four in the morning */ onTrain: boolean; rs: number; notes: Note[] }
export interface Src { plan?: Plan; tracks: Saved[]; spent: Spend[]; notes: Note[]; net: Network; now: number }

const HOUR = 3600_000, short = (n: string) => n.replace(/^KSR /, "").replace(/ (Junction|Jn\.?|Central|Terminus|Sivagiri|Halt Station|Halt)$/i, "");
/** As it stands on a board: without "Junction", and the town where the station has a long name of its own. */
export function endOf(net: Network, s: Station | undefined): End | null {
  if (!s || s.lat === null || s.lon === null) return null;
  const p = net.placeOf[s.i], n = short(s.name), city = p?.isCity && (n.length > 18 || p.name === n);
  return { code: s.code, lat: s.lat, lon: s.lon, name: city ? p.name : n, local: ((city && p.local) || s.local).replace(/ (ജംഗ്ഷൻ|ജങ്ഷൻ|സെൻട്രൽ|ശിവഗിരി|ಜಂಕ್ಷನ್|சந்திப்பு)$/, "") };
}
/** The train you took, else one that goes the same way: for a ticket typed by hand, or a train that is no longer in the timetable. */
function runOf(net: Network, r: Ride): { t: Train; j: number; k: number } | null {
  const f = rideNow(net, r); if (f) return f;
  let best: { t: Train; j: number; k: number } | null = null; const len = (x: { t: Train; j: number; k: number }) => x.t.km[x.k] - x.t.km[x.j], code = (t: Train, i: number) => net.stations[t.st[i]].code;
  for (const t of net.trains) { let j = -1; for (let i = 0; i < t.st.length; i++) { if (code(t, i) === r.from) j = i; else if (j >= 0 && code(t, i) === r.to) { const x = { t, j, k: i }; if (!best || len(x) < len(best)) best = x; break; } } }
  return best;
}
export function wentBy(net: Network, s: Stop): Went {
  const r = s.ride!, f = runOf(net, r), at = (c: string, p: Pt | null, name: string) => endOf(net, net.stations.find((x) => x.code === c)) ?? (p ? { ...p, code: c, name: short(name), local: "" } : null), from = at(r.from, r.a, r.fromName), to = at(r.to, r.b, r.toName), line: Pt[] = [];
  if (f) { const g = f.t.geom, a = f.t.km[f.j] - 0.01, b = f.t.km[f.k] + 0.01; for (let i = 0; i < g.st.length; i++) { const x = net.stations[g.st[i]]; if (g.km[i] >= a && g.km[i] <= b && x.lat !== null && x.lon !== null) line.push({ lat: x.lat, lon: x.lon }); } }
  const told = f ? f.t.dist[f.k] - f.t.dist[f.j] : 0, km = f ? (told > 0 ? told : f.t.km[f.k] - f.t.km[f.j]) : null;
  return { id: s.id, no: r.no, from, to, fromName: r.fromName, toName: r.toName, dep: r.dep, arr: r.arr, km, halts: f ? [...f.t.st.slice(f.j, f.k + 1)].map((i) => net.stations[i].code) : [r.from, r.to], line: line.length > 1 ? line : from && to ? [from, to] : [], open: !!f && seatOf(f.t) === "open" && !r.seat };
}
/** A journey that was recorded while you were on that train, late or not: the same kilometres. */
const sameWay = (t: Saved, r: Went) => t.kind === "travel" && Math.min(t.ended, r.arr + 2 * HOUR) - Math.max(t.started, r.dep) > (t.ended - t.started) / 2;
const next = (iso: string, n = 1) => isoOf(dayMs(isoNo(iso) + n) + 12 * HOUR);

/** The days there is something to tell of: those of the plan as far as they are over, else the last ones with a track. A plan for tomorrow is not a memory. */
export function tell(x: Src): Told[] {
  const { plan, net, now } = x, today = isoOf(now), by = new Map<string, Told>(), day = (iso: string) => { let d = by.get(iso); if (!d) by.set(iso, (d = { iso, rides: [], tracks: [], places: [], slept: null, onTrain: false, rs: 0, notes: [] })); return d; };
  for (const d of plan?.days ?? []) for (const s of d.stops) {
    if (s.ride) { if (s.done || s.ride.arr <= now) { const w = wentBy(net, s), iso = isoOf(w.dep); day(iso).rides.push(w); if (w.arr >= dayMs(isoNo(iso) + 1) + 4 * HOUR) day(iso).onTrain = true; } continue; }
    if (s.bed && d.date) { for (let n = 0; n < s.bed.nights; n++) { const night = isoNo(d.date) + n; if (now < dayMs(night + 1) + 5 * HOUR) break; day(next(d.date, n)).slept ??= { name: s.name, at: placed(s) ? { lat: s.lat, lon: s.lon } : null, still: now < dayMs(isoNo(d.date) + s.bed.nights) + 12 * HOUR }; } continue; }
    if (s.done) day(d.date ?? "").places.push(s);
  }
  const dates = (plan?.days ?? []).flatMap((d) => (d.date ? [d.date] : [])), told = [...by.keys()].filter(Boolean).sort(), when = x.tracks.map((t) => isoOf(t.started)).sort();
  let lo = "", hi = "";
  if (told.length) { lo = [told[0], ...dates].sort()[0]; hi = [told.at(-1)!, ...dates.filter((d) => d <= today)].sort().at(-1)!; }
  else if (when.length) { hi = lo = when.at(-1)!; for (const d of when.reverse()) if (daysBetween(d, lo) <= 2) lo = d; }
  if (lo) { const inside = (iso: string) => iso >= lo && iso <= hi;
    for (const t of [...x.tracks].sort((a, b) => a.started - b.started)) { const iso = isoOf(t.started); if (inside(iso) && ![...by.values()].some((d) => d.rides.some((r) => sameWay(t, r)))) day(iso).tracks.push(t); }
    for (const s of x.spent) if (inside(s.day)) day(s.day).rs += s.rs;
    for (const n of [...x.notes].sort((a, b) => a.at - b.at)) if (inside(isoOf(n.at))) day(isoOf(n.at)).notes.push(n);
  }
  for (const d of by.values()) d.rides.sort((a, b) => a.dep - b.dep);
  return [...by.values()].sort((a, b) => (!a.iso ? 1 : !b.iso ? -1 : a.iso < b.iso ? -1 : 1));
}
/** Something was done that day: money and notes alone are no day of a story. */
export const full = (d: Told) => !!(d.rides.length || d.tracks.length || d.places.length || d.slept || d.onTrain);

/** Where you stood at the sea when the sun went down, if the recording proves it: a point within three minutes of it, not more than 500 m from the shore. */
export function sunsetOn(points: P[], shore: Pt[]): (Pt & { t: number }) | null {
  if (!points.length) return null;
  const mid = points[points.length >> 1], set = sun(new Date(mid[0]), mid[1], mid[2]).set.getTime(); let best = points[0]; for (const p of points) if (Math.abs(p[0] - set) < Math.abs(best[0] - set)) best = p;
  if (Math.abs(best[0] - set) > 3 * 60_000) return null; const at = { lat: best[1], lon: best[2], t: set };
  for (let i = 1; i < shore.length; i++) if (Math.min(shore[i - 1].lat, shore[i].lat) < at.lat + 0.01 && Math.max(shore[i - 1].lat, shore[i].lat) > at.lat - 0.01 && off(at, shore[i - 1], shore[i]) <= 500) return at;
  return null;
}
/** Metres from a point to a piece of line. */
function off(p: Pt, a: Pt, b: Pt) {
  const k = Math.cos(p.lat * Math.PI / 180), ax = (a.lon - p.lon) * k, ay = a.lat - p.lat, dx = (b.lon - a.lon) * k, dy = b.lat - a.lat, n = dx * dx + dy * dy, f = n ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / n)) : 0;
  return metres(p, { lat: a.lat + f * dy, lon: a.lon + (f * dx) / k });
}
/** A number painted on the coach: how much, and of what in two short lines. */
export interface Big { n: string; u: [string, string]; rail?: true }
const say = (km: number) => (km < 10 ? (Math.round(km * 10) / 10).toFixed(1).replace(/\.0$/, "") : Math.round(km).toLocaleString("en-IN"));
/** What was travelled, the largest first; the picture has room for the first few. */
export function numbers(days: Told[], sunsets: number): Big[] {
  const rides = days.flatMap((d) => d.rides), tracks = days.flatMap((d) => d.tracks), sum = (l: { km: number | null }[]) => l.reduce((k, x) => k + (x.km ?? 0), 0), of = (...k: Saved["kind"][]) => sum(tracks.filter((t) => k.includes(t.kind)));
  const out: Big[] = [], km = (v: number, u: string, rail?: true) => { if (v >= 0.1) out.push({ n: say(v), u: ["km", u], ...(rail ? { rail } : {}) }); }, count = (n: number, one: string, many: string, u: string) => { if (n) out.push({ n: String(n), u: [n === 1 ? one : many, u] }); };
  km(sum(rides), rides.length === 1 ? "by train" : `on ${rides.length} trains`, true); if (!out.length) count(rides.length, "train", "trains", "taken");
  km(of("walk", "run"), "on foot"); count(sunsets, "sunset", "sunsets", "at the sea"); count(days.filter((d) => d.slept || d.onTrain).length, "night", "nights", "away"); km(of("ride"), "ridden"); km(of("paddle"), "paddled"); km(of("travel"), "travelled");
  const seen = new Set(rides.flatMap((r) => r.halts)); if (seen.size > 2) count(seen.size, "station", "stations", "on the way");
  return out;
}
/** From where to where, when the trip has no name of its own. */
export function heading(days: Told[], track: (t: Saved) => string | null): string {
  const rides = days.flatMap((d) => d.rides), a = rides[0], name = (e: End | null, n: string) => e?.name ?? short(n);
  if (a) {
    const from = name(a.from, a.fromName), z = rides.at(-1)!, to = name(z.to, z.toName); if (from !== to) return `${from} to ${to}`;
    const far = rides.map((r) => r.to).filter((e) => e !== null).sort((p, q) => metres(q, a.from ?? q) - metres(p, a.from ?? p))[0]; return far && far.name !== from ? `${from} to ${far.name} and back` : from;
  }
  const t = days.flatMap((d) => d.tracks), p = days.flatMap((d) => d.places); return (t.length && track(t.reduce((a, b) => (b.km > a.km ? b : a)))) || (p.length === 1 ? p[0].name : "My journey");
}

/** A name to put on the map: its point, the size of its board, and how much it matters. */
export interface Tag { x: number; y: number; w: number; h: number; top: number }
export interface Box { x: number; y: number; w: number; h: number }
type V2 = readonly [number, number];
const over = (a: Box, b: Box, gap = 0) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
/** Where the post of a board meets it. */
export const post = (t: { x: number; y: number }, b: Box): V2 => [Math.max(b.x + 8, Math.min(b.x + b.w - 8, t.x)), Math.max(b.y + 8, Math.min(b.y + b.h - 8, t.y))];
const cross = (a: V2, b: V2, c: V2, d: V2) => { const s = (p: V2, q: V2, r: V2) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])); return s(a, b, c) !== s(a, b, d) && s(c, d, a) !== s(c, d, b); };
const through = (a: V2, b: V2, o: Box) => cross(a, b, [o.x, o.y], [o.x + o.w, o.y + o.h]) || cross(a, b, [o.x + o.w, o.y], [o.x, o.y + o.h]);
/** A board or its post stands in this box. */
export const meets = (t: { x: number; y: number }, b: Box, o: Box) => over(b, o, 8) || through([t.x, t.y], post(t, b), o);
/** A place for each board: near its point, off the lines, inside the window and never on another board, with posts that do not cross. What finds no room is left out, the least important first. */
export function settle(tags: Tag[], room: Box, busy: V2[], keep: Box[] = [], gap = 10): (Box | null)[] {
  type Spot = Box & { cost: number; end: V2 };
  const spots = tags.map((t) => { const out: Spot[] = [], near = busy.filter(([x, y]) => Math.hypot(x - t.x, y - t.y) > 26);
    for (const d of [30, 54, 84, 120, 165, 220]) for (const [sx, sy, turn] of [[1, 0, 0], [-1, 0, 0], [1, -0.7, 4], [-1, -0.7, 4], [1, 0.7, 4], [-1, 0.7, 4], [0, -1, 8], [0, 1, 8], [0.5, -1, 9], [-0.5, -1, 9], [0.5, 1, 9], [-0.5, 1, 9]]) {
      const b = { x: t.x + sx * d + (sx >= 0.6 ? 0 : sx <= -0.6 ? -t.w : ((sx - 1) * t.w) / 2), y: t.y + sy * d + (sy === 1 ? 0 : sy === -1 ? -t.h : ((sy - 1) * t.h) / 2), w: t.w, h: t.h }; if (b.x < room.x || b.y < room.y || b.x + b.w > room.x + room.w || b.y + b.h > room.y + room.h) continue;
      const end = post(t, b), n = Math.hypot(end[0] - t.x, end[1] - t.y) || 1; let cost = d + turn;
      for (const [x, y] of near) { if (x > b.x - 12 && x < b.x + b.w + 12 && y > b.y - 12 && y < b.y + b.h + 12) cost += 40; else { const f = ((x - t.x) * (end[0] - t.x) + (y - t.y) * (end[1] - t.y)) / n; if (f > 0 && f < n && Math.abs((x - t.x) * (end[1] - t.y) - (y - t.y) * (end[0] - t.x)) / n < 9) cost += 14; } }
      for (const o of tags) if (over(b, { x: o.x - 20, y: o.y - 20, w: 40, h: 40 })) cost += 600; for (const k of keep) if (over(b, k)) cost += 400; out.push({ ...b, cost, end });
    } return out; });
  const at: (Spot | null)[] = tags.map(() => null), order = tags.map((_, i) => i).sort((a, b) => tags[b].top - tags[a].top), p = (i: number): V2 => [tags[i].x, tags[i].y];
  for (let round = 0; round < 8; round++) for (const i of order) { let best = Infinity, to: Spot | null = null;
    for (const s of spots[i]) { let cost = s.cost; for (const j of order) { const o = at[j]; if (cost >= best) break; if (j === i || !o) continue; if (over(s, o, gap)) cost += 5000 + tags[j].top * 100; else { if (cross(p(i), s.end, p(j), o.end)) cost += 400; if (through(p(i), s.end, o) || through(p(j), o.end, s)) cost += 700; } } if (cost < best) { best = cost; to = s; } } at[i] = to; }
  for (const i of [...order].reverse()) if (at[i] && order.some((j) => j !== i && at[j] && (over(at[i]!, at[j]!, gap - 1) || through(p(i), at[i]!.end, at[j]!) || through(p(j), at[j]!.end, at[i]!)))) at[i] = null;
  return at.map((b) => (b ? { x: b.x, y: b.y, w: b.w, h: b.h } : null));
}
