// Whole outings from a station: an unreserved train there without a change, something worth seeing at the other end, and a train back the same day.
// For someone without a plan: the answer to "I have this afternoon, where could I go?". Everything is worked out on the phone.
import { sun } from "../app/sun";
import type { Spot } from "../app/types";
import { dayMs, minuteNo } from "../core/days";
import type { Network, Train } from "../core/network";
import { board, DAY } from "./plan";

export type Mode = "few" | "day" | "night";
export interface Leg { train: Train; /** halts in the train */ j: number; k: number; dep: number; arr: number }
export interface Way { by: "walk" | "road"; mins: number; km: number }
export interface Outing { spot: Spot; /** station you get on at, and off at */ from: number; to: number; way: Way; go: Leg; /** not for a night away */ back?: Leg; /** the last one of the day, when later than `back` */ last?: Leg; /** at the place, and time to leave it */ here: number; leave: number; sunset?: number; more: Spot[]; good: number }
export interface Wish { from: number[]; /** you can be on the platform by then */ at: number; mode: Mode; /** false: `at` is only the start of a later day */ today: boolean }

const REACH = 6, BUFFER = 5; // km from the station; minutes in hand on a platform
/** first train within, longest ride, least and usual stay, minutes; latest start on a later day */
const MODES = { few: { wait: 240, ride: 100, least: 90, stay: 130, until: 17 * 60 }, day: { wait: 300, ride: 190, least: 210, stay: 300, until: 11 * 60 + 30 }, night: { wait: 600, ride: 330, least: 0, stay: 0, until: 18 * 60 } } as const;
const R = Math.PI / 180;
const dist = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => 111.2 * Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos(a.lat * R));
/** From the straight distance: on foot up to 3 km of path, else by road. A guess, so not to the minute. */
export function wayFor(km: number): Way { const path = km * 1.3; return path <= 3 ? { by: "walk", km: path, mins: Math.max(2, Math.round(path * 12.8)) } : { by: "road", km: path, mins: Math.ceil(((path / 22) * 60) / 5) * 5 }; }
/** Alike enough that two of them in one list are one too many. */
/** One goes a long way for the sea or a fort, less so for one of the many temples. */
const PULL: Record<string, number> = { beach: 0.6, waterfall: 0.4, fort: 0.35, lighthouse: 0.3, kayak: 0.3, boat: 0.25, surf: 0.3, temple: -0.45, church: -0.45, mosque: -0.45 };
const sort = (c: string) => (["temple", "church", "mosque"].includes(c) ? "holy" : ["fort", "lighthouse", "museum", "sight", "viewpoint"].includes(c) ? "see" : c === "beach" ? "beach" : "do");

