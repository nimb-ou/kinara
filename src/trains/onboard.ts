// Where along its line a train is, from GPS fixes that may be rare, rough or missing, and what that means for the
// stops ahead. Plain functions: minutes are counted from 00:00 of the day the train left its first station.
import { dayNo } from "../core/days";
import type { Network, Train } from "../core/network";
import { runsOn } from "./plan";

export interface Pos { lat: number; lon: number }
/** Drawn line of a train with the distance along it at each point. It follows stations, so the real track may be kilometres away. */
export interface Line { lat: Float64Array; lon: Float64Array; km: Float32Array }
export function lineOf(net: Network, t: Train): Line {
  const n = t.geom.st.length, l: Line = { lat: new Float64Array(n), lon: new Float64Array(n), km: t.geom.km };
  t.geom.st.forEach((s, i) => { l.lat[i] = net.stations[s].lat!; l.lon[i] = net.stations[s].lon!; });
  return l;
}
const RAD = Math.PI / 180, KM = 111.2;
export interface On { km: number; /** straight distance from the drawn line */ off: number }
/**
 * Nearest point on the line. `near` is where the train should be about now: where a line passes the same place twice
 * (a train that reverses, a loop) it decides which time this is.
 */
export function onLine(l: Line, p: Pos, near: number | null): On | null {
  const cx = Math.cos(p.lat * RAD) * KM;
  let best: On | null = null, cost = Infinity;
  for (let i = 0; i + 1 < l.lat.length; i++) {
    const ax = (l.lon[i] - p.lon) * cx, ay = (l.lat[i] - p.lat) * KM, dx = (l.lon[i + 1] - l.lon[i]) * cx, dy = (l.lat[i + 1] - l.lat[i]) * KM, len2 = dx * dx + dy * dy;
    const f = len2 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / len2)) : 0, off = Math.hypot(ax + f * dx, ay + f * dy), km = l.km[i] + f * (l.km[i + 1] - l.km[i]);
    const c = off + (near === null ? 0 : Math.min(6, Math.abs(km - near) * 0.03));
    if (c < cost) { cost = c; best = { km, off }; }
  }
  return best;
}
/** How far from the drawn line still counts as being on this train. */
export const FAR = 9;

/** When the timetable has the train at a distance along its line. At a halt: the time it leaves. */
export function timeAt(t: Train, km: number): number {
  const n = t.st.length;
  if (km <= t.km[0]) return t.dep[0];
  for (let j = 1; j < n; j++) if (km < t.km[j]) {
    const a = t.km[j - 1], w = t.km[j] - a;
    return t.dep[j - 1] + (w > 0 ? (km - a) / w : 1) * (t.arr[j] - t.dep[j - 1]);
  }
  return t.arr[n - 1];
}
/** Where the timetable has the train at a time. */
export function kmAt(t: Train, m: number): number {
  const n = t.st.length;
  if (m <= t.dep[0]) return t.km[0];
  for (let j = 1; j < n; j++) {
    if (m < t.arr[j]) { const w = t.arr[j] - t.dep[j - 1]; return t.km[j - 1] + (w > 0 ? (m - t.dep[j - 1]) / w : 1) * (t.km[j] - t.km[j - 1]); }
    if (j < n - 1 && m <= t.dep[j]) return t.km[j];
  }
  return t.km[n - 1];
}

/** What is remembered between fixes. */
export interface Track { km: number; /** clock time of the fix, ms */ t: number; /** minutes behind the timetable, negative = early */ late: number; speed: number | null; /** a few recent fixes, for speed */ trail: { t: number; km: number; lat: number; lon: number }[] }
export interface Fixed extends Pos { t: number; acc: number; speed: number | null }
const NEAR_STOP = 0.7; // km from a station's point that counts as standing in it

