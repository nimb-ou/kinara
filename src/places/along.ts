// What lies along a line you follow: a railway, the shore, a road. In the order you pass it, sorted to the stop where you would get off.
import { json, lazy } from "../app/data";
import { km } from "../app/location";
import type { Spot } from "../app/types";
import { cut, Way, type Beside, type P } from "../core/along";
import { collect, type Box } from "./data";
/** Where you can stop along the line: a station, a town, or just a stretch of road. */
export interface Node extends P { at: number; name: string; /** station */ code?: string; /** guide town */ town?: string; /** how many trains stop there */ halts?: number }
export interface Stop extends Beside { spot: Spot; /** the stop nearest to it, and how far that is */ node: number; from: number; good: number }
export interface Follow { way: Way; nodes: Node[]; /** of a road: the shore, where it is near enough to say "on the sea side" */ shore?: Way }
const boxOf = (pts: P[], r: number): Box => { let s = 90, w = 180, n = -90, e = -180; for (const p of pts) { s = Math.min(s, p.lat); n = Math.max(n, p.lat); w = Math.min(w, p.lon); e = Math.max(e, p.lon); } const d = r / 108; return [s - d, w - d, n + d, e + d]; };
/** How much it is worth a stop: written about, known far and wide, close to the line. */
export const worth = (s: Spot, off: number, reach: number) => (s.score ?? 0) + (s.id ? 0.2 : 0) + (s.phone ? 0.05 : 0) - (off / reach) * 0.9 - (s.rough ? 0.4 : 0) - (s.single ? 0.3 : 0);
/** Further from the stop than this one goes by bus or auto, not on foot. */
export const HOP = 5;
/** Where to stop for a place, and how far it is from there. On a road: the stretch it lies at. At a line with stops: the nearest one; but where a bus or an auto is needed anyway, the one with the most trains among those about as near. */
export function stopFor(nodes: Node[], spot: P, b: Pick<Beside, "at" | "off">): { node: number; from: number } {
  if (!nodes[0]?.code && !nodes[0]?.town) { let i = 0; while (i + 1 < nodes.length && nodes[i + 1].at <= b.at + 1e-6) i++; return { node: i, from: b.off }; }
  const d = nodes.map((n) => km(n, spot)); let node = d.indexOf(Math.min(...d)); const most = d[node] * 1.15 + 0.5;
  if (d[node] > HOP) d.forEach((x, i) => { if (x <= most && (nodes[i].halts ?? 0) > (nodes[node].halts ?? 0)) node = i; });
  return { node, from: d[node] };
}
/** Everything of these kinds beside the line, its stop given, in the order you pass it. */
export async function alongLine(f: Follow, cats: Iterable<string>): Promise<Stop[]> {
  const { way, nodes } = f, hit = new Map<string, Beside>(), k = (p: P) => `${p.lat},${p.lon}`;
  const all = await collect(cats, boxOf(way.pts, way.reach), (p) => { const b = way.find(p); if (b) hit.set(k(p), b); return !!b; });
  const out: Stop[] = [];
  for (const spot of all) { const b = hit.get(k(spot)); if (!b) continue; const { node, from } = stopFor(nodes, spot, b); out.push({ spot, ...b, node, from, good: worth(spot, nodes[node]?.code || nodes[node]?.town ? from * 1.4 : b.off, way.reach) }); }
  return out.sort((a, b) => a.at - b.at);
}
export interface Group { node: Node; i: number; /** at a stop the best of it first, on a stretch of road in the order you pass it */ best: Stop[]; more: number }
/** The best first, but not three boat tours in a row while there is a beach: each kind already taken counts less. */
function mixed(l: Stop[], n: number): Stop[] {
  const left = [...l].sort((a, b) => b.good - a.good), out: Stop[] = [], had = new Map<string, number>(), rank = (s: Stop) => s.good - 0.55 * (had.get(s.spot.cat) ?? 0);
  while (out.length < n && left.length) { let b = 0; for (let i = 1; i < left.length; i++) if (rank(left[i]) > rank(left[b])) b = i; const [s] = left.splice(b, 1); out.push(s); had.set(s.spot.cat, (had.get(s.spot.cat) ?? 0) + 1); }
  return out;
}
/** The list by stop: at each the `per` best; `open` shows all of one stop. */
export function byStop(list: Stop[], nodes: Node[], per: number, open: ReadonlySet<number> = new Set()): Group[] {
  const g = new Map<number, Stop[]>(); for (const s of list) { const l = g.get(s.node); if (l) l.push(s); else g.set(s.node, [s]); }
  const passed = (a: Stop, b: Stop) => a.at - b.at || a.off - b.off;
  return [...g].sort((a, b) => a[0] - b[0]).map(([i, l]) => { const some = mixed(l, open.has(i) || l.length <= per + 1 ? l.length : per), best = nodes[i].code || nodes[i].town ? some : some.sort(passed); return { node: nodes[i], i, best, more: l.length - best.length }; });
}
/** A line through these points with these stops on it. */
export function follow(pts: P[], stops: Omit<Node, "at">[], reach: number): Follow { const way = new Way(pts, reach); return { way, nodes: stops.map((s) => ({ ...s, at: way.find(s)?.at ?? 0 })).sort((a, b) => a.at - b.at) }; }
/** A road has no stops of its own: every few kilometres one, named by its distance. */
export function stretches(pts: P[], reach: number): Follow { const way = new Way(pts, reach), step = way.len < 12 ? 2 : way.len < 40 ? 5 : way.len < 120 ? 10 : 20, n = Math.max(1, Math.round(way.len / step)); return { way, nodes: Array.from({ length: n }, (_, i) => ({ ...way.point(Math.min(way.len, (i + 0.5) * step)), at: i * step, name: `km ${i * step} to ${i < n - 1 ? (i + 1) * step : Math.max(Math.round(way.len), i * step + 1)}` })) }; } // a short rest belongs to the last piece
/** The shore from Gokarna to Kanyakumari (pipeline/shore.py). */
export const loadShore = () => lazy("shore", async () => { const r = await json<number[]>("shore.json"), out: P[] = []; let a = 0, b = 0; for (let i = 0; i < r.length; i += 2) out.push({ lat: (a += r[i]) / 1e4, lon: (b += r[i + 1]) / 1e4 }); return out; });
export const shoreBetween = async (from: P, to: P) => { const all = await loadShore(), p = cut(all, from, to); return p.length > 1 ? p : all.slice(0, 2); };
