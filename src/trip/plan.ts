// The plan as data: days with stops in order. Everything that can go wrong is a plain function here (test/trip.test.ts).
import { dayNo } from "../core/days";
type Pt = { lat: number; lon: number };
/** A train you take: chosen in the timetable, or a ticket you have. `dep` and `arr` in ms, as they were when it was added; ride.ts looks them up again. */
export interface Ride { no: string; name: string; from: string; to: string; fromName: string; toName: string; dep: number; arr: number; a: Pt | null; b: Pt | null; coach?: string; seat?: string; pnr?: string; /** false: no alarm before the station */ wake?: boolean; /** not in the timetable: the times are the ones you typed */ own?: boolean }
/** Where you sleep: from the app's lists or your own. */
export interface Bed { nights: number; phone?: string }
export interface Stop { id: string; name: string; cat?: string; lat?: number; lon?: number; /** guide town id */ town?: string; done?: boolean; /** "10:30" */ at?: string; note?: string; /** false: no reminders */ remind?: boolean; ride?: Ride; bed?: Bed }
export interface Day { id: string; date?: string; stops: Stop[] }
export interface Plan { id: string; name: string; at: number; days: Day[] }
export const placed = (s: Stop): s is Stop & Pt => s.lat !== undefined && s.lon !== undefined;
/** Where you have to be for it, and where you are after it: a train takes you from one place to another. */
export const goTo = (s: Stop): Pt | null => (s.ride ? s.ride.a : placed(s) ? { lat: s.lat, lon: s.lon } : null);
export const after = (s: Stop): Pt | null => (s.ride ? s.ride.b : placed(s) ? { lat: s.lat, lon: s.lon } : null);
const rad = Math.PI / 180;
export function straight(a: Pt, b: Pt) {
  const x = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.sqrt(x));
}
/** A rough time from a straight distance: on foot when close, else by road, which is about 1.35 times longer and slow near towns. */
export function rough(km: number): { by: "walk" | "road"; mins: number } {
  if (km < 1.6) return { by: "walk", mins: Math.max(1, (km * 1.3 * 60) / 4.7) };
  const road = km * 1.35, m = (road / (road < 15 ? 22 : road < 70 ? 32 : 42)) * 60, to = m < 60 ? 5 : m < 150 ? 15 : 30;
  return { by: "road", mins: Math.round(m / to) * to }; // a guess, so not to the minute
}
/** Every stop in order with its number, its day and how far it is from the stop with a position before it. */
export function lay(p: Plan) {
  const out: { stop: Stop; day: number; at: number; n: number; km: number | null; /** where you come from */ was: (Pt & { name: string }) | null }[] = [];
  let last: (Pt & { name: string }) | null = null, n = 0;
  p.days.forEach((d, day) => {
    const bed = d.date ? bedFor(p, isoNo(d.date) - 1) : null; if (bed && placed(bed)) last = { lat: bed.lat, lon: bed.lon, name: bed.name }; // a day begins where you slept
    d.stops.forEach((stop, at) => {
      const to = goTo(stop), then = after(stop);
      out.push({ stop, day, at, n: stop.ride ? 0 : ++n, km: to && last ? straight(last, to) : null, was: last });
      if (then) last = { ...then, name: stop.ride ? stop.ride.toName : stop.name };
    });
  });
  return out;
}
/** A date as a day's number. */
export const isoNo = (iso: string) => dayNo(Date.parse(`${iso}T12:00:00+05:30`));
/** Where you sleep in the night after this day. */
export function bedFor(p: Plan, night: number): Stop | null {
  for (const d of p.days) if (d.date) for (const s of d.stops) if (s.bed) { const n = night - isoNo(d.date); if (n >= 0 && n < s.bed.nights) return s; }
  return null;
}
const swapDays = (p: Plan, days: Day[]): Plan => ({ ...p, days });
/** Put a stop at a place in a day. `at` counts the day's stops without the moved one. */
export function moveTo(p: Plan, id: string, day: number, at: number): Plan {
  const s = p.days.flatMap((d) => d.stops).find((x) => x.id === id);
  if (!s || !p.days[day]) return p;
  return swapDays(p, p.days.map((d, i) => {
    const rest = d.stops.filter((x) => x.id !== id);
    if (i !== day) return rest.length === d.stops.length ? d : { ...d, stops: rest };
    const k = Math.max(0, Math.min(rest.length, at));
    return { ...d, stops: [...rest.slice(0, k), s, ...rest.slice(k)] };
  }));
}
/** One step up or down; past the end of a day it goes on into the next one. */
export function step(p: Plan, id: string, dir: -1 | 1): Plan {
  const day = p.days.findIndex((d) => d.stops.some((x) => x.id === id));
  if (day < 0) return p;
  const at = p.days[day].stops.findIndex((x) => x.id === id), to = at + dir;
  if (to >= 0 && to < p.days[day].stops.length) return moveTo(p, id, day, to);
  const next = p.days[day + dir];
  return next ? moveTo(p, id, day + dir, dir > 0 ? 0 : next.stops.length) : p;
}
export const dropStop = (p: Plan, id: string): Plan => swapDays(p, p.days.map((d) => ({ ...d, stops: d.stops.filter((x) => x.id !== id) })));
export const pathKm = (s: Pt[]) => s.reduce((k, x, i) => (i ? k + straight(s[i - 1], x) : 0), 0);

