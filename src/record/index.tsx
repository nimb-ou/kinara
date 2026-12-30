// Recording a walk, a run, a ride, a paddle or a journey, and looking at it afterwards.
import type { ComponentChildren } from "preact";
import { render } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { sayKm, sayMins, wantGps } from "../app/location";
import { native, shareFile, tick } from "../app/native";
import { rail } from "../app/rail";
import { go, here, locState, now, route, toast } from "../app/state";
import { kept } from "../app/store";
import { towns } from "../guide/data";
import { follow, map, mapReady, type LatLon } from "../map/map";
import { Btn, Chips, Empty, Fig, Head, Icon, Row, Sect, Wait } from "../ui/kit";
import { awake } from "./awake";
import { fastestKm, gpx, measure, profile, splits, type Kind, type Meter, type P } from "./meter";
import { beat, byPage, finish, kindNow, meter, open, pause, placeAt, recording, remove, rename, resume, start, stoppedAt, tracks, type Full } from "./rec";
import "./record.css";
import { clock, day, dist, dur, KINDS, rate, totals, type Saved } from "./words";
export { recording } from "./rec";

// a track with pauses is several lines on the map
let drawn = 0;
function draw(pieces: LatLon[][] | null) {
  const p = (pieces ?? []).filter((x) => x.length > 1), show = p.length > 30 ? [...p.slice(0, 29), p.slice(29).flat()] : p;
  show.forEach((x, i) => map.line(`track-${i}`, x, { width: 5 }));
  for (let i = show.length; i < drawn; i++) map.line(`track-${i}`, null);
  drawn = show.length;
}
/** Needs a finger kept on it, so a pocket cannot press it. With a keyboard or a screen reader: press twice. */
function Hold({ children, holding, onDone, cls }: { children: ComponentChildren; holding: string; onDone: () => void; cls: string }) {
  const [on, setOn] = useState(false), [sure, setSure] = useState(false), t = useRef(0);
  const end = () => { clearTimeout(t.current); setOn(false); };
  useEffect(() => () => clearTimeout(t.current), []);
  useEffect(() => { if (!sure) return; const id = setTimeout(() => setSure(false), 4000); return () => clearTimeout(id); }, [sure]);
  return <button type="button" class={`btn hold ${cls}${on ? " on" : ""}`} onPointerDown={(e) => { if (e.button) return; tick("select"); setOn(true); t.current = window.setTimeout(() => { setOn(false); tick("success"); onDone(); }, 900); }} onPointerUp={end} onPointerLeave={end} onPointerCancel={end} onContextMenu={(e) => e.preventDefault()}
    onClick={(e) => { if (e.detail !== 0) return; if (sure) onDone(); else setSure(true); }}><i /><span>{on ? holding : sure ? "Press again" : children}</span></button>;
}
const gpsLine = () => {
  const f = here.value, s = locState.value;
  if (s === "denied") return { bad: true, t: "Location is off for Kinara. Without it nothing can be recorded." };
  if (f && now.value - f.t < 40_000) return f.acc <= 40 ? { bad: false, t: `GPS is good, within ${Math.round(f.acc)} m` } : { bad: true, t: `GPS is rough, within ${sayKm(f.acc / 1000)}. It gets better under open sky.` };
  if (s === "error") return { bad: true, t: "No GPS yet. It gets better under open sky." };
  return s === "off" ? { bad: false, t: "The phone will ask for your location when you start." } : { bad: false, t: "Looking for GPS" };
};
/** Moving time that never steps back while you look at it. */
function useClock() {
  const [, again] = useState(0), top = useRef({ id: "", s: 0 }), r = recording.value; void beat.value;
  useEffect(() => { if (!r || r.paused) return; const id = setInterval(() => again((x) => x + 1), 1000); return () => clearInterval(id); }, [r?.id, r?.paused]);
  if (!r) return 0;
  const last = meter.line[meter.line.length - 1], more = meter.moving && !r.paused && last ? Math.min(15, Math.max(0, (Date.now() - last.t) / 1000)) : 0;
  if (top.current.id !== r.id) top.current = { id: r.id, s: 0 };
  return (top.current.s = Math.max(top.current.s, r.secs + more));
}

