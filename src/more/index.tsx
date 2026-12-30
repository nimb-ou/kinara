// Words to say and show, unreserved tickets, boats and bus stands.
import { signal } from "@preact/signals";
import { useEffect, useRef, useState } from "preact/hooks";
import { json, lazy } from "../app/data";
import { km, sayKm, sayMins } from "../app/location";
import { call, openUrl, showPhone } from "../app/native";
import { nearStations, rail } from "../app/rail";
import { go, here, now, online, route, toast } from "../app/state";
import { map } from "../map/map";
import { Chips, Empty, Head, Icon, Row, Sect, Wait } from "../ui/kit";
import "./more.css";
import { langFor, LANGS, PHRASES, type Lang, type Phrase } from "./phrases";

const chosen = signal<Lang | null>(null);
export function WordsView() {
  const at = here.value ?? map.center, near = at && rail.value ? nearStations(at, 1)[0]?.station.state : undefined, lang = chosen.value ?? langFor(near), L = LANGS.find((l) => l.v === lang)!, [show, setShow] = useState<Phrase | null>(null), dlg = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (show) dlg.current?.showModal(); }, [show]);
  return <>
    <Head title="Useful words" sub="Tap one to show it in large letters" home="trip" />
    <Chips label="Language" value={lang} options={LANGS} onChange={(v) => (chosen.value = v)} />
    {PHRASES.map((g) => <Sect key={g.t} title={g.t}>{g.list.map((p) => <button type="button" class="ph" key={p.en} onClick={() => setShow(p)}><span class="say" lang={`${lang}-Latn`}>{p[lang][1]}</span><span class="en">{p.en}</span></button>)}</Sect>)}
    <p class="note" style="margin-top:18px">{L.t} is spoken in {L.where}. Written for this app. A translation program reads almost every line back as meant, but no native speaker has checked them. Hindi and English work in most hotels and stations.</p>
    {show && <dialog class="show" ref={dlg} aria-label={show.en} onClose={() => setShow(null)} onClick={() => dlg.current?.close()}><b lang={lang}>{show[lang][0]}</b><span>{show[lang][1]}</span><i>{show.en}</i><i>Tap to close</i></dialog>}
  </>;
}

type At = [lat: number, lon: number] | null;
interface Boat { op: "water" | "swtd"; from: string; to: string; a: At; b: At; times?: string[]; mins?: number; fare?: string; src: string }
interface Move { seen: string; boats: Boat[]; stands: { town: string; at: At; phones: { n: string; t?: string }[]; src: string }[]; rules: { topic: string; text: string; note?: string; src: string; official: boolean }[] }
const move = signal<Move | null>(null), moveBad = signal(false);
const loadMove = () => lazy("move", async () => (move.value = await json<Move>("move.json"))).then(() => (moveBad.value = false), () => (moveBad.value = true));
const site = (u: string) => u.replace(/^https?:\/\/(www\.)?/, "").split("/")[0];
const Source = ({ src, official }: { src: string; official?: boolean }) => <a href={src} onClick={(e) => { e.preventDefault(); online.value ? openUrl(src) : toast("That needs a network."); }}>{official === false ? "Not official: " : ""}{site(src)}</a>;

export function TicketsView() {
  useEffect(() => void loadMove(), []); const m = move.value;
  return <>
    <Head title="Unreserved tickets" sub="Travelling without a booking" home="trains" />
    <div class="rule"><b>Which trains</b><p>MEMU, DEMU and passenger trains have only unreserved coaches; an ordinary ticket for the distance is enough. Mail and express trains normally have a few general coaches at one or both ends and need a mail/express ticket, a little dearer; superfast trains a superfast one.</p><p>Vande Bharat, Rajdhani, Shatabdi, Jan Shatabdi, Duronto, Garib Rath and Humsafar trains need a booking.</p></div>
    {!m ? moveBad.value ? <Empty title="The rules did not load" act="Try again" onTap={() => void loadMove()} /> : <Wait text="Opening" /> : <>
      {m.rules.map((r) => <div class="rule" key={r.topic}><b>{r.topic}</b><p>{r.text}</p>{r.note && <p class="note">{r.note}</p>}<Source src={r.src} official={r.official} /></div>)}
      <p class="note" style="margin-top:14px">Collected {new Date(m.seen).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}. Ask at the counter if in doubt. Railway help: 139.</p></>}
  </>;
}