/** Take in a fix. Null when it does not fit this train (rough, old, or far from the line). `start`: 00:00 of day 1, ms. */
export function track(t: Train, l: Line, start: number, before: Track | null, f: Fixed, boarded = -1): Track | null {
  if (f.acc > 3000 || (before && f.t <= before.t)) return before;
  const m = (f.t - start) / 60_000, gap = before ? (f.t - before.t) / 60_000 : 0;
  // where to expect it: carried on from the last known place, else by the timetable
  const near = before ? kmAt(t, m - before.late) : kmAt(t, m);
  let p = onLine(l, f, near);
  if (!p || p.off > FAR + f.acc / 1000) return null;
  // a small step back is GPS noise or a bend in the real track, not a train going backwards
  if (before && p.km < before.km && before.km - p.km < 0.6 + f.acc / 1000 && gap < 30) p = { ...p, km: before.km };
  const trail = [...(before?.trail ?? []).filter((x) => f.t - x.t < 180_000), { t: f.t, km: p.km, lat: f.lat, lon: f.lon }].slice(-40);
  const old = trail.find((x) => f.t - x.t >= 20_000 && f.t - x.t <= 180_000) ?? null;
  let speed = f.speed !== null && f.speed >= 0 ? f.speed * 3.6 : null;
  if (speed === null && old) speed = straight(old, f) / ((f.t - old.t) / 3_600_000);
  return { km: p.km, t: f.t, late: lateAt(t, p.km, m, boarded), speed: speed === null ? null : Math.min(170, speed), trail };
}
const straight = (a: Pos, b: Pos) => Math.hypot((a.lat - b.lat) * KM, (a.lon - b.lon) * Math.cos(a.lat * RAD) * KM);

/**
 * Minutes behind (or ahead of) the timetable at a distance along the line. Standing in a station before it is due out is not late,
 * and at the station you got on (`boarded`) you may be waiting for it: that is not early.
 */
export function lateAt(t: Train, km: number, m: number, boarded = -1): number {
  const j = haltAt(t, km);
  if (j >= 0) {
    const arr = j === 0 ? -Infinity : t.arr[j], dep = j === t.st.length - 1 ? Infinity : t.dep[j];
    if (m < arr) return j === boarded ? 0 : m - arr;
    if (m <= dep) return j === t.st.length - 1 ? m - arr : 0;
    return m - dep;
  }
  return m - timeAt(t, km);
}
/** The halt the train is standing at, or -1. */
export function haltAt(t: Train, km: number): number {
  let best = -1, d = NEAR_STOP;
  for (let j = 0; j < t.st.length; j++) { const x = Math.abs(t.km[j] - km); if (x <= d) { d = x; best = j; } }
  return best;
}

export interface Ahead { j: number; km: number; /** expected arrival, minutes from 00:00 of day 1 */ eta: number; due: number }
export interface Now { km: number; /** halt it stands at, or -1 */ at: number; next: number; late: number; speed: number | null; ahead: Ahead[]; /** gps: a fix from the last two minutes · carried: from an older fix · timetable: no fix at all */ from: "gps" | "carried" | "timetable"; age: number; over: boolean }
/** The state to show at a moment. Between fixes the train is carried forward at the timetable's pace, keeping its delay. */
export function nowOn(t: Train, start: number, k: Track | null, ms: number, boarded = -1): Now {
  const m = (ms - start) / 60_000, age = k ? Math.max(0, (ms - k.t) / 60_000) : Infinity, fresh = age < 2, end = t.st.length - 1;
  let km: number, late: number;
  if (!k) { late = 0; km = kmAt(t, m); }
  else if (fresh) { km = k.km; late = lateAt(t, km, m, boarded); }
  else { late = k.late; km = Math.max(k.km, kmAt(t, m - late)); }
  const at = haltAt(t, km);
  let next = t.st.length;
  for (let j = 0; j <= end; j++) if (j > at && t.km[j] > km + (at >= 0 ? -1 : 0)) { next = j; break; }
  const ahead: Ahead[] = [];
  // it makes up no time on the way, but never leaves a station before it is due
  let clock = at >= 0 ? Math.max(m, at < end ? t.dep[at] : m) : m, from = at >= 0 ? t.km[at] : km, sched = at >= 0 && at < end ? t.dep[at] : timeAt(t, km);
  for (let j = next; j <= end; j++) {
    const eta = Math.max(m, clock + (t.arr[j] - sched));
    ahead.push({ j, km: Math.max(0, t.km[j] - Math.max(km, from)), eta, due: t.arr[j] });
    if (j < end) { sched = t.dep[j]; clock = Math.max(t.dep[j], eta + Math.min(2, t.dep[j] - t.arr[j])); }
  }
  return { km, at, next, late: Math.round(late), speed: fresh ? k!.speed : null, ahead, from: !k ? "timetable" : fresh ? "gps" : "carried", age, over: at === end || next > end };
}