const kindPick = kept<Kind>("rec.kind", "walk");
export function RecordView() { return recording.value ? <Live /> : <Ready />; }

function Ready() {
  const kind = kindPick.value, gps = gpsLine(), list = tracks.value, sums = totals(list, now.value), [all, setAll] = useState(false), got = !!here.value, ready = mapReady.value;
  useEffect(() => { const f = here.peek(); if (f && ready && (map.center?.zoom ?? 0) < 11) map.fly(f.lat, f.lon, 15); }, [got, ready]);
  return <>
    <Head title="Record" noBack />
    <div class="kinds" role="group" aria-label="What to record">{(Object.keys(KINDS) as Kind[]).map((k) => <button type="button" key={k} aria-pressed={k === kind} onClick={() => { tick("select"); kindPick.value = k; }}><Icon n={KINDS[k].icon} size={26} />{KINDS[k].t}</button>)}</div>
    {kind === "travel" && <p class="note kindnote">For a bus, a train, a boat or a taxi.</p>}
    {locState.value === "denied" ? <button type="button" class="btn main wide recstart" onClick={wantGps}>Use GPS</button> : <button type="button" class="btn main wide recstart" onClick={() => { tick("tap"); follow.value = "off"; void start(kind); }}>Start {KINDS[kind].t.toLowerCase()}</button>}
    <p class={`gps${gps.bad ? " bad" : ""}`} role="status">{gps.t}</p>
    {!native && <p class="note">In a browser the screen must stay on while you record. It stops when the phone is locked or you open another app.</p>}
    {sums.length > 0 && <Sect title="Totals"><table class="sums"><thead><tr><th><span class="sr">Kind</span></th><th>This week</th><th>In all</th></tr></thead><tbody>{sums.map((s) => <tr key={s.kind}><th>{KINDS[s.kind].t}</th>{[s.week, s.all].map((x, i) => <td key={i}>{x.n ? <><b>{sayKm(x.km)}</b><span>{sayMins(x.secs / 60)}</span></> : <span>none</span>}</td>)}</tr>)}</tbody></table></Sect>}
    {list.length > 0 ? <Sect title="Your tracks">{(all ? list : list.slice(0, 20)).map((t) => <Row key={t.id} lead={<Icon n={KINDS[t.kind].icon} size={24} />} title={t.name} sub={`${day(t.started)}, ${sayMins(t.secs / 60)} moving`} end={sayKm(t.km)} onTap={() => go(`track/${t.id}`)} />)}{list.length > 20 && !all && <Btn wide onTap={() => setAll(true)}>Show all {list.length} tracks</Btn>}</Sect>
      : <p class="note first">Your tracks will be listed here. They stay on this phone.</p>}
  </>;
}