/** The shortest way through a day, keeping its first stop as the start. Stops without a position stay behind the stop they followed. */
export function shortest(stops: Stop[]): Stop[] {
  if (stops.some((s) => s.ride || s.at)) return stops; // a day with times has its order
  const lead: Stop[] = [], groups: { head: Stop & Pt; tail: Stop[] }[] = [];
  for (const s of stops) if (placed(s)) groups.push({ head: s, tail: [] }); else (groups.at(-1)?.tail ?? lead).push(s);
  if (groups.length < 3) return stops;
  const pts = groups.map((g) => g.head), order = pts.length <= 10 ? exact(pts) : good(pts);
  // never trade the given order for one that is not shorter
  if (pathKm(order.map((i) => pts[i])) > pathKm(pts) - 1e-6) return stops;
  return [...lead, ...order.flatMap((i) => [groups[i].head, ...groups[i].tail])];
}
function exact(p: Pt[]): number[] {
  const n = p.length, D = p.map((a) => p.map((b) => straight(a, b))), full = 1 << (n - 1);
  const best = Array.from({ length: full }, () => new Float64Array(n - 1).fill(Infinity)), from = Array.from({ length: full }, () => new Int8Array(n - 1).fill(-1));
  for (let j = 0; j < n - 1; j++) best[1 << j][j] = D[0][j + 1];
  for (let m = 1; m < full; m++) for (let j = 0; j < n - 1; j++) if (m & (1 << j)) for (let k = 0; k < n - 1; k++) if (!(m & (1 << k))) {
    const v = best[m][j] + D[j + 1][k + 1], q = m | (1 << k);
    if (v < best[q][k]) { best[q][k] = v; from[q][k] = j; }
  }
  let m = full - 1, j = best[m].indexOf(Math.min(...best[m]));
  const out: number[] = [];
  while (j >= 0) { out.push(j + 1); const k = from[m][j]; m &= ~(1 << j); j = k; }
  return [0, ...out.reverse()];
}
function good(p: Pt[]): number[] {
  const left = new Set(p.map((_, i) => i)); left.delete(0);
  let o = [0];
  while (left.size) { const a = p[o[o.length - 1]]; const k = [...left].reduce((x, y) => (straight(a, p[y]) < straight(a, p[x]) ? y : x)); left.delete(k); o.push(k); }
  for (let again = true; again; ) {
    again = false;
    for (let i = 1; i < o.length - 1; i++) for (let k = i + 1; k < o.length; k++) {
      const t = [...o.slice(0, i), ...o.slice(i, k + 1).reverse(), ...o.slice(k + 1)];
      if (pathKm(t.map((x) => p[x])) < pathKm(o.map((x) => p[x])) - 1e-9) { o = t; again = true; }
    }
  }
  return o;
}
/** The first stop not ticked off; from today on when the days have dates. */
export function nextStop(p: Plan | undefined, today: string): Stop | null {
  if (!p) return null;
  const open = p.days.filter((d) => !d.date || d.date >= today).flatMap((d) => d.stops).filter((s) => !s.done);
  return open[0] ?? null;
}
export function planText(p: Plan, day: (iso: string) => string, dist: (km: number) => string): string {
  const all = lay(p), out = [p.name];
  p.days.forEach((d, i) => {
    out.push("", `Day ${i + 1}${d.date ? `, ${day(d.date)}` : ""}`);
    const mine = all.filter((x) => x.day === i);
    if (!mine.length) out.push("Nothing planned");
    for (const x of mine) if (x.stop.ride) { const r = x.stop.ride, t = (ms: number) => new Date(ms + 19_800_000).toISOString().slice(11, 16); out.push(`${t(r.dep)} train ${r.no}, ${r.fromName} to ${r.toName}, arrives ${t(r.arr)}${r.coach || r.seat ? `, seat ${[r.coach, r.seat].filter(Boolean).join(" ")}` : ""}`); } else out.push(`${x.n}. ${x.stop.at ? `${x.stop.at} ` : ""}${x.stop.name}${x.stop.bed ? `, ${x.stop.bed.nights === 1 ? "one night" : `${x.stop.bed.nights} nights`}${x.stop.bed.phone ? `, phone ${x.stop.bed.phone}` : ""}` : ""}${x.km !== null ? ` (${dist(x.km)} from the last, straight line)` : ""}${placed(x.stop) ? ` ${x.stop.lat.toFixed(5)}, ${x.stop.lon.toFixed(5)}` : ""}`);
  });
  return out.join("\n");
}
