// Journeys over the timetable, from a place, day and time: to one place (plan) or to everywhere (reach), and what leaves
// a station next (board). Times are minutes since Monday 29 December 1969, 00:00 in India (core/days.ts), so they carry the date too.
// One list of every hop between two halts, in order of departure, is walked once per question (connection scan).
import type { Network, Train } from "../core/network";
import { seatOf, type Seat } from "./kinds";

export const DAY = 1440;
export const CHANGE = 10; // least minutes to change trains at the same station
const RIDES = 6; // up to 5 changes
const INF = 0x3fffffff;

export interface Ride { train: Train; /** halts in the train */ from: number; to: number; dep: number; arr: number }
export interface Change { /** station got off at, and station the next train leaves from */ at: number; to: number; wait: number; tight: boolean }
export interface Journey { rides: Ride[]; changes: Change[]; dep: number; arr: number }
export interface Ask { from: number; at: number; unreserved: boolean; /** arrive no later than this */ latest?: number }

interface Index {
  n: number; nS: number; nT: number;
  train: Uint16Array; hop: Uint16Array; ds: Uint16Array; as: Uint16Array; off: Uint8Array; dur: Uint16Array;
  first: Int32Array; // first hop leaving at or after each minute of the day
  days: Uint8Array; since: Int32Array; until: Int32Array; seat: Seat[]; open: Uint8Array;
  sib: [station: number, minutes: number][][]; // other stations of the same city
  twin: Int32Array; // trains printed under two numbers share the lowest index
  maxOff: number;
}
const made = new WeakMap<Train[], Index>();