function Live() {
  const r = recording.value!, kind = kindNow(), secs = useClock(), gps = gpsLine(), v = rate(kind, r.paused ? 0 : meter.speed), avg = rate(kind, meter.secs > 20 ? (meter.km * 1000) / meter.secs : 0), [ending, setEnding] = useState(false);
  const n = meter.line.length;
  useEffect(() => { draw(meter.pieces()); }, [n, r.id]);
  useEffect(() => () => draw(null), []);
  // opened again after a restart, or from another page: back to you, close enough to see the line grow
  const got = !!here.value, ready = mapReady.value;
  useEffect(() => { const f = here.peek(); if (!f || !ready || follow.peek() !== "off") return; map.fly(f.lat, f.lon, 16.5); const t = setTimeout(() => (follow.value = "follow"), 680); return () => clearTimeout(t); }, [got, ready]);
  const done = async () => { setEnding(true); const id = await finish(); if (id) go(`track/${id}`, true); else { setEnding(false); toast("No GPS points came in, so there was nothing to save."); } };
  return <div class="live">
    <p class="what"><i class={r.paused ? "" : "live"} /><b>{r.paused ? "Paused" : KINDS[kind].ing}</b><span class={gps.bad ? "bad" : ""}>{here.value && !gps.bad ? `GPS within ${Math.round(here.value.acc)} m` : gps.bad ? (locState.value === "denied" ? "Location is off" : "GPS is weak") : gps.t}</span></p>
    <div class="far"><b class="num">{dist(r.km)}</b><span>km</span></div>
    <div class="figs3r"><Fig v={dur(secs)} u="moving" /><Fig v={v.v} u={`${v.u} now`} /><Fig v={avg.v} u={`${KINDS[kind].pace ? "" : "km/h "}on average`} />{kind !== "travel" && kind !== "paddle" && meter.hasAlt && meter.climb >= 8 && <Fig v={`~${Math.round(meter.climb / 5) * 5}`} u="m climbed" />}</div>
    {locState.value === "denied" && !r.paused && <><p class="warnbox"><Icon n="warning" /><span>Location is off for Kinara, so nothing is being recorded now. What you have so far is safe.</span></p><Btn kind="main" icon="crosshair-simple" onTap={wantGps}>Use GPS</Btn></>}
    {stoppedAt.value !== null && <p class="warnbox"><Icon n="warning" /><span>Recording stopped at {clock(stoppedAt.value)} when Kinara was closed. Nothing before that is lost. Go on, or finish it here.</span></p>}
    {ending ? <Wait text="Saving" /> : <div class="acts">
      {r.paused ? <Btn kind="main" icon="play" onTap={() => void resume()}>Go on</Btn> : <Btn icon="pause" onTap={() => void pause()}>Pause</Btn>}
      <Hold cls="danger" holding="Keep holding" onDone={() => void done()}>Hold to finish</Hold>
    </div>}
    <Btn kind="plain" icon="moon" onTap={openBlack}>Black screen with large figures</Btn>
    {byPage() && <p class={`note${awake.value === "no" ? " warnnote" : ""}`}>{awake.value === "no" ? "This browser does not let Kinara keep the screen on. In Settings, Display and Brightness, set Auto-Lock to Never until you finish." : "Keep this page open and the screen on. A browser stops recording when the phone is locked."}</p>}
    {native && !byPage() && <p class="note">You can lock the phone. It goes on recording.</p>}
  </div>;
}

/** Almost all black: saves the battery, and touches do nothing but the one that opens it again. */
function openBlack() {
  const el = document.createElement("div"); el.className = "black"; document.body.append(el);
  const was = document.activeElement as HTMLElement | null, close = () => { removeEventListener("keydown", key); render(null, el); el.remove(); was?.focus?.(); }, key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
  addEventListener("keydown", key); el.addEventListener("touchmove", (e) => e.preventDefault(), { passive: false });
  render(<Black close={close} />, el);
}
function Black({ close }: { close: () => void }) {
  const r = recording.value, secs = useClock(), v = rate(kindNow(), r && !r.paused ? meter.speed : 0), [, again] = useState(0);
  useEffect(() => { const id = setInterval(() => again((x) => x + 1), 20_000); return () => clearInterval(id); }, []);
  useEffect(() => { if (!r) close(); }, [!r]);
  if (!r) return null;
  const nudge = (Math.floor(Date.now() / 60e3) % 5) * 6; // moves a little each minute, kind to the screen
  return <div class="blackin" role="dialog" aria-label="Black screen" style={`transform:translateY(${nudge}px)`}>
    <p class="btime">{clock(Date.now())}{r.paused ? ", paused" : ""}</p>
    <b class="bkm num">{dist(r.km)}<small>km</small></b>
    <b class="bsm num">{dur(secs)}<small>moving</small></b>
    <b class="bsm num">{v.v}<small>{v.u}</small></b>
    <Hold cls="bopen" holding="Keep holding" onDone={close}>Hold to go back</Hold>
  </div>;
}