/** Minutes since midnight in India. */
const clockNow = () => { const d = new Date(now.value + 5.5 * 3600_000); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
const mins = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const WATER = ["7511165656", "8129910777"], SWTD = "04772252015";
const dist = (p: At) => { const at = here.value ?? map.center; return p && at ? km(at, { lat: p[0], lon: p[1] }) : 9999; };
const walkTo = (p: At, name: string) => p && go(`to/${p[0].toFixed(5)},${p[1].toFixed(5)}/${encodeURIComponent(name)}`);
function BoatRow({ b, far }: { b: Boat; /** said once above the list */ far: boolean }) {
  const [all, setAll] = useState(false), t = clockNow(), next = b.times?.find((x) => mins(x) >= t), left = next ? mins(next) - t : 0, d = dist(b.a), what = "Next";
  return <div class="boat"><h3>{b.from} to {b.to}</h3>
    <p class="nx">{!b.times ? "Ask for the times" : next ? `${what} ${next}${left < 180 ? `, in ${sayMins(Math.max(1, left))}` : ""}` : `No more today. First ${b.times[0]}`}</p>
    <p class="note">{[b.mins ? sayMins(b.mins) : "", b.fare, d < 9999 && !far ? `jetty ${sayKm(d)} away` : ""].filter(Boolean).join(" · ")}</p>
    <div class="acts">{b.a && <button type="button" class="act" onClick={() => walkTo(b.a, `${b.from} jetty`)}>Way to the jetty</button>}{b.times && b.times.length > 1 && <button type="button" class="act" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Fewer times" : `All ${b.times.length} times`}</button>}</div>
    {all && <div class="times">{b.times!.map((x) => <span key={x} class={mins(x) < t ? "gone" : x === next ? "next" : ""}>{x}</span>)}</div>}</div>;
}
export function MovesView() {
  useEffect(() => void loadMove(), []); const m = move.value, [pick, setPick] = useState<"water" | "swtd" | "stands" | null>(route.value.q.get("show") === "stands" ? "stands" : null);
  const least = (op: string) => Math.min(9999, ...(m?.boats ?? []).filter((b) => b.op === op).map((b) => dist(b.a))), what = pick ?? (least("swtd") < least("water") ? "swtd" : "water"), first = least(what), far = first > 25; // the boats nearest to you come first
  const boats = m && what !== "stands" ? m.boats.filter((b) => b.op === what).sort((a, b) => dist(a.a) - dist(b.a)) : [];
  return <>
    <Head title="Boats and bus stands" home="trip" />
    <Chips label="Kind" value={what} options={[{ v: "water", t: "Kochi Water Metro" }, { v: "swtd", t: "Backwater boats" }, { v: "stands", t: "Bus stand numbers" }]} onChange={setPick} />
    {!m ? moveBad.value ? <Empty title="The list did not load" act="Try again" onTap={() => void loadMove()} /> : <Wait text="Opening" /> : what === "stands" ? <div style="margin-top:6px">
      <p class="note" style="margin-bottom:6px">Ask for the next bus and the last one back. Calls work without data.</p>
      {[...m.stands].sort((a, b) => dist(a.at) - dist(b.at)).map((s) => s.phones.map((p, i) => <Row key={p.n} lead={<Icon n="bus" fill />} title={`${s.town}${p.t ? `, ${p.t}` : ""}`} sub={`${showPhone(p.n)}${!i && dist(s.at) < 9999 ? ` · ${sayKm(dist(s.at))} away` : ""}`} end={<Icon n="phone" size={22} />} onTap={() => call(p.n)} />))}
      <Row lead={<Icon n="globe" />} title="Bus routes online" sub="Directions by bus in Google Maps" onTap={() => (online.value ? openUrl("https://www.google.com/maps/dir/?api=1&travelmode=transit") : toast("That needs a network."))} />
      <p class="note" style="margin-top:12px">From the state bus companies’ own lists: <Source src={m.stands[0].src} /> and <Source src="https://ksrtc.karnataka.gov.in" />.</p></div>
    : <>
      <div style="margin-top:14px"><p class="note">{what === "water" ? "Clean, quiet public boats with fixed fares. Times are from the operator’s own timetable, which was last changed in January 2026 or earlier." : "State boats (SWTD) through the villages, the cheapest way to see the backwaters. No current timetable could be found, so no times are shown: call, or ask at the jetty the evening before."}</p>
        <button type="button" class="act" onClick={() => call(what === "water" ? WATER[0] : SWTD)}>Call {what === "water" ? showPhone(WATER[0]) : "0477 2252015"}</button></div>
      {far && first < 9999 && <p class="note" style="margin-top:12px">These boats are far from {here.value ? "you" : "the middle of the map"}. The nearest jetty, {boats[0].from}, is {sayKm(first)} away.</p>}
      {boats.map((b) => <BoatRow b={b} far={far} key={`${b.from}>${b.to}`} />)}
      <p class="note" style="margin-top:12px">Boats stop for weather, water level and repairs. Ask at the jetty before you count on the last one. <Source src={boats[0]?.src ?? "https://watermetro.co.in"} /></p></>}
  </>;
}
