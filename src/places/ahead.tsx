// On the train: what lies beside the line ahead of you, on which side, and where you would get off for it.
import { useEffect, useMemo, useState } from "preact/hooks";
import { sayKm, sayMins } from "../app/location";
import { go } from "../app/state";
import { spotPath } from "../app/types";
import type { Network, Train } from "../core/network";
import { towns } from "../guide/data";
import { shortName } from "../trains/parts";
import { Row, Sect } from "../ui/kit";
import { alongLine, byStop, follow, type Follow, type Stop } from "./along";
import { catOf, WORTH } from "./cats";
import { loadPhotos, worthIt } from "./photos";
import { sights } from "./sights";
import { Dotc } from "./parts";
/** The rest of a train's line from one of its halts, with the halts as stops. */
export function restOf(net: Network, t: Train, from: number, reach = 12): Follow {
  const g = t.geom, a = t.km[from], pts = [...g.st].flatMap((s, i) => (g.km[i] >= a - 0.01 && net.stations[s].lat !== null ? [{ lat: net.stations[s].lat!, lon: net.stations[s].lon! }] : []));
  return follow(pts, [...t.st].slice(from).map((s) => net.stations[s]).filter((s) => s.lat !== null).map((s) => ({ lat: s.lat!, lon: s.lon!, name: s.name, code: s.code })), reach);
}
/** "on the right, 1.3 km off": on the hand you have it when you look the way the train goes. */
export const sideWords = (s: Pick<Stop, "off" | "side" | "out">) => (s.out ? `${sayKm(s.off)} beyond the end of the line` : s.side === 0 || s.off < 0.05 ? "right beside the line" : `${sayKm(s.off)} to the ${s.side < 0 ? "left" : "right"}`);
/** The few best things ahead. `ahead` are the halts to come with their expected minute of the day and distance. */
export function Ahead({ net, t, from, at, eta }: { net: Network; t: Train; /** the halt before you */ from: number; /** km already done from that halt */ at: number; eta: (code: string) => { t: string; mins: number } | null }) {
  const f = useMemo(() => restOf(net, t, from), [net, t, from]), [got, set] = useState<{ f: Follow; from: number; t: Train; all: Stop[] } | null>(null); // the list and the line it was made for: at each halt the line gets shorter, and the new list takes a moment
  useEffect(() => { let on = true; void Promise.all([alongLine(f, WORTH), loadPhotos().catch(() => {})]).then(([x]) => on && set({ f, from, t, all: x.filter((s) => worthIt(s.spot)) })).catch(() => {}); return () => { on = false; }; }, [f, sights.value.length, towns.value.length]);
  const done = got && got.t === t ? t.km[from] + at - t.km[got.from] : 0; // on the line of the list
  const list = useMemo(() => (got && got.t === t ? byStop(got.all.filter((s) => s.at > done + 0.2 && s.good > 0.9 && got.f.nodes[s.node].at > done - 0.3), got.f.nodes, 2).flatMap((g) => g.best).slice(0, 6) : []), [got, t, Math.round(done)]);
  if (!got || !list.length) return null;
  return <Sect title="Coming up beside the line" end={<button type="button" onClick={() => go(`discover/rail/${f.nodes[0].code}/${f.nodes[f.nodes.length - 1].code}`)}>All of it</button>}>{list.map((s) => { const n = got.f.nodes[s.node], e = eta(n.code!); return <Row key={spotPath(s.spot)} lead={<Dotc cat={s.spot.cat} />} title={s.spot.name} sub={<>{s.spot.word ?? catOf(s.spot.cat).t}, {sideWords(s)}<br />{e ? `Get off at ${shortName(n)} at ${e.t}, in ${sayMins(e.mins)}` : `Nearest stop ${shortName(n)}`}</>} onTap={() => go(spotPath(s.spot))} />; })}</Sect>;
}