function hav(a: { lat: number | null; lon: number | null }, b: { lat: number | null; lon: number | null }) {
  if (a.lat === null || b.lat === null) return 10;
  const p = Math.PI / 180, x = Math.sin(((b.lat - a.lat) * p) / 2) ** 2 + Math.cos(a.lat * p) * Math.cos(b.lat * p) * Math.sin(((b.lon! - a.lon!) * p) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
}

/** Built once, in a few hundredths of a second. Call it early, off the first paint. */
export function indexOf(net: Network): Index {
  const had = made.get(net.trains);
  if (had) return had;
  const nS = net.stations.length, nT = net.trains.length;
  let n = 0, maxOff = 0;
  const count = new Int32Array(DAY + 1);
  const good = (t: Train, j: number) => t.dep[j] >= 0 && t.arr[j + 1] >= t.dep[j] && t.arr[j + 1] - t.dep[j] < DAY;
  for (const t of net.trains) for (let j = 0; j < t.st.length - 1; j++) if (good(t, j)) { n++; count[(t.dep[j] % DAY) + 1]++; }
  const first = new Int32Array(DAY + 1);
  for (let m = 1; m <= DAY; m++) first[m] = first[m - 1] + count[m];
  const at = first.slice(0, DAY);
  const ix: Index = {
    n, nS, nT, train: new Uint16Array(n), hop: new Uint16Array(n), ds: new Uint16Array(n), as: new Uint16Array(n), off: new Uint8Array(n), dur: new Uint16Array(n), first,
    days: Uint8Array.from(net.trains, (t) => t.days), since: Int32Array.from(net.trains, (t) => Math.max(t.since, -INF)), until: Int32Array.from(net.trains, (t) => Math.min(t.until, INF)), seat: net.trains.map(seatOf), open: new Uint8Array(nT), sib: [], twin: new Int32Array(nT), maxOff: 0,
  };
  for (const t of net.trains) for (let j = 0; j < t.st.length - 1; j++) {
    if (!good(t, j)) continue;
    const k = at[t.dep[j] % DAY]++;
    ix.train[k] = t.i; ix.hop[k] = j; ix.ds[k] = t.st[j]; ix.as[k] = t.st[j + 1]; ix.dur[k] = t.arr[j + 1] - t.dep[j];
    const o = Math.floor(t.dep[j] / DAY); ix.off[k] = o; if (o > maxOff) maxOff = o;
  }
  ix.maxOff = maxOff;
  for (let s = 0; s < nS; s++) {
    const p = net.placeOf[s];
    ix.sib.push(p.stations.length < 2 ? [] : p.stations.filter((x) => x !== s).map((x) => [x, crossMins(hav(net.stations[s], net.stations[x]))]));
  }
  findTwins(net, ix);
  // printed under two numbers, one of them reserved only: believe the stricter one
  const strict = new Set<number>();
  ix.seat.forEach((s, i) => s === "reserved" && strict.add(ix.twin[i]));
  ix.seat = ix.seat.map((s, i) => (strict.has(ix.twin[i]) ? "reserved" : s));
  ix.seat.forEach((s, i) => (ix.open[i] = s === "open" || s === "general" ? 1 : 0));
  made.set(net.trains, ix);
  return ix;
}
/** Getting to another station of the same city: out, a bus or auto in traffic, in again. */
const crossMins = (km: number) => Math.max(45, Math.round((25 + km * 5) / 5) * 5);

/** The two timetables print some trains under an old and a new number. Same end, a shared day, and nearly the same times at most halts. */
function findTwins(net: Network, ix: Index) {
  const seen = new Map<number, number[]>(), pairs = new Set<number>();
  for (const t of net.trains) {
    ix.twin[t.i] = t.i;
    for (let j = 0; j < t.st.length - 1; j++) {
      const key = t.st[j] * DAY + (t.dep[j] % DAY), l = seen.get(key);
      if (!l) seen.set(key, [t.i]);
      else { for (const o of l) if (o !== t.i) pairs.add(o * ix.nT + t.i); l.push(t.i); }
    }
  }
  for (const k of pairs) {
    const a = net.trains[Math.floor(k / ix.nT)], b = net.trains[k % ix.nT];
    if (net.placeOf[a.st[a.st.length - 1]] !== net.placeOf[b.st[b.st.length - 1]] || (a.days && b.days && !(a.days & b.days))) continue;
    let same = 0, i = 0;
    for (let j = 0; j < b.st.length - 1; j++) {
      let k2 = i; while (k2 < a.st.length - 1 && a.st[k2] !== b.st[j]) k2++;
      if (k2 === a.st.length - 1) continue;
      i = k2 + 1;
      const d = Math.abs((a.dep[k2] % DAY) - (b.dep[j] % DAY)); if (Math.min(d, DAY - d) <= 12) same++;
    }
    if (same >= Math.max(1, Math.ceil((Math.min(a.st.length, b.st.length) - 1) * 0.8))) ix.twin[b.i] = ix.twin[a.i];
  }
}
export const seatIn = (net: Network, t: Train) => indexOf(net).seat[t.i];
/** Other numbers the same train is printed under. */
export function alsoNo(net: Network, t: Train) {
  const ix = indexOf(net), id = ix.twin[t.i], out: string[] = [];
  for (const s of net.trainsAt[t.st[0]].concat(net.trainsAt[t.st[t.st.length - 1]])) if (net.trains[s].no !== t.no && ix.twin[s] === id && !out.includes(net.trains[s].no)) out.push(net.trains[s].no);
  return out;
}

// ---------------------------------------------------------------- forward: the earliest you can be anywhere
interface Scan { arr: Int32Array; enter: Int32Array; exit: Int32Array; trip: Int32Array; lv: Uint8Array; ready: Int32Array; rfrom: Int32Array; base: number }

function forward(ix: Index, from: number, at: number, until: number, unreserved: boolean): Scan {
  const { nS, nT } = ix, R = RIDES;
  const day0 = Math.floor(at / DAY), dayN = Math.floor(until / DAY), base = day0 - ix.maxOff;
  const arr = new Int32Array(R * nS).fill(INF), enter = new Int32Array(R * nS), exit = new Int32Array(R * nS), trip = new Int32Array(R * nS), lv = new Uint8Array(R * nS);
  const ready = new Int32Array(R * nS).fill(INF), rfrom = new Int32Array(R * nS).fill(-1);
  const on = new Int32Array((dayN - base + 1) * nT * R).fill(-1);
  for (let r = 0; r < R; r++) { ready[r * nS + from] = at; for (const [s, m] of ix.sib[from]) ready[r * nS + s] = at + m; }
  const last = (R - 1) * nS;
  for (let D = day0; D <= dayN; D++) {
    const lo = D === day0 ? ix.first[at - D * DAY] : 0, hi = D === dayN ? ix.first[Math.min(DAY, until - D * DAY + 1)] : ix.n;
    for (let c = lo; c < hi; c++) {
      const t = ix.train[c];
      if (unreserved && !ix.open[t]) continue;
      const svc = D - ix.off[c], x = ((svc - base) * nT + t) * R, s = ix.ds[c];
      if (!runs(ix, t, svc)) continue;
      const dep = depOf(ix, c, D);
      if (on[x + R - 1] < 0 && ready[last + s] > dep) continue;
      const a = dep + ix.dur[c], to = ix.as[c];
      for (let r = 0; r < R; r++) {
        if (on[x + r] < 0) { if (ready[r * nS + s] > dep) continue; on[x + r] = c; }
        if (a > until || a >= arr[r * nS + to]) continue;
        for (let q = r; q < R; q++) {
          const i = q * nS + to;
          if (a >= arr[i]) break;
          arr[i] = a; enter[i] = on[x + r]; exit[i] = c; trip[i] = x / R; lv[i] = r;
          if (q + 1 < R) {
            const g = (q + 1) * nS;
            if (a + CHANGE < ready[g + to]) { ready[g + to] = a + CHANGE; rfrom[g + to] = to; }
            for (const [z, mins] of ix.sib[to]) if (a + mins < ready[g + z]) { ready[g + z] = a + mins; rfrom[g + z] = to; }
          }
        }
      }
    }
  }
  return { arr, enter, exit, trip, lv, ready, rfrom, base };
}
const runs = (ix: Index, t: number, d: number) => d >= ix.since[t] && d <= ix.until[t] && (!ix.days[t] || ((ix.days[t] >> (((d % 7) + 7) % 7)) & 1) === 1);
/** Does it leave its first station on this day, to these times? When its days are not known: yes. */
export const runsOn = (t: Train, d: number) => d >= t.since && d <= t.until && (!t.days || ((t.days >> (((d % 7) + 7) % 7)) & 1) === 1);
/** The day it left its first station, when it leaves halt `j` at `dep`. */
export const startOf = (t: Train, j: number, dep: number) => Math.floor((dep - t.dep[j]) / DAY);
// minute of the day a hop leaves at is found from its place in the list
let minuteOf: Uint16Array | null = null, minuteFor: Index | null = null;
function depOf(ix: Index, c: number, D: number) {
  if (minuteFor !== ix) { minuteOf = new Uint16Array(ix.n); for (let m = 0; m < DAY; m++) minuteOf.fill(m, ix.first[m], ix.first[m + 1]); minuteFor = ix; }
  return D * DAY + minuteOf![c];
}
const ride = (net: Network, t: Train, svc: number, from: number, to: number): Ride => ({ train: t, from, to, dep: svc * DAY + t.dep[from], arr: svc * DAY + t.arr[to] });

function walkBack(net: Network, ix: Index, f: Scan, r: number, s: number): Ride[] {
  const out: Ride[] = [];
  for (;;) {
    const i = r * ix.nS + s, t = net.trains[f.trip[i] % ix.nT], svc = f.base + Math.floor(f.trip[i] / ix.nT);
    out.unshift(ride(net, t, svc, ix.hop[f.enter[i]], ix.hop[f.exit[i]] + 1));
    r = f.lv[i];
    const b = ix.ds[f.enter[i]], prev = r === 0 ? -1 : f.rfrom[r * ix.nS + b];
    if (prev < 0) return out;
    s = prev; r--;
  }
}

/** A change counts against a journey as this many minutes when choosing between ways to a place. */
const PER_CHANGE = 20;
export interface Reached { station: number; journey: Journey }
/** Everywhere you can be by `latest` (a day ahead if not given), each with the best way there. `want` says which stations matter. */
export function reach(net: Network, q: Ask, want: (station: number) => boolean): Reached[] {
  const ix = indexOf(net), until = q.latest ?? q.at + DAY, f = forward(ix, q.from, q.at, until, q.unreserved);
  const out: Reached[] = [];
  for (let s = 0; s < ix.nS; s++) {
    if (s === q.from || !want(s)) continue;
    let best = -1, cost = INF;
    for (let r = 0; r < RIDES; r++) { const a = f.arr[r * ix.nS + s]; if (a < INF && a + r * PER_CHANGE < cost) { cost = a + r * PER_CHANGE; best = r; } }
    if (best >= 0) out.push({ station: s, journey: finish(net, atChosen(walkBack(net, ix, f, best, s), q.from, q.at, s)) });
  }
  return out.sort((a, b) => a.journey.arr - b.journey.arr);
}

// ---------------------------------------------------------------- backward: every good way to one place
function profile(net: Network, ix: Index, q: Ask, target: Uint8Array, f: Scan, until: number): Ride[][] {
  const { nS, nT } = ix, R = RIDES, day0 = Math.floor(q.at / DAY), dayN = Math.floor(until / DAY), base = f.base;
  const T = new Int32Array((dayN - base + 1) * nT * R).fill(INF), X = new Int32Array(T.length);
  // per station a chain of departures, the earliest first; each with its arrival for up to 0..5 more changes
  let cap = 4096, n = 0, eDep = new Int32Array(cap), eNext = new Int32Array(cap), eTrip = new Int32Array(cap), eConn = new Int32Array(cap), eArr = new Int32Array(cap * R), eExit = new Int32Array(cap * R);
  const grow = (a: Int32Array<ArrayBuffer>) => { const b = new Int32Array(a.length * 2); b.set(a); return b; };
  const head = new Int32Array(nS).fill(-1), last = (R - 1) * nS, tau = new Int32Array(R), ex = new Int32Array(R);
  const entry = (s: number, t: number) => { let e = head[s]; while (e >= 0 && eDep[e] < t) e = eNext[e]; return e; };
  for (let D = dayN; D >= day0; D--) {
    const lo = D === day0 ? ix.first[q.at - D * DAY] : 0, hi = D === dayN ? ix.first[Math.min(DAY, until - D * DAY + 1)] : ix.n;
    for (let c = hi - 1; c >= lo; c--) {
      const t = ix.train[c];
      if (q.unreserved && !ix.open[t]) continue;
      const svc = D - ix.off[c];
      if (!runs(ix, t, svc)) continue;
      const dep = depOf(ix, c, D), a = dep + ix.dur[c], s = ix.ds[c], to = ix.as[c];
      if (a > until || a < f.arr[last + to]) continue; // you cannot be on it
      const x = ((svc - base) * nT + t) * R;
      let any = false;
      for (let r = 0; r < R; r++) { tau[r] = T[x + r]; ex[r] = X[x + r]; if (tau[r] < INF) any = true; }
      if (target[to]) { for (let r = 0; r < R; r++) if (a < tau[r]) { tau[r] = a; ex[r] = c; } any = true; }
      else {
        const look = (z: number, when: number) => {
          const e = entry(z, when);
          if (e >= 0) for (let r = 1; r < R; r++) { const v = eArr[e * R + r - 1]; if (v < tau[r]) { tau[r] = v; ex[r] = c; any = true; } }
        };
        look(to, a + CHANGE);
        for (const [z, mins] of ix.sib[to]) look(z, a + mins);
      }
      if (!any) continue;
      for (let r = 0; r < R; r++) { T[x + r] = tau[r]; X[x + r] = ex[r]; }
      const h = head[s];
      let better = false;
      for (let r = 0; r < R; r++) if (tau[r] < (h < 0 ? INF : eArr[h * R + r])) { better = true; break; }
      if (!better) continue;
      if (n === cap) { cap *= 2; eDep = grow(eDep); eNext = grow(eNext); eTrip = grow(eTrip); eConn = grow(eConn); eArr = grow(eArr); eExit = grow(eExit); }
      eDep[n] = dep; eNext[n] = h; eTrip[n] = x / R; eConn[n] = c;
      for (let r = 0; r < R; r++) {
        const old = h < 0 ? INF : eArr[h * R + r];
        // a later train that is as good stays the better one: remember it by pointing at its entry
        if (tau[r] < old) { eArr[n * R + r] = tau[r]; eExit[n * R + r] = ex[r]; } else { eArr[n * R + r] = old; eExit[n * R + r] = -1; }
      }
      head[s] = n++;
    }
  }
  const trace = (e: number, r: number): Ride[] | null => {
    const out: Ride[] = [];
    for (let guard = 0; guard < 20; guard++) {
      while (e >= 0 && eExit[e * R + r] === -1) e = eNext[e];
      if (e < 0) return null;
      const goal = eArr[e * R + r], c = eExit[e * R + r], tr = net.trains[eTrip[e] % nT], svc = base + Math.floor(eTrip[e] / nT);
      const leg = ride(net, tr, svc, ix.hop[eConn[e]], ix.hop[c] + 1);
      out.push(leg);
      const to = ix.as[c];
      if (target[to]) return out;
      let found = -1;
      for (const [z, mins] of [[to, CHANGE] as [number, number], ...ix.sib[to]]) { const k = entry(z, leg.arr + mins); if (k >= 0 && r > 0 && eArr[k * R + r - 1] === goal) { found = k; break; } }
      if (found < 0) return null;
      e = found; r--;
    }
    return null;
  };
  const out: Ride[][] = [];
  for (const [s, mins] of [[q.from, 0] as [number, number], ...ix.sib[q.from]]) {
    for (let e = entry(s, q.at + mins); e >= 0; e = eNext[e]) for (let r = 0; r < R; r++) {
      if (eExit[e * R + r] === -1 || eArr[e * R + r] >= INF || (r && eArr[e * R + r] >= eArr[e * R + r - 1])) continue;
      const j = trace(e, r); if (j) out.push(j);
    }
  }
  return out;
}

/** Move each change to the busiest station both trains stop at, keep at least the time to change, and add up the waits. */
export function finish(net: Network, rides: Ride[]): Journey {
  const rs = rides.map((r) => ({ ...r }));
  for (let i = 0; i + 1 < rs.length; i++) {
    const a = rs[i], b = rs[i + 1], sa = a.arr - a.train.arr[a.to], sb = b.dep - b.train.dep[b.from];
    let best = -1, bj = a.to, bk = b.from;
    for (let j = a.from + 1; j < a.train.st.length; j++) for (let k = 0; k < b.to; k++) {
      if (a.train.st[j] !== b.train.st[k]) continue;
      const wait = sb + b.train.dep[k] - (sa + a.train.arr[j]);
      if (wait < CHANGE || wait > 12 * 60) continue;
      const score = Math.min(wait, 25) * 40 + net.stations[a.train.st[j]].halts; // enough time first, then a proper station
      if (score > best) { best = score; bj = j; bk = k; }
    }
    if (best >= 0) { a.to = bj; a.arr = sa + a.train.arr[bj]; b.from = bk; b.dep = sb + b.train.dep[bk]; }
  }
  const ix = indexOf(net);
  const changes = rs.slice(1).map((b, i): Change => {
    const a = rs[i], at = a.train.st[a.to], to = b.train.st[b.from], wait = b.dep - a.arr;
    const need = at === to ? (ix.seat[a.train.i] === "open" && a.arr - a.dep < 180 ? 15 : 25) : (ix.sib[at].find(([s]) => s === to)?.[1] ?? 45) + 20;
    return { at, to, wait, tight: wait < need };
  });
  return { rides: rs, changes, dep: rs[0].dep, arr: rs[rs.length - 1].arr };
}

/** In a city with several stations, get on and off at the one that was asked for when the same trains stop there. */
function atChosen(rides: Ride[], from: number, at: number, to: number): Ride[] {
  const a = rides[0], sa = a.dep - a.train.dep[a.from], z = rides[rides.length - 1], sz = z.arr - z.train.arr[z.to];
  for (let j = 0; j < a.to; j++) if (a.train.st[j] === from && sa + a.train.dep[j] >= at) { a.from = j; a.dep = sa + a.train.dep[j]; break; }
  for (let j = z.from + 1; j < z.train.st.length; j++) if (z.train.st[j] === to && sz + z.train.arr[j] <= z.arr + 60) { z.to = j; z.arr = sz + z.train.arr[j]; break; }
  return rides;
}

/** `a` makes `b` pointless: no later, leaves no earlier, and no more trouble. A change counts as minutes. */
function beats(a: Journey, b: Journey) {
  const m = PER_CHANGE * (b.changes.length - a.changes.length);
  return a.arr <= b.arr + m && a.dep >= b.dep - Math.max(0, m);
}

/** The best few ways from a station to a place, soonest arrival first. Empty when there is none within four days. */
export function plan(net: Network, q: Ask, to: number, most = 6): Journey[] {
  const ix = indexOf(net), target = new Uint8Array(ix.nS), goals = net.placeOf[to].stations.includes(q.from) ? [to] : net.placeOf[to].stations;
  for (const s of goals) target[s] = 1;
  let end = q.latest ?? 0, first = INF, f: Scan | null = null;
  // how soon you can be there at all decides how far ahead to look
  for (const span of [DAY, 4 * DAY]) {
    const stop = q.latest ? Math.min(q.latest, q.at + 4 * DAY) : q.at + span;
    f = forward(ix, q.from, q.at, stop, q.unreserved);
    for (const s of goals) first = Math.min(first, f.arr[(RIDES - 1) * ix.nS + s]);
    end = stop;
    if (first < INF || q.latest) break;
  }
  if (first === INF || !f) return [];
  if (!q.latest) {
    const want = first + Math.min(DAY, Math.max(8 * 60, Math.round((first - q.at) * 0.75)));
    if (want > end) f = forward(ix, q.from, q.at, want, q.unreserved);
    end = want;
  }
  const found = profile(net, ix, q, target, f, end).map((rides) => finish(net, atChosen(rides, q.from, q.at, to)));
  // the same trains twice (or under two numbers) is one journey
  const seen = new Set<string>(), all = found.filter((j) => { const k = j.rides.map((r) => `${ix.twin[r.train.i]}:${r.dep}:${r.arr}`).join("|"); return !seen.has(k) && !!seen.add(k); });
  const cost = (j: Journey) => j.arr - q.at + PER_CHANGE * j.changes.length - (j.dep - q.at) * 0.25 + j.changes.filter((c) => c.tight).length * 15;
  all.sort((a, b) => cost(a) - cost(b));
  const good = all.filter((j) => !all.some((o) => o !== j && beats(o, j) && !(beats(j, o) && all.indexOf(j) < all.indexOf(o))));
  const pick: Journey[] = [], add = (j?: Journey) => { if (j && pick.length < most && !pick.includes(j)) pick.push(j); };
  add(good[0]);
  add([...all].sort((a, b) => a.changes.length - b.changes.length || a.arr - b.arr)[0]);
  add([...good].sort((a, b) => a.arr - b.arr)[0]);
  for (const j of good) add(j);
  return pick.sort((a, b) => a.arr - b.arr || b.dep - a.dep);
}

// ---------------------------------------------------------------- what leaves next
export interface Leaving { train: Train; /** halt in the train */ j: number; dep: number; also: string[]; seat: Seat }
/** Trains leaving one station in the next `span` minutes, soonest first. A train printed under two numbers comes once. */
export function board(net: Network, station: number, at: number, unreserved: boolean, span = DAY): Leaving[] {
  const ix = indexOf(net), rows: Leaving[] = [], seen = new Set<number>();
  for (const ti of net.trainsAt[station]) {
    if (seen.has(ti)) continue; seen.add(ti);
    const t = net.trains[ti];
    if (unreserved && !ix.open[ti]) continue;
    for (let j = 0; j < t.st.length - 1; j++) {
      if (t.st[j] !== station || t.dep[j] < 0) continue;
      const dep = nextDep(t, j, at);
      if (dep !== null && dep < at + span) rows.push({ train: t, j, dep, also: [], seat: ix.seat[ti] });
    }
  }
  rows.sort((a, b) => a.dep - b.dep);
  const out: Leaving[] = [];
  for (const r of rows) {
    const same = out.find((o) => o.dep === r.dep && ix.twin[o.train.i] === ix.twin[r.train.i]);
    if (same) same.also.push(r.train.no); else out.push(r);
  }
  return out;
}
/** The unreserved trains from one station to another without a change, on one day. */
export function between(net: Network, from: number, to: number, day: number): { dep: number; arr: number }[] {
  return board(net, from, day * DAY, true).flatMap((l) => { const k = l.train.st.findIndex((s, i) => i > l.j && s === to && l.train.arr[i] >= 0); return k < 0 ? [] : [{ dep: l.dep, arr: l.dep + l.train.arr[k] - l.train.dep[l.j] }]; });
}
export interface Last { train: Train; from: number; to: number; dep: number; arr: number }
/** The last train of a day, until two at night, from any station of one city to any of another without a change. A train that stops at the station asked for counts there, not at another one of the city it passes later or earlier. */
export function lastDirect(net: Network, from: number, to: number, day: number, unreserved: boolean): Last | null {
  const ix = indexOf(net), same = net.placeOf[to].stations.includes(from), goals = same ? [to] : net.placeOf[to].stations, starts = same ? [from] : net.placeOf[from].stations, end = day * DAY + DAY + 120;
  let best: Last | null = null;
  for (const ti of new Set(starts.flatMap((s) => [...net.trainsAt[s]]))) {
    const t = net.trains[ti];
    if (unreserved && !ix.open[ti]) continue;
    const down = (j: number) => { const l: number[] = []; for (let i = j + 1; i < t.st.length; i++) if (goals.includes(t.st[i]) && t.arr[i] >= 0) l.push(i); return l.find((i) => t.st[i] === to) ?? l[0] ?? -1; };
    const ups: [j: number, k: number][] = []; for (let j = 0; j < t.st.length - 1; j++) if (starts.includes(t.st[j]) && t.dep[j] >= 0) { const k = down(j); if (k >= 0) ups.push([j, k]); }
    const own = ups.filter(([j]) => t.st[j] === from);
    for (const [j, k] of own.length ? own : ups) for (let D = day + 1; D >= day; D--) { const dep = D * DAY + (t.dep[j] % DAY); if (dep >= end || !runsOn(t, startOf(t, j, dep))) continue; if (!best || dep > best.dep) best = { train: t, from: j, to: k, dep, arr: dep + t.arr[k] - t.dep[j] }; break; }
  }
  return best;
}
/** The next time a train leaves its halt `j`, at or after `at`; null when it does not within nine days. */
export function nextDep(t: Train, j: number, at: number): number | null {
  const m = t.dep[j] % DAY, off = Math.floor(t.dep[j] / DAY), day = Math.floor(at / DAY);
  for (let D = day; D < day + 9; D++) {
    if (D * DAY + m >= at && runsOn(t, D - off)) return D * DAY + m;
  }
  return null;
}
