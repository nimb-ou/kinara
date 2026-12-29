// "From where?", "To where?": finding a station. Nearest and recent ones first; a town of the guide means its station.
import { useMemo, useState } from "preact/hooks";
import { km, locate, sayKm } from "../app/location";
import { nearStations, rail } from "../app/rail";
import { here, locState } from "../app/state";
import { kept } from "../app/store";
import { plural } from "../core/format";
import type { Station } from "../core/network";
import { towns } from "../guide/data";
import { Btn, Empty, Field, Head, Row, Sect } from "../ui/kit";
import { Need, townShort } from "./parts";
import { findStations } from "./search";

const recent = kept<string[]>("stations", []);
export const used = (code: string) => { if (recent.peek()[0] !== code) recent.value = [code, ...recent.peek().filter((c) => c !== code)].slice(0, 8); };

export function PickStation({ to, onPick, onNone }: { to: boolean; onPick: (code: string) => void; /** for To: no particular place · for From: the nearest one */ onNone: () => void }) {
  return <><Head title={to ? "Where to?" : "From where?"} home="trains" /><Need what="stations">{() => <Body to={to} onPick={onPick} onNone={onNone} />}</Need></>;
}
function Body({ to, onPick, onNone }: { to: boolean; onPick: (code: string) => void; onNone: () => void }) {
  const [q, setQ] = useState(""), net = rail.value!, at = here.value;
  const near = useMemo(() => (at ? nearStations(at, 5) : []), [net, at && Math.round(at.lat * 200), at && Math.round(at.lon * 200)]);
  const hits = useMemo(() => findStations(net, towns.value, q), [net, q, towns.value]);
  const by = useMemo(() => new Map(net.stations.map((s) => [s.code, s])), [net.stations]);
  const choose = (s: Station) => { used(s.code); onPick(s.code); };
  const line = (s: Station, o: { title?: string; via?: string } = {}) => <Row key={`${s.code}${o.title ?? ""}`} title={o.title ?? s.name} sub={<>{o.title ? `Station: ${s.name}` : o.via ? `Also ${o.via}` : s.state} · {plural(s.halts, "train")}</>} end={<><span class="rly-sc">{s.code}</span>{at && s.lat !== null && s.lon !== null ? <br /> : null}{at && s.lat !== null && s.lon !== null ? sayKm(km(at, { lat: s.lat, lon: s.lon })) : null}</>} onTap={() => choose(s)} />;
  const pick = recent.value.map((c) => by.get(c)).filter((s): s is Station => !!s).slice(0, 6);
  return <div class="tr">
    <Field value={q} onInput={setQ} hint="Station, town or code" focus />
    {q.trim() ? hits.length ? <div class="rly-list">{hits.map((h) => line(h.st, { title: h.town, via: h.via }))}</div> : <Empty title={`No station called “${q.trim()}”`} text="Try the first letters, an older name, or the station code on the yellow board." /> : <>
      {to && <Row title="Anywhere" sub="See what leaves next and how far you can get" onTap={onNone} />}
      {!to && at && <Row title="The nearest station" sub="Changes as you move" onTap={onNone} />}
      {!at && <div class="note rly-nogps">{locState.value === "denied" ? "Location is off for Kinara, so the nearest stations are not shown. Turn it on in the phone's Settings." : locState.value === "asking" ? "Looking for GPS." : <Btn icon="crosshair-simple" onTap={() => void locate()}>Show the nearest stations</Btn>}</div>}
      {near.length > 0 && <Sect title="Near you">{near.map((n) => line(n.station))}</Sect>}
      {pick.length > 0 && <Sect title="Used lately">{pick.map((s) => line(s))}</Sect>}
      {towns.value.length > 0 && <Sect title="Towns in the guide">{towns.value.map((t) => { const s = t.stations.map((c) => by.get(c)).find(Boolean); return s ? line(s, { title: townShort(t) }) : null; })}</Sect>}
    </>}
  </div>;
}
