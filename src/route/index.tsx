// Directions: how to get there on foot, by cycle or by scooter or auto, without a network.
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { bearing, compass, km, locate, sayKm, sayMins, wantGps } from "../app/location";
import { ask, native, openUrl, tick } from "../app/native";
import { nearStations, rail } from "../app/rail";
import { sheetTop } from "../app/sheet";
import { go, heading, here, locState, now, route, seg } from "../app/state";
import { fmtTime, istNow } from "../core/format";
import { towns, townsNear } from "../guide/data";
import { map, mapReady, type Dot } from "../map/map";
import { Btn, Empty, Head, Icon, Row, Sect, Wait } from "../ui/kit";
import { compassWord, type Mode, type Turn, type Way, type Why } from "./graph";
import { endNav, nav, startNav, type Nav } from "./nav";
import "./route.css";
import { alongRoad } from "../places/discover";
import { lightNote } from "./sun";
import { findWay, roadsPart } from "./ways";
export { path } from "./ways";

type Res = Way | Why | "missing";
const MODES: { v: Mode; t: string; icon: string; by: string }[] = [{ v: "walk", t: "Walk", icon: "person-simple-walk", by: "walking" }, { v: "cycle", t: "Cycle", icon: "bicycle", by: "cycling" }, { v: "drive", t: "Scooter, auto", icon: "scooter", by: "a scooter or an auto" }];
const clock = (ms: number) => fmtTime(istNow(new Date(ms)));
const point = (s: string | undefined | null) => { const [a, b] = (s ?? "").split(",").map(Number); return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180 && s ? { lat: a, lon: b } : null; };

const G = { walk: "walking", cycle: "bicycling", drive: "two-wheeler" }, GA = { walk: "walking", cycle: "bicycling", drive: "driving" };
async function google(to: { lat: number; lon: number }, mode: Mode) {
  const at = `${to.lat},${to.lon}`;
  if (native && (await ask("can", { url: "comgooglemaps://" }))?.ok) return openUrl(`comgooglemaps://?daddr=${at}&directionsmode=${GA[mode]}`);
  openUrl(`https://www.google.com/maps/dir/?api=1&destination=${at}&travelmode=${G[mode]}`);
}
const apple = (to: { lat: number; lon: number }, mode: Mode) => openUrl(`https://maps.apple.com/?daddr=${to.lat},${to.lon}${mode === "cycle" ? "" : `&dirflg=${mode === "walk" ? "w" : "d"}`}`);

