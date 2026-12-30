// The lines you can follow: a railway between two stations, the shore between two towns, a road to a place.
import { rail } from "../app/rail";
import { now } from "../app/state";
import { dayNo } from "../core/days";
import type { Network, Train } from "../core/network";
import { towns } from "../guide/data";
import { shortName, townOwn, townShort } from "../trains/parts";
import { DAY, plan, type Journey } from "../trains/plan";
import type { Mode } from "../route/graph";
import { findWay } from "../route/ways";
import { follow, loadShore, shoreBetween, stretches, type Follow, type Node } from "./along";
import { Way, type P } from "../core/along";
export type Kind = "rail" | "coast" | "road";
export interface Line { kind: Kind; from: string; to: string; f: Follow }
/** How far off the line a place may be, in kilometres. */
export const REACH = { rail: 15, coast: 9, walk: 1.2, cycle: 3, drive: 5 };
type Leg = { t: Train; x: number; y: number };
/** Between two halts, the train whose line knows the most stations on the way, among those that take the short way. */
function finest(net: Network, a: number, b: number): Leg | null {
  const all: (Leg & { n: number })[] = [];
  for (const t of net.trains) { const i = t.st.indexOf(a), j = i < 0 ? -1 : t.st.indexOf(b, i + 1); if (j < 0) continue; const x = t.km[i], y = t.km[j]; let n = 0; for (const k of t.geom.km) if (k >= x - 0.01 && k <= y + 0.01) n++; all.push({ t, x, y, n }); }
  const short = Math.min(...all.map((l) => l.y - l.x)) * 1.06; return all.filter((l) => l.y - l.x <= short).sort((p, q) => q.n - p.n || p.y - p.x - (q.y - q.x))[0] ?? null;
}
/** The railway between two stations, with every station trains stop at. Where no train goes through, along the way with the fewest changes. */
export function railLine(net: Network, a: string, b: string): Line | null {
  const A = net.stations.find((s) => s.code === a), B = net.stations.find((s) => s.code === b); if (!A || !B || A === B) return null;
  let legs: (Leg | null)[] = [finest(net, A.i, B.i)];
  if (!legs[0]) {
    let best: Journey | null = null; const cost = (j: Journey) => j.changes.length * 500 + j.rides.reduce((k, r) => k + r.train.km[r.to] - r.train.km[r.from], 0), day = dayNo(now.value);
    for (const h of [5, 9, 13, 17, 21]) for (const j of plan(net, { from: A.i, at: day * DAY + h * 60, unreserved: false }, B.i)) if (!best || cost(j) < cost(best)) best = j;
    if (!best) return null; legs = best.rides.map((r) => finest(net, r.train.st[r.from], r.train.st[r.to]));
  }
  const pts: P[] = [], nodes: Omit<Node, "at">[] = [], seen = new Set<string>();
  for (const l of legs) { if (!l) continue; const g = l.t.geom; for (let i = 0; i < g.st.length; i++) { if (g.km[i] < l.x - 0.01 || g.km[i] > l.y + 0.01) continue; const s = net.stations[g.st[i]]; if (s.lat === null || s.lon === null) continue; pts.push({ lat: s.lat, lon: s.lon }); if (s.halts > 0 && !seen.has(s.code)) { seen.add(s.code); nodes.push({ lat: s.lat, lon: s.lon, name: s.name, code: s.code, town: townOwn(s.code)?.id, halts: s.halts }); } } }
  return pts.length > 1 ? { kind: "rail", from: shortName(A), to: shortName(B), f: follow(pts, nodes, REACH.rail) } : null;
}
/** The towns of the guide on the shore, north to south. */
export const shoreTowns = async () => { const w = new Way(await loadShore(), REACH.coast); return towns.value.filter((t) => w.find(t)).sort((a, b) => b.lat - a.lat); };
export async function coastLine(a: string, b: string): Promise<Line | null> {
  const l = await shoreTowns(), A = l.find((t) => t.id === a), B = l.find((t) => t.id === b); if (!A || !B || A === B) return null;
  const [n, s] = A.lat > B.lat ? [A, B] : [B, A], on = l.filter((t) => t.lat <= n.lat + 0.001 && t.lat >= s.lat - 0.001);
  return { kind: "coast", from: townShort(A), to: townShort(B), f: follow(await shoreBetween(A, B), on.map((t) => ({ lat: t.lat, lon: t.lon, name: townShort(t), town: t.id, code: t.stations[0] })), REACH.coast) };
}
export async function roadLine(from: P & { name: string }, to: P & { name: string }, mode: Mode): Promise<Line | string> {
  const w = await findWay([from.lat, from.lon], [to.lat, to.lon], mode); if (typeof w === "string") return w;
  const f = stretches(w.points.map(([lat, lon]) => ({ lat, lon })), REACH[mode]), sea = await loadShore().catch(() => []);
  return { kind: "road", from: from.name, to: to.name, f: sea.length > 1 ? { ...f, shore: new Way(sea, 8) } : f };
}
/** Whether a railway between two stations is in the timetable that is loaded. */
export const railReady = () => !!rail.value?.ready;