/** Where it last got further, and when. Less than 2.5 km since then is standing, or walking. */
export interface Still { km: number; t: number }
export const stillAt = (was: Still | undefined, k: Track): Still => (was && Math.abs(k.km - was.km) < 2.5 ? was : { km: k.km, t: k.t });
/**
 * The halt where you seem to have got off, or -1. At the stop you named and at the last one at once, elsewhere after ten minutes
 * without getting further. Where you got on you wait for it to leave: there only an hour past its time.
 */
export function gotOffAt(t: Train, s: Now, r: { start: number; from: number; to: number; still?: Still }, ms: number): number {
  if (s.from !== "gps" || (s.speed ?? 0) > 12) return -1;
  let j = 0; for (let i = 1; i < t.st.length; i++) if (Math.abs(t.km[i] - s.km) < Math.abs(t.km[j] - s.km)) j = i;
  const stood = r.still ? ms - r.still.t : 0;
  if (j === r.from) return stood >= 3_600_000 && ms - r.start - t.dep[j] * 60_000 >= 3_600_000 ? j : -1;
  if (s.at >= 0 && (s.at === r.to || s.at === t.st.length - 1)) return s.at;
  return stood >= 600_000 ? j : -1;
}

/** A run you could be on now, or still be waiting for: it has left halt `from` by its timetable and is not four hours behind it. */
export function underWay(all: Train[], l: Line, ms: number, p: Pos | null, from = 0): number | null {
  const start = runOf(all, l, ms, p, from), d = dayNo(start), t = all.find((x) => d >= x.since && d <= x.until) ?? all[0], m = (ms - start) / 60_000;
  const dep = t.dep[Math.min(Math.max(0, from), t.st.length - 2)], on = p ? onLine(l, p, null) : null, due = on && on.off <= FAR ? Math.max(dep, timeAt(t, on.km)) : dep;
  return m >= dep && m - due < 240 ? start : null;
}

/** India is always +05:30. Midnight in India, in ms, of the day `days` after the one holding `ms`. */
export const midnight = (ms: number, days = 0) => (Math.floor((ms + 19_800_000) / 86_400_000) + days) * 86_400_000 - 19_800_000;

/**
 * Which run of a train you are on: the 00:00 (ms) of the day it left its first station. With a position, the run whose timetable
 * is closest to it; without, the run that leaves halt `from` closest to now. Only days it runs, when those are known.
 * `all`: the train's timetables, two when its times change on a day; they share their stops and their line.
 */
export function runOf(all: Train[], l: Line, ms: number, p: Pos | null, from = 0): number {
  const on = p ? onLine(l, p, null) : null, sure = on && on.off <= FAR;
  let best = midnight(ms), cost = Infinity;
  for (const t of all) for (let d = -Math.floor(t.arr[t.st.length - 1] / 1440) - 1; d <= 1; d++) {
    const start = midnight(ms, d), m = (ms - start) / 60_000;
    if (!runsOn(t, dayNo(start))) continue;
    // hours late is possible but rare: beyond four it counts three times
    const cost1 = (due: number) => (m - due > 240 ? 240 + (m - due - 240) * 3 : Math.abs(m - due));
    let c = cost1(sure ? timeAt(t, on.km) : t.dep[Math.min(from, t.st.length - 2)]);
    if (sure) c = Math.min(c, cost1(t.dep[Math.min(from, t.st.length - 2)]) + 1);
    if (m < 0) c += 60; // trains are late far more often than a day early
    if (c < cost) { cost = c; best = start; }
  }
  return best;
}