/** The turn itself, drawn at its real angle. */
export function TurnMark({ t, size }: { t: Turn; size: number }) {
  if (t.kind === "ferry") return <Icon n="boat" fill size={size * 0.8} />;
  if (t.kind === "arrive") return <Icon n="flag-checkered" fill size={size * 0.8} />;
  const a = Math.abs(t.angle) < 20 ? 0 : t.angle, r = (a * Math.PI) / 180, back = Math.abs(a) > 150, s = a < 0 ? -1 : 1;
  const [x, y] = back ? [24 + s * 10, 34] : [24 + 15 * Math.sin(r), 25 - 15 * Math.cos(r)], turn = back ? 180 : a;
  return <svg class="turnmark" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
    <path d={back ? `M${24 - s * 8} 43V21a9 9 0 0 1 ${s * 18} 0V30` : `M24 43V25L${x.toFixed(1)} ${y.toFixed(1)}`} />
    <path d="M-7.5 2 0-6.5 7.5 2" transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${turn.toFixed(0)})`} />
  </svg>;
}
/** An arrow that points at the place, turning with the phone when the compass is on. */
function Pointer({ from, to, size = 64 }: { from: { lat: number; lon: number }; to: { lat: number; lon: number }; size?: number }) {
  const b = bearing(from, to), h = heading.value;
  return <span class="pointer" style={`width:${size}px;height:${size}px;transform:rotate(${b - (h ?? 0)}deg)`}><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 5 38 41 24 33 10 41Z" /></svg></span>;
}

export function DirectionsView() {
  const r = route.value, to = point(r.parts[1]), name = r.parts[2] || "the place on the map";
  return to ? <Directions key={r.parts[1]} to={to} name={name} /> : <><Head title="Directions" /><Empty title="This link has no place in it" text="Open a place and tap Directions there." act="Back to the map" onTap={() => go("")} /></>;
}

function Directions({ to, name }: { to: { lat: number; lon: number }; name: string }) {
  const r = route.value, key = r.parts[1], active = nav.value?.key === key ? nav.value : null, other = nav.value && !active ? nav.value : null;
  const chosenRaw = r.q.get("from"), chosen = useMemo(() => { const p = point(chosenRaw); return p && { ...p, name: chosenRaw!.split(",").slice(2).join(",") || "the point you chose" }; }, [chosenRaw]);
  const f = here.value, [snap, setSnap] = useState(f), [picking, setPicking] = useState(false), [ways, setWays] = useState<Partial<Record<Mode, Res>>>({}), [again, setAgain] = useState(0), [all, setAll] = useState(false);
  const from = chosen ?? snap, straight = from ? km(from, to) : null;
  const by = r.q.get("by"), mode: Mode = by === "walk" || by === "cycle" || by === "drive" ? by : straight === null || straight < 2.5 ? "walk" : "drive";
  const link = (o: { by?: Mode; from?: string | null }) => { const q = new URLSearchParams(); q.set("by", o.by ?? mode); const s = o.from === undefined ? chosenRaw : o.from; if (s) q.set("from", s); go(`to/${r.parts[1]}/${seg(r.parts[2] ?? "")}?${q}`, true); };
  useEffect(() => { void locate(true); }, []);
  // a new start only after really moving, so the figures do not flicker while you stand and read
  useEffect(() => { if (f && !active && (!snap || km(f, snap) > Math.max(0.05, Math.min(0.2, f.acc / 1000)))) setSnap(f); }, [f?.t, !!active]);
  const fromKey = from ? `${from.lat.toFixed(5)},${from.lon.toFixed(5)}` : "";
  useEffect(() => {
    if (!from || active) return;
    let live = true;
    for (const m of [mode, ...MODES.map((x) => x.v).filter((x) => x !== mode)]) void findWay([from.lat, from.lon], [to.lat, to.lon], m).then((w) => { if (live) setWays((o) => ({ ...o, [m]: w })); });
    return () => { live = false; };
  }, [fromKey, again, !!active]);
  const res = active ? active.way : ways[mode], way = res && typeof res !== "string" ? res : null;

  // the map
  const shown = useRef(""), sheetNow = sheetTop.value;
  useEffect(() => {
    const line = way?.points ?? null;
    map.line("way", line, { width: 6 });
    const wet = way?.turns.findIndex((t) => t.kind === "ferry") ?? -1; map.line("way-boat", line && wet >= 0 ? line.slice(way!.turns[wet].i, (way!.turns[wet + 1]?.i ?? line.length - 1) + 1) : null, { width: 4.5, dash: true }); // the boat part in dots
    const last = line?.[line.length - 1], first = line?.[0];
    map.line("way-end", last && way!.gapEnd > 25 ? [last, [to.lat, to.lon]] : !line && from ? [[from.lat, from.lon], [to.lat, to.lon]] : null, { width: 4, dash: true });
    map.line("way-start", !active && first && from && way!.gapStart > 25 ? [[from.lat, from.lon], first] : null, { width: 4, dash: true });
    const dots: Dot[] = [{ ...to, label: r.parts[2] || "Here", kind: "end" }]; if (chosen) dots.push({ ...chosen, label: chosen.name, kind: "end", color: "--ink" });
    map.dots("way", null); map.dots("way", dots); // again, so the names lie over the line
  }, [way, fromKey, !!active, name]);
  useEffect(() => () => { map.line("way", null); map.line("way-boat", null); map.line("way-end", null); map.line("way-start", null); map.dots("way", null); }, []);
  const settled = res !== undefined, want = active ? "" : `${mode}${chosenRaw ?? ""}${settled}${mapReady.value}`;
  useEffect(() => {
    if (!want || shown.current === want) return;
    const id = setTimeout(() => {
      shown.current = want;
      if (way) map.fit([...way.points, [to.lat, to.lon]], 16.5); else if (from) map.fit([[from.lat, from.lon], [to.lat, to.lon]], 16); else map.fly(to.lat, to.lon, 14);
    }, 160);
    return () => clearTimeout(id);
  }, [want, sheetNow > 0]);
  // choosing a start by touching the map
  useEffect(() => { if (!picking) return; map.onTap((p) => { tick("tap"); setPicking(false); link({ from: `${p.lat.toFixed(5)},${p.lon.toFixed(5)},the point you chose` }); }); return () => map.onTap(null); }, [picking, mode]);

  if (active) return <Guiding n={active} />;
  const arrive = way ? now.value + way.mins * 60e3 : 0, note = way && mode !== "drive" ? lightNote(to.lat, to.lon, now.value, arrive, clock) : "";
  const steps = way?.turns ?? [], dayOf = (ms: number) => Math.floor((ms + 5.5 * 3600e3) / 864e5), days = way ? dayOf(arrive) - dayOf(now.value) : 0;
  return <>
    <Head title={`To ${name}`} />
    <button type="button" class="fromline" onClick={() => { tick("select"); setPicking(!picking); }} aria-expanded={picking}>
      <span>From <b>{chosen ? chosen.name : "where you are"}</b>{!chosen && f && f.acc > 100 ? `, known only to about ${sayKm(f.acc / 1000)}` : ""}</span><em>{picking ? "Close" : "Change"}</em>
    </button>
    {(picking || (!from && (locState.value === "denied" || locState.value === "error"))) && <Starts to={to} denied={locState.value === "denied"} chosen={!!chosen} onPick={(s) => { setPicking(false); link({ from: s }); }} />}
    {!from && locState.value !== "denied" && locState.value !== "error" && <Wait text="Finding where you are" />}
    {from && <>
      <div class="modes" role="group" aria-label="How to go">{MODES.map((m) => { const w = ways[m.v]; return <button type="button" key={m.v} aria-pressed={m.v === mode} onClick={() => { tick("select"); link({ by: m.v }); }}>
        <span class="mt"><Icon n={m.icon} fill size={19} />{m.t}</span>
        {w === undefined ? <><b class="dim">…</b><i>working out</i></> : typeof w === "string" ? <><b class="dim">–</b><i>{w === "noway" ? "no way" : "not known"}</i></> : <><b>{w.mins > 1440 ? "over a day" : sayMins(w.mins)}</b><i>{sayKm(w.km)}{w.ferry ? ", with a boat" : ""}</i></>}
      </button>; })}</div>
      {res === undefined && <Wait text={roadsPart.value !== null && roadsPart.value < 1 ? `Opening the road map, ${Math.round(roadsPart.value * 100)} %` : "Working out the way"} />}
      {way && <>
        {way.ferry ? <div class="warnbox"><Icon n="boat" fill /><span><b>This way needs a boat, and its times are not known here.</b> Ask before you set out. The time above guesses 12 minutes of waiting. <button type="button" onClick={() => go("boats")}>Boats and numbers to call</button></span></div>
          : <p class="arrive">Arrive about <b class="num">{clock(arrive)}</b>{days ? ` ${days === 1 ? "tomorrow" : `in ${days} days`}` : ""}.</p>}
        {note && <p class="light"><Icon n="moon" size={18} /><span>{note}</span></p>}
        {chosen ? <Btn kind="main" wide icon="navigation-arrow" onTap={() => link({ from: null })}>Go from where you are instead</Btn>
          : <Btn kind="main" wide icon="navigation-arrow" onTap={() => startNav({ key, name, ...to }, mode, way)}>Start</Btn>}
      </>}
      {typeof res === "string" && <Away why={res} mode={mode} from={from} to={to} live={!chosen} retry={() => { setWays({}); setAgain(again + 1); }} />}
    </>}
    {way && from && way.km > 0.8 && <Row lead={<Icon n="binoculars" fill />} title="Places along this way" sub="Beaches, sights, food and drinks beside it" end={<Icon n="caret-right" size={18} />} onTap={() => go(alongRoad(r.parts[1], r.parts[2] ?? "", mode, { lat: from.lat, lon: from.lon, name: chosen?.name ?? "here" }))} />}
    {!(typeof res === "string") && <div class="elsewhere"><Btn kind="plain" onTap={() => void google(to, mode)}>Open in Google Maps</Btn></div>}
    {other && <Row title={`Still guiding you to ${other.name}`} sub="Tap to go back to it" onTap={() => go(`to/${other.key}/${seg(other.name)}?by=${other.mode}`)} end={<Icon n="caret-right" />} />}
    {way && <Sect title={steps.length > 2 ? `${steps.length - 1} steps` : "The way"}>
      <Steps way={way} name={name} upto={all ? steps.length : 40} />
      {steps.length > 41 && !all && <Btn wide onTap={() => setAll(true)}>Show all {steps.length} steps</Btn>}
      <p class="note roads">Times are estimates. Roads and paths are from OpenStreetMap, so a gate, a flood or a new road may not be on it.</p>
    </Sect>}
  </>;
}

function Steps({ way, name, upto, after = 0 }: { way: Way; name: string; upto: number; after?: number }) {
  return <>{way.turns.slice(after, upto).map((t, i) => { const p = way.points[t.i]; return <Row key={after + i} lead={<TurnMark t={t} size={30} />} title={t.kind === "arrive" ? `Arrive at ${name}` : t.text} sub={t.kind === "arrive" && way.gapEnd > 25 ? `The last ${sayKm(way.gapEnd / 1000)} has no mapped path` : undefined} end={t.kind === "arrive" ? undefined : sayKm(t.m / 1000)} onTap={() => map.fly(p[0], p[1], 17)} />; })}</>;
}

/** Places to start from when there is no GPS, or to look at another way. */
function Starts({ to, denied, chosen, onPick }: { to: { lat: number; lon: number }; denied: boolean; chosen: boolean; onPick: (s: string | null) => void }) {
  void rail.value; void towns.value;
  const st = nearStations(to, 4, 1, 40).map((s) => ({ lat: s.station.lat!, lon: s.station.lon!, name: `${s.station.name} station`, d: s.km, icon: "train" }));
  const tw = townsNear(to, 60).slice(0, 4).map((x) => ({ lat: x.t.lat, lon: x.t.lon, name: x.t.name, d: x.km, icon: "map-pin" }));
  return <Sect title="Where to start from">
    <p class="note">Touch the map, or choose one of these near the place you are going to.</p>
    {denied ? <Row lead={<Icon n="crosshair-simple" />} title="Where you are" sub="Location is off now. Tap to allow it." onTap={wantGps} /> : chosen && <Row lead={<Icon n="crosshair-simple" />} title="Where you are" onTap={() => onPick(null)} />}
    {[...st, ...tw].map((s) => <Row key={s.name} lead={<Icon n={s.icon} fill />} title={s.name} end={`${sayKm(s.d)} from it`} onTap={() => onPick(`${s.lat.toFixed(5)},${s.lon.toFixed(5)},${s.name}`)} />)}
  </Sect>;
}

/** No line to follow: the straight distance, an arrow, and other maps. */
function Away({ why, mode, from, to, live, retry }: { why: Why | "missing"; mode: Mode; from: { lat: number; lon: number }; to: { lat: number; lon: number }; live: boolean; retry: () => void }) {
  const at = live && here.value ? here.value : from, d = km(at, to), m = MODES.find((x) => x.v === mode)!;
  const [title, text]: [string, string] = why === "missing" ? ["The road map did not open", "It is needed once from the network, then it stays on the phone. Until then, this is the straight line."]
    : why === "outside" ? ["Outside the mapped roads", "There are no roads on this phone near one end of this trip. This is the straight line."]
    : [`No way found for ${m.by}`, "Another way of going may work. This is the straight line."];
  return <div class="away">
    <b class="at">{title}</b><p class="note">{text}</p>
    <div class="straight"><Pointer from={at} to={to} /><div><b class="num">{sayKm(d)}</b><span>{compassWord(bearing(at, to))} of {live ? "you" : "there"}, in a straight line</span></div></div>
    {live && heading.value === null && <p class="note">The arrow is drawn with north at the top. <button type="button" class="inline" onClick={() => void compass()}>Turn it with the phone</button></p>}
    <div class="acts"><Btn kind="main" onTap={() => void google(to, mode)}>Google Maps</Btn><Btn onTap={() => apple(to, mode)}>Apple Maps</Btn></div>
    {why === "missing" && <Btn kind="plain" onTap={retry}>Try the road map again</Btn>}
  </div>;
}

/** On the way: the next turn, large enough to read at arm's length. */
function Guiding({ n }: { n: Nav }) {
  const f = here.value, { way, p } = n, t = way.turns[p.next], on = way.turns[p.next - 1], after = way.turns[p.next + 1];
  const eta = now.value + p.secsLeft * 1000, old = f && now.value - f.t > 25_000, weak = !f || old || f.acc > 80;
  const ending = t?.kind === "arrive" && p.toNext < 15 && way.gapEnd > 40;
  let big: ComponentChildren = sayKm(p.toNext / 1000), text = t?.kind === "arrive" ? `to ${n.name}` : t?.text ?? "", mark: ComponentChildren = t && <TurnMark t={t} size={60} />;
  if (ending && f) { const d = km(f, n); big = sayKm(d); text = `${n.name} is ${compassWord(bearing(f, n))} of you. There is no mapped path for this bit.`; mark = <Pointer from={f} to={n} size={56} />; }
  if (n.phase === "arrived") { big = "You are there"; text = n.name; mark = <Icon n="flag-checkered" fill size={46} />; }
  const state = n.phase === "finding" ? "You left the line. Working out a new way." : n.phase === "lost" ? "You are off the line and no way was found from here." : weak ? "GPS is weak here, so this may lag behind you." : t && after && t.kind === "turn" && after.kind !== "arrive" && t.m < 70 ? `Then ${after.text.charAt(0).toLowerCase()}${after.text.slice(1)}` : on?.name ? `On ${on.name}` : "";
  return <div class="guiding">
    <div class="next"><span class="mark">{mark}</span><div><b class="num">{big}</b><p role="status">{text}</p></div></div>
    <p class={`state${n.phase === "finding" || n.phase === "lost" || weak ? " warn" : ""}`}>{n.phase === "arrived" ? "" : state}</p>
    <div class="left">
      {n.phase === "arrived" ? <span /> : <div class="figs3"><span><b class="num">{clock(eta)}</b>arrive</span><span><b class="num">{sayMins(p.secsLeft / 60)}</b>left</span><span><b class="num">{sayKm(p.left / 1000)}</b>to go</span></div>}
      <Btn kind={n.phase === "arrived" ? "main" : "danger"} onTap={endNav}>{n.phase === "arrived" ? "Done" : "End"}</Btn>
    </div>
    {n.phase !== "arrived" && <Sect title="After this"><Steps way={way} name={n.name} after={p.next} upto={p.next + 30} /></Sect>}
    <div class="elsewhere"><Btn kind="plain" onTap={() => void google(n, n.mode)}>Open in Google Maps</Btn></div>
  </div>;
}
