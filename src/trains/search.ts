// Finding a station by its name, its old name, its code or a town of the guide.
import { slips } from "../core/fuzzy";
import type { Network, Station } from "../core/network";
export interface Hit { st: Station; /** what matched when it is not the station's own name */ via?: string; town?: string }
interface TownLike { id: string; name: string; stations: string[] }
export const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** Names still heard and printed that the station list does not have. */
const HEARD: Record<string, string[]> = { ALLP: ["Alleppey"], QLN: ["Quilon"], CLT: ["Calicut"], CAN: ["Cannanore"], TLY: ["Tellicherry"], TCR: ["Trichur"], PGT: ["Palghat"], BDJ: ["Badagara"], AWY: ["Alwaye"], CAPE: ["Cape Comorin", "Kanyakumari"], TPJ: ["Trichy"], ERS: ["Ernakulam South"], ERN: ["Ernakulam North"], IPL: ["Edappally"], SBC: ["Majestic"] };
const bare = (s: string) => plain(s).replace(/ (jn|junction)$/, "");
interface Names { st: Station; own: string[]; other: [plain: string, shown: string][] }
const made = new WeakMap<Station[], Names[]>();
function names(net: Network) {
  let l = made.get(net.stations);
  if (!l) {
    l = net.stations.filter((s) => s.halts > 0).map((st) => {
      const p = net.placeOf[st.i], other: [string, string][] = [];
      for (const a of HEARD[st.code] ?? []) other.push([plain(a), a]);
      if (st.was) other.push([plain(st.was[1]), st.was[1]], [plain(st.was[0]), st.was[1]]);
      // a city's other names lead to its main station; its smaller stations keep only their own, their former ones too
      if (p.stations[0] === st.i) { const theirs = new Set(p.stations.slice(1).flatMap((s) => (net.stations[s].was ?? []).map(bare))); for (const a of [p.name, ...p.aka]) if (!theirs.has(bare(a))) other.push([plain(a), a]); }
      return { st, own: [plain(st.name)], other };
    });
    made.set(net.stations, l);
  }
  return l;
}
/** 0 = no match; higher is better. */
function score(q: string, name: string) {
  if (!name) return 0;
  if (name === q) return 100;
  if (name.startsWith(q)) return 80 - Math.min(10, (name.length - q.length) / 2);
  return ` ${name}`.includes(` ${q}`) ? 55 : 0;
}
export function findStations(net: Network, towns: TownLike[], typed: string, most = 30): Hit[] {
  const q = plain(typed);
  if (!q) return [];
  const byCode = new Map(net.stations.map((s) => [s.code, s])), hits = new Map<string, Hit & { n: number }>();
  const put = (h: Hit, n: number) => { const k = `${h.st.i}:${h.town ?? ""}`, had = hits.get(k); if (!had || had.n < n) hits.set(k, { ...h, n }); };
  for (const t of towns) {
    const n = Math.max(...t.name.split(/ and |[()]/).map((x) => score(q, plain(x)))), st = t.stations.map((c) => byCode.get(c)).find(Boolean);
    if (n && st) put({ st, town: t.name }, n + 9);
  }
  const all = names(net);
  for (const { st, own, other } of all) {
    const big = Math.min(12, Math.log2(st.halts + 1) * 1.6);
    if (st.code.toLowerCase() === q) put({ st }, 90 + big);
    let n = 0, via: string | undefined;
    for (const o of own) n = Math.max(n, score(q, o));
    for (const [o, shown] of other) { const x = score(q, o) - 3; if (x > n) { n = x; via = shown; } }
    if (n > 0) put({ st, via: via === st.name ? undefined : via }, n + big);
  }
  if (hits.size < 4) for (const { st, own, other } of all) {
    let d = slips(q, own[0]), via: string | undefined;
    for (const [o, shown] of other) { const x = slips(q, o); if (x < d) { d = x; via = shown; } }
    if (d < Infinity && !hits.has(`${st.i}:`)) put({ st, via: via === st.name ? undefined : via }, 40 - d * 10 + Math.min(12, Math.log2(st.halts + 1) * 1.6));
  }
  // a town whose station is in the list under the same name says the same thing twice
  return [...hits.values()].sort((a, b) => b.n - a.n).filter((h, _, l) => !h.town || !l.some((o) => !o.town && o.st === h.st && plain(o.st.name).startsWith(plain(h.town!)))).slice(0, most).map(({ n: _, ...h }) => h);
}