export function outings(net: Network, spots: Spot[], w: Wish, most = 24): Outing[] {
  const m = MODES[w.mode], day = Math.floor(w.at / DAY), until = w.today ? w.at + m.wait : day * DAY + m.until, late = day * DAY + DAY - 15;
  const home = w.from.map((s) => net.stations[s]).filter((s): s is typeof s & { lat: number; lon: number } => s.lat !== null && s.lon !== null); if (!home.length) return [];
  // trains out, by the station one gets off at
  const out = new Map<number, (Leg & { from: number })[]>();
  for (const s of w.from) for (const l of board(net, s, w.at, true, Math.max(1, until - w.at))) for (let k = l.j + 1; k < l.train.st.length; k++) {
    const a = l.train.arr[k]; if (a < 0) continue; const ride = a - l.train.dep[l.j]; if (ride > m.ride) break; if (ride < 8) continue;
    const to = l.train.st[k]; if (net.placeOf[to] === net.placeOf[s]) continue;
    const list = out.get(to) ?? out.set(to, []).get(to)!; if (list.length < 14) list.push({ train: l.train, j: l.j, k, dep: l.dep, arr: l.dep + ride, from: s });
  }
  const all: Outing[] = [], set = minuteNo(sun(new Date(dayMs(day) + 43_200_000), home[0].lat, home[0].lon).set.getTime());
  for (const [to, legs] of out) {
    const st = net.stations[to]; if (st.lat === null || st.lon === null) continue; const at = { lat: st.lat, lon: st.lon };
    const near = spots.flatMap((s) => { const d = dist(at, s); return d <= REACH && home.every((h) => dist(h, s) > 5) ? [{ s, d, g: (s.score ?? 0) + (PULL[s.cat] ?? 0) - (d / REACH) * 0.9 - (s.single ? 0.3 : 0) - (s.doubt ? 0.3 : 0) }] : []; }).sort((a, b) => b.g - a.g);
    if (!near.length) continue;
    const goals = new Set(w.from), home2: Leg[] = w.mode === "night" ? [] : board(net, to, day * DAY, true, DAY + 60).flatMap((l) => { for (let k = l.j + 1; k < l.train.st.length; k++) if (goals.has(l.train.st[k]) && l.train.arr[k] >= 0) return [{ train: l.train, j: l.j, k, dep: l.dep, arr: l.dep + l.train.arr[k] - l.train.dep[l.j] }]; return []; }).filter((l) => l.arr <= late + 60);
    if (w.mode !== "night" && !home2.length) continue;
    const kinds = new Map<string, number>();
    for (const { s, d, g } of near) {
      const kind = sort(s.cat), had = kinds.get(kind) ?? 0; if (had >= 2) continue; kinds.set(kind, had + 1);
      const way = wayFor(d), more = near.filter((x) => x.s !== s && dist(x.s, s) < 4).slice(0, 3).map((x) => x.s), sea = s.cat === "beach"; let best: Outing | null = null;
      for (const go of legs) {
        const here = go.arr + way.mins, ride = go.arr - go.dep;
        if (w.mode === "night") { if (here > day * DAY + 21 * 60 || here < w.at) continue; const good = g - (ride / m.ride) * 0.4 - (go.dep - w.at) / 1200 + (sea && here < set - 20 ? 0.4 : 0); if (!best || good > best.good) best = { spot: s, from: go.from, to, way, go, here, leave: here, sunset: here < set ? set : undefined, more, good }; continue; }
        const dusk = sea && set - here >= Math.min(m.least, 60) && set - here <= m.stay + 150, leave = dusk ? set + 15 : here + m.stay;
        const fits = home2.filter((b) => b.dep >= here + m.least + way.mins + BUFFER && b.train.i !== go.train.i), back = fits.find((b) => b.dep >= leave + way.mins + BUFFER) ?? fits.at(-1); if (!back) continue;
        const off = back.dep - way.mins - BUFFER, stay = off - here, rides = ride + back.arr - back.dep, last = fits.at(-1)!, full = dusk && off >= set;
        const good = g - Math.min(1.2, (rides / stay) * 0.8) + (full ? 0.6 : 0) - Math.max(0, stay - m.stay - 60) / 400 - (back.arr > day * DAY + 22 * 60 + 30 ? 0.3 : 0) - (w.today ? (go.dep - w.at) / 900 : 0);
        if (!best || good > best.good) best = { spot: s, from: go.from, to, way, go, back, last: last.dep > back.dep + 5 ? last : undefined, here, leave: off, sunset: set > here && set < off + 30 ? set : undefined, more, good };
      }
      if (best) all.push(best);
    }
  }
  // the best first, but each unlike those before it: another kind, another stretch of the line
  const res: Outing[] = [];
  while (res.length < most && all.length) {
    let b = -1, top = -Infinity;
    all.forEach((o, i) => { const v = o.good - res.slice(-5).reduce((n, r) => n + (sort(r.spot.cat) === sort(o.spot.cat) ? 0.35 : 0) + (dist(r.spot, o.spot) < 8 ? 0.8 : 0), 0); if (v > top) { top = v; b = i; } });
    const [o] = all.splice(b, 1); if (!res.some((r) => r.spot === o.spot || (r.to === o.to && res.length < 10) || (r.spot.name === o.spot.name && dist(r.spot, o.spot) < 3))) res.push(o);
  }
  return res;
}