export function TrackView() {
  const id = route.value.parts[1] ?? "", [full, setFull] = useState<Full | null | undefined>(undefined);
  useEffect(() => { let live = true; setFull(undefined); open(id).then((f) => { if (live) setFull(f); }).catch(() => { if (live) setFull(null); }); return () => { live = false; }; }, [id]);
  const info = tracks.value.find((t) => t.id === id) ?? full?.info;
  if (full === undefined) return <><Head title={info?.name ?? "Track"} home="record" /><Wait text="Opening the track" /></>;
  if (!full || !info) return <><Head title="Track" home="record" /><Empty title="This track is not on this phone" text="It may have been deleted, or recorded on another phone." act="See your tracks" onTap={() => go("record", true)} /></>;
  return <Track full={full} info={info} key={id} />;
}
function Track({ full, info }: { full: Full; info: Saved }) {
  const [m] = useState<Meter>(() => measure(info.kind, full.points, full.pauses)), [edit, setEdit] = useState<string | null>(null), [all, setAll] = useState(false);
  const line = m.line, a = line[0], b = line[line.length - 1], k = KINDS[info.kind];
  void rail.value; void towns.value; // names appear once these are loaded
  const from = a && placeAt(a), to = b && placeAt(b);
  useEffect(() => {
    if (!a) return; const p = m.pieces(); draw(p);
    map.dots("track", [{ lat: a.lat, lon: a.lon, label: "Start", kind: "end", color: "--good" }, { lat: b.lat, lon: b.lon, label: "Finish", kind: "end", color: "--ink" }]);
    const t = setTimeout(() => map.fit(p.flat(), 16.5), 160);
    return () => { clearTimeout(t); draw(null); map.dots("track", null); };
  }, []);
  const avg = rate(info.kind, info.secs > 0 ? (info.km * 1000) / info.secs : 0), sp = info.kind === "travel" ? [] : splits(line), best = fastestKm(line), quick = Math.min(...sp.filter((s) => s.m === 1000).map((s) => s.secs));
  const save = () => { const n = edit?.trim(); if (n) rename(info.id, n.slice(0, 80)); setEdit(null); };
  const share = () => { const cuts = full.pauses, pieces: P[][] = [[]]; let c = 0; for (const p of full.points) { while (c < cuts.length && p[0] > cuts[c][0]) { c++; pieces.push([]); } pieces[pieces.length - 1].push(p); } void shareFile(`${info.name.replace(/[^\w ,.-]+/g, "").trim() || "track"}.gpx`, "application/gpx+xml", gpx(info.name, info.kind, full.points, pieces)); };
  return <>
    {edit === null ? <Head title={info.name} sub={`${day(info.started)}, ${clock(info.started)} to ${clock(info.ended)}`} home="record" end={<Btn kind="plain" icon="pencil-simple" label="Rename" onTap={() => setEdit(info.name)} />} />
      : <form class="renaming" onSubmit={(e) => { e.preventDefault(); save(); }}><input aria-label="Name of this track" value={edit} maxLength={80} enterkeyhint="done" ref={(el) => { if (el && document.activeElement !== el) { el.focus(); el.select(); } }} onInput={(e) => setEdit(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === "Escape") setEdit(null); }} /><Btn kind="main" onTap={save}>Save</Btn><Btn kind="plain" icon="x" label="Do not rename" onTap={() => setEdit(null)} /></form>}
    {(from || to) && <p class="ends">{from === to || !from || !to ? `Near ${from ?? to}` : <>From near <b>{from}</b> to near <b>{to}</b></>}</p>}
    <div class="figs trackfigs"><Fig v={dist(info.km)} u="km" /><Fig v={dur(info.secs)} u="moving" /><Fig v={avg.v} u={avg.u} /><Fig v={dur((info.ended - info.started) / 1000)} u="in all" />{best !== null && info.kind !== "travel" && <Fig v={k.pace ? dur(best) : (3600 / best).toFixed(1)} u={k.pace ? "fastest km" : "km/h, fastest km"} />}{info.climb !== null && info.climb >= 8 && info.kind !== "travel" && info.kind !== "paddle" && <Fig v={`~${Math.round(info.climb / 5) * 5}`} u="m climbed, roughly" />}</div>
    {!line.length && <p class="warnbox"><Icon n="warning" /><span>The points of this track are not on this phone any more, so there is no line to draw. The figures are from when it was saved.</span></p>}
    <div class="acts"><Btn icon="share-network" onTap={share} disabled={!full.points.length}>Share as GPX</Btn><Btn kind="danger" icon="trash" label="Delete this track" onTap={() => { remove(info.id); go("record", true); }} /></div>
    <Profile m={m} kind={info.kind} />
    {info.km >= 1 && sp.length > 0 && <Sect title={`Each km, ${k.pace ? "time" : "speed"}`}><ol class="splits">{(all ? sp : sp.slice(0, 12)).map((s, i) => { const v = s.m / s.secs, w = Math.min(1, v / (1000 / quick || v)); return <li key={i}><span class="kn num">{s.m === 1000 ? i + 1 : sayKm(s.m / 1000)}</span><span class="track"><i class={s.m === 1000 && s.secs === quick && sp.length > 2 ? "best" : ""} style={`width:${Math.max(4, w * 100).toFixed(1)}%`} /></span><span class="kt num">{k.pace ? dur(s.m === 1000 ? s.secs : 1000 / v) : `${(v * 3.6).toFixed(1)} km/h`}</span></li>; })}</ol>{sp.length > 12 && !all && <Btn wide onTap={() => setAll(true)}>Show all {sp.length}</Btn>}</Sect>}
  </>;
}
/** Speed or height along the way. Slide a finger over it to read a point. */
function Profile({ m, kind }: { m: Meter; kind: Kind }) {
  const [data] = useState(() => profile(m.line)), alts = data.map((d) => d.alt).filter((x): x is number => x !== null), hilly = kind !== "paddle" && alts.length > data.length * 0.8 && Math.max(...alts) - Math.min(...alts) > 15;
  const [what, setWhat] = useState<"speed" | "height">("speed"), [at, setAt] = useState<number | null>(null);
  if (data.length < 5) return null;
  const W = 340, H = 92, ys = data.map((d) => (what === "speed" ? d.kmh : (d.alt ?? 0))), lo = what === "speed" ? 0 : Math.min(...ys), hi = Math.max(...ys, lo + 1), end = m.line[m.line.length - 1].d;
  const x = (i: number) => (data[i].d / end) * W, y = (v: number) => H - ((v - lo) / (hi - lo)) * (H - 8), path = data.map((_, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(ys[i]).toFixed(1)}`).join("");
  const say = (v: number) => (what === "speed" ? `${v.toFixed(v < 10 ? 1 : 0)} km/h` : `about ${Math.round(v)} m`);
  const move = (e: PointerEvent) => { const r = (e.currentTarget as Element).getBoundingClientRect(), d = ((e.clientX - r.left) / r.width) * end; let b = 0; data.forEach((p, i) => { if (Math.abs(p.d - d) < Math.abs(data[b].d - d)) b = i; }); setAt(b); };
  return <Sect title={hilly ? undefined : "Speed along the way"}>
    {hilly && <Chips label="What to show" value={what} onChange={setWhat} options={[{ v: "speed", t: "Speed" }, { v: "height", t: "Height" }]} />}
    <p class="read num" aria-hidden="true">{at === null ? `Up to ${say(hi)}` : `${say(ys[at])} at ${sayKm(data[at].d / 1000)}`}</p>
    <svg class="profile" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${what === "speed" ? "Speed" : "Height"} over ${sayKm(end / 1000)}, up to ${say(hi)}`} onPointerDown={move} onPointerMove={move} onPointerLeave={() => setAt(null)}>
      <path class="fill" d={`${path}L${x(data.length - 1).toFixed(1)} ${H}L${x(0).toFixed(1)} ${H}Z`} /><path class="ln" d={path} />{at !== null && <path class="cross" d={`M${x(at).toFixed(1)} 0V${H}`} />}
    </svg>
    <p class="ax num"><span>0</span><span>{sayKm(end / 1000)}</span></p>
  </Sect>;
}
