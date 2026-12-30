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
interface Ferry { name: string; kind: string; from: string; to: string; a: At; b: At; text: string; src: string }
interface Move { seen: string; boats: Boat[]; /** boats that carry vehicles; no times are known */ ferries: Ferry[]; stands: { town: string; at: At; phones: { n: string; t?: string }[]; src: string }[]; rules: { topic: string; text: string; note?: string; src: string; official: boolean }[]; metro: { first: string; firstSunday: string; last: string; every: string; src: string; stops: [string, number, number][] }; help: { t: string; n: string[]; src: string }[]; /** changes that hold for one day only */ days: { day: string; op: string; text: string; src: string }[] }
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
/** A change that holds today, or tomorrow: it goes away by itself. */
function DayNote({ m, op }: { m: Move; op: string }) {
  const at = (n: number) => new Date(now.value + 5.5 * 3600_000 + n * 864e5).toISOString().slice(0, 10), x = m.days.find((d) => d.op === op && (d.day === at(0) || d.day === at(1) || (d.day === at(-1) && clockNow() < 300)));
  return x ? <p class="warnbox" style="margin-top:12px"><Icon n="warning" /><span><b>{x.day === at(1) ? "Tomorrow" : x.day === at(0) ? "Today" : "Tonight"}: </b>{x.text} <Source src={x.src} official={false} /></span></p> : null;
}
/** Kochi Metro, the train: from the operator's own page. */
function MetroPart({ m }: { m: Move }) {
  const t = clockNow(), sun = new Date(now.value + 5.5 * 3600_000).getUTCDay() === 0, first = sun ? m.metro.firstSunday : m.metro.first, runs = t >= mins(first) && t <= mins(m.metro.last);
  const near = [...m.metro.stops].sort((a, b) => dist([a[1], a[2]]) - dist([b[1], b[2]])), d = dist([near[0][1], near[0][2]]);
  return <><p class="note" style="margin-top:14px">One line, Aluva to Thrippunithura, past both big railway stations: Ernakulam South is beside Ernakulam Junction, Town Hall beside Ernakulam Town.</p>
    <div class="boat"><h3>Aluva to Thrippunithura, and back</h3><p class="nx">{runs ? `Running now, ${m.metro.every}` : t < mins(first) ? `First train today at ${first}` : "No more today"}</p><p class="note">First train {m.metro.first}, on Sundays {m.metro.firstSunday}. Last one from both ends {m.metro.last}. Fewer trains early and late on public holidays.</p></div>
    <DayNote m={m} op="metro" />
    {near.slice(0, d < 30 ? 3 : 0).map((s) => <Row key={s[0]} lead={<Icon n="train" fill />} title={s[0]} sub={`${sayKm(dist([s[1], s[2]]))} away`} end={<Icon n="caret-right" size={18} />} onTap={() => walkTo([s[1], s[2]], `${s[0]} metro station`)} />)}
    {d >= 30 && d < 9999 && <p class="note" style="margin-top:12px">The metro runs only in Kochi, {sayKm(d)} from {here.value ? "you" : "the middle of the map"}.</p>}
    <p class="note" style="margin-top:12px">Stations from the south: {[...m.metro.stops].reverse().map((s) => s[0]).join(", ")}. <Source src={m.metro.src} /></p></>;
}
/** The way by cycle or scooter to the other shore. */
function FerryRow({ f }: { f: Ferry }) {
  const ends = [[f.a, f.from], [f.b, f.to]] as [At, string][], [at, side] = dist(f.a) <= dist(f.b) ? ends[0] : ends[1], d = dist(at);
  return <div class="boat"><h3>{f.name}</h3><p class="nx">{f.kind}: ask for the times</p><p class="note">{f.text} <Source src={f.src} official={false} /></p><div class="acts"><button type="button" class="act" onClick={() => walkTo(at, `${side} ferry jetty`)}>Way to the {side} jetty{d < 60 ? `, ${sayKm(d)}` : ""}</button></div></div>;
}
export function MovesView() {
  useEffect(() => void loadMove(), []); const m = move.value, [pick, setPick] = useState<"water" | "swtd" | "stands" | "metro" | null>((["stands", "metro"] as const).find((x) => x === route.value.q.get("show")) ?? null);
  const ferries = m?.ferries ?? [], here1 = ferries.some((f) => Math.min(dist(f.a), dist(f.b)) < 8), least = (op: string) => Math.min(9999, ...(m?.boats ?? []).filter((b) => b.op === op).map((b) => dist(b.a))), what = pick ?? (least("swtd") < least("water") ? "swtd" : "water"), first = least(what), far = first > 25; // the boats nearest to you come first
  const boats = m && what !== "stands" && what !== "metro" ? m.boats.filter((b) => b.op === what).sort((a, b) => dist(a.a) - dist(b.a)) : [];
  return <>
    <Head title="Boats, metro and buses" home="trip" />
    <Chips label="Kind" value={what} options={[{ v: "water", t: "Kochi Water Metro" }, { v: "swtd", t: "Backwater boats" }, { v: "metro", t: "Kochi Metro" }, { v: "stands", t: "Buses" }]} onChange={setPick} />
    {!m ? moveBad.value ? <Empty title="The list did not load" act="Try again" onTap={() => void loadMove()} /> : <Wait text="Opening" /> : what === "metro" ? <MetroPart m={m} /> : what === "stands" ? <div style="margin-top:14px">
      <p style="margin-bottom:6px">No bus times here: no bus company on this coast publishes a current timetable that may be used. Call the stand, ask for the next bus and the last one back. Calls work without data.</p>
      {[...m.stands].sort((a, b) => dist(a.at) - dist(b.at)).map((s) => s.phones.map((p, i) => <Row key={p.n} lead={<Icon n="bus" fill />} title={`${s.town}${p.t ? `, ${p.t}` : ""}`} sub={`${showPhone(p.n)}${!i && dist(s.at) < 9999 ? ` · ${sayKm(dist(s.at))} away` : ""}`} end={<Icon n="phone" size={22} />} onTap={() => call(p.n)} />))}
      {m.help.map((h) => <Row key={h.t} lead={<Icon n="phone" fill />} title={h.t} sub={h.n.map(showPhone).join(" or ")} end={<Icon n="phone" size={22} />} onTap={() => call(h.n[0])} />)}
      <Row lead={<Icon n="globe" />} title="Live buses online" sub="Chalo shows Kerala KSRTC buses on the move" onTap={() => (online.value ? openUrl("https://chalo.com/") : toast("That needs a network."))} />
      <Row lead={<Icon n="globe" />} title="Bus routes online" sub="Directions by bus in Google Maps" onTap={() => (online.value ? openUrl("https://www.google.com/maps/dir/?api=1&travelmode=transit") : toast("That needs a network."))} />
      <p class="note" style="margin-top:12px">From the state bus companies’ own lists: <Source src={m.stands[0].src} /> and <Source src="https://ksrtc.karnataka.gov.in" />.</p></div>
    : <>
      {what === "water" && here1 && ferries.map((f) => <FerryRow key={f.name} f={f} />)}
      <div style="margin-top:14px"><p class="note">{what === "water" ? "Clean, quiet public boats with fixed fares. Times are from the operator’s own timetable, which was last changed in January 2026 or earlier." : "State boats (SWTD) through the villages, the cheapest way to see the backwaters. No current timetable could be found, so no times are shown: call, or ask at the jetty the evening before."}</p>
        <button type="button" class="act" onClick={() => call(what === "water" ? WATER[0] : SWTD)}>Call {what === "water" ? showPhone(WATER[0]) : "0477 2252015"}</button></div>
      <DayNote m={m} op={what} />
      {far && first < 9999 && <p class="note" style="margin-top:12px">These boats are far from {here.value ? "you" : "the middle of the map"}. The nearest jetty, {boats[0].from}, is {sayKm(first)} away.</p>}
      {boats.map((b) => <BoatRow b={b} far={far} key={`${b.from}>${b.to}`} />)}
      {what === "water" && !here1 && ferries.map((f) => <FerryRow key={f.name} f={f} />)}
      <p class="note" style="margin-top:12px">Boats stop for weather, water level and repairs. Ask at the jetty before you count on the last one. <Source src={boats[0]?.src ?? "https://watermetro.co.in"} /></p></>}
  </>;
}
