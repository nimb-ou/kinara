// Trains: from a station, on any day at any time, either to one place or to wherever they go.
import { useEffect, useMemo, useState } from "preact/hooks";
import { km, lastFix, sayKm, sayMins, wantGps } from "../app/location";
import { tick } from "../app/native";
import { nearStations, rail } from "../app/rail";
import { go, here, locState, now, route, seg } from "../app/state";
import { dayNo } from "../core/days";
import { fmtTime } from "../core/format";
import type { Network, Station } from "../core/network";
import { aroundPath } from "../app/types";
import { near, type Found } from "../places/data";
import { WORTH } from "../places/cats";
import { loadPhotos, worthIt } from "../places/photos";
import { Btn, Chips, Empty, Head, Icon } from "../ui/kit";
import type { Dot } from "../map/map";
import { dayQuery, isOld, StationChange, timeWord } from "./change";
import { seatShort } from "./kinds";
import { clock, dateFull, dayAt, dayNum, dayShort, dotAt, inShort, Need, path, shortName, townOwn, townsAt, townShort, useDrawn, weekMinute } from "./parts";
import { PickStation, used } from "./pick";
import { board, DAY, lastDirect, plan, reach, seatIn, startOf, type Journey, type Leaving, type Reached } from "./plan";
import { kindAt, noAt } from "./renum";
import { leavesAt, offAt, riding, ridingTrain, status, toCome } from "./riding";
import { GotOff } from "./RidingView";

/** The page's address is its whole state, so back, and coming back later, show the same thing. */
function useAsk() {
  const r = route.value, q = r.q, net = rail.value;
  const from = r.parts[1] === "from" || r.parts[1] === "go" ? r.parts[2] : "-", to = r.parts[1] === "go" ? (r.parts[3] ?? "") : "";
  const wk = weekMinute(now.value), today = Math.floor(wk / DAY), d = q.get("day"), chosen = d !== null && /^[0-6]$/.test(d) ? today + ((Number(d) - today % 7 + 7) % 7) : today;
  const isToday = chosen === today, hm = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(q.get("at") ?? ""), t = hm && isToday && Number(hm[1]) * 60 + Number(hm[2]) < wk % DAY ? null : hm; // over for today: now
  const min = t ? Number(t[1]) * 60 + Number(t[2]) : isToday ? wk % DAY : 5 * 60;
  const at = chosen * DAY + min;
  const f = here.value ?? recentFix(), cell = f ? `${f.lat.toFixed(3)},${f.lon.toFixed(3)}` : "";
  const near = useMemo(() => (f && from === "-" ? (nearStations(f, 1)[0] ?? null) : null), [net, from, cell]);
  const by = useMemo(() => new Map(net?.stations.map((s) => [s.code, s]) ?? []), [net?.stations]);
  const src = from === "-" ? (near?.station ?? null) : (by.get(from) ?? null), dst = to ? (by.get(to) ?? null) : null;
  const all = q.get("all") === "1";
  const open = (o: { from?: string; to?: string; [k: string]: string | null | undefined }, replace = true) => {
    const p = new URLSearchParams(q); p.delete("pick");
    for (const [k, v] of Object.entries(o)) if (k !== "from" && k !== "to") { if (v) p.set(k, v); else p.delete(k); }
    const a = o.from ?? from, b = o.to ?? to, qs = p.toString().replace(/%3A/g, ":");
    go((b ? `trains/go/${seg(a)}/${seg(b)}` : a === "-" ? "trains" : `trains/from/${seg(a)}`) + (qs ? `?${qs}` : ""), replace);
  };
  return { from, to, near, src, dst, at, wk, today, chosen, isToday, timed: !!t, all, q, open, badFrom: from !== "-" && !src, badTo: !!to && !dst };
}
type Asked = ReturnType<typeof useAsk>;
/** Before GPS answers: where you were in the last six hours. */
const recentFix = () => { const f = lastFix(); return f && now.value - f.t < 6 * 3_600_000 ? f : null; };

export function TrainsView() {
  const a = useAsk(), pick = a.q.get("pick");
  if (pick) return <PickStation key={pick} to={pick === "to"} onPick={(c) => a.open(pick === "to" ? { to: c } : { from: c })} onNone={() => a.open(pick === "to" ? { to: "" } : { from: "-" })} />;
  return <div class="tr"><Head title="Trains" noBack={!a.to && a.from === "-"} home="trains" end={<button type="button" class="rly-switch" role="switch" aria-checked={!a.all} onClick={() => { tick("select"); a.open({ all: a.all ? null : "1" }); }}><span>Unreserved only</span><i /></button>} /><OnNow /><Ends a={a} /><When a={a} />
    <Need>{() => (a.badFrom || a.badTo ? <Empty title="No such station" text={`There is no station with the code ${a.badFrom ? a.from : a.to}.`} act="Choose a station" onTap={() => a.open({ pick: a.badFrom ? "from" : "to" }, false)} />
      : !a.src ? <NoStart a={a} /> : a.dst ? (a.dst === a.src ? <Empty title="From and to are the same station" /> : <Ways a={a} src={a.src} dst={a.dst} />) : <Anywhere a={a} src={a.src} />)}</Need></div>;
}
/** You are on a train now: the way back to it. */
export function OnNow() {
  const r = riding.value, t = ridingTrain.value, s = status.value, net = rail.value;
  if (!r || !t || !s || !net) return null;
  if (offAt.value) return <GotOff />;
  const n = s.ahead[0], alarm = r.alarm && !r.alarm.rang ? `, alarm before ${shortName(r.alarm)}` : "";
  if (toCome.value) return <button type="button" class="rly-onnow" onClick={() => go("riding")}><Icon n="train" fill size={22} /><span><b>{noAt(net, t, dayNo(r.start))} {dayAt(weekMinute(leavesAt(r, t)), weekMinute(now.value))}</b>From {shortName(net.stations[t.st[s.at]])}{alarm}</span><Icon n="caret-right" size={18} /></button>;
  return <button type="button" class="rly-onnow" onClick={() => go("riding")}><Icon n="train" fill size={22} /><span><b>On {noAt(net, t, dayNo(r.start))}{alarm}</b>{n ? `Next ${shortName(net.stations[t.st[n.j]])}, about ${fmtTime(n.eta)}` : "At its last station"}</span><Icon n="caret-right" size={18} /></button>;
}
function Ends({ a }: { a: Asked }) {
  const net = rail.value;
  return <div class="rly-ends">
    <button type="button" class="rly-end" onClick={() => { tick("select"); a.open({ pick: "from" }, false); }}><i class="rly-ring" /><span class="rly-w">From</span><span class="rly-v"><b>{a.src?.name ?? (a.from === "-" ? "Choose a station" : a.from)}</b>{a.near && <small>nearest, {sayKm(a.near.km)}</small>}</span></button>
    <button type="button" class="rly-end" onClick={() => { tick("select"); a.open({ pick: "to" }, false); }}><i class="rly-ring" /><span class="rly-w">To</span><span class="rly-v"><b class={a.to ? "" : "rly-any"}>{a.dst?.name ?? (a.to || "Anywhere")}</b></span></button>
    <button type="button" class="rly-swap" aria-label="Swap from and to" disabled={!a.dst || !net} onClick={() => { tick("select"); a.open({ from: a.to, to: a.src?.code ?? "" }); }}><Icon n="arrows-down-up" size={22} /></button>
  </div>;
}
function When({ a }: { a: Asked }) {
  const days = Array.from({ length: 7 }, (_, i) => ({ v: a.today + i, t: i === 0 ? "Today" : i === 1 ? "Tomorrow" : dayNum(a.today + i) }));
  return <>
    <div class="rly-when"><label class="rly-time"><Icon n="clock" size={18} /><span>{a.isToday && !a.timed ? "Now" : fmtTime(a.at)}</span><Icon n="caret-down" size={16} /><input type="time" aria-label="Leaving at or after" value={fmtTime(a.at)} onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* opens by itself */ } }} onChange={(e) => { const v = e.currentTarget.value, over = a.isToday && v && Number(v.slice(0, 2)) * 60 + Number(v.slice(3)) < a.wk % DAY; a.open({ at: v || null, ...(over && { day: String((a.today + 1) % 7) }) }); }} /></label>
      {a.timed && <button type="button" class="rly-reset" aria-label={a.isToday ? "Back to now" : "Back to 05:00"} onClick={() => a.open({ at: null })}><Icon n="x" size={16} /></button>}
      <Chips label="Day" options={days} value={a.chosen} onChange={(d) => a.open({ day: d === a.today ? null : String(d % 7) })} /></div>
  </>;
}
function NoStart({ a }: { a: Asked }) {
  const s = locState.value;
  if (here.value) return <Empty title="No station within 60 km" text="Choose where you want to start." act="Choose a station" onTap={() => a.open({ pick: "from" }, false)} />;
  return <><Empty title={s === "asking" ? "Looking for GPS" : s === "denied" ? "Location is off" : "Where are you starting?"} text={s === "denied" ? "Choose a station, or allow location." : "Choose a station, or let the app find the nearest one."} act="Choose a station" onTap={() => a.open({ pick: "from" }, false)} />{s !== "asking" && <Btn icon="crosshair-simple" onTap={wantGps}>Use where I am</Btn>}</>;
}

const FULL = new Set(["Keralam", "Tamil Nadu", "Karnataka", "Goa", "Puducherry"]), CHENNAI = { lat: 13.0827, lon: 80.2757 };
/** What the list does not have at these stations: local trains outside the south, and Chennai's suburban ones. */
export function Lacks({ at }: { at: Station[] }) {
  const out = at.find((s) => !FULL.has(s.state)), emu = at.some((s) => s.lat !== null && km(s as { lat: number; lon: number }, CHENNAI) < 70);
  return out ? <p class="note rly-foot">Few local trains are listed outside Kerala, Tamil Nadu, Karnataka and Goa. Ask at {out.name} for those.</p> : emu ? <p class="note rly-foot">Chennai’s suburban (EMU) trains are not in this list. Ask at the station.</p> : null;
}

// ---------------------------------------------------------------- no destination
/** Stops ahead worth naming: guide towns first; elsewhere in India the busiest stations. */
export function worth(net: Network, l: Leaving, most = 4) {
  const t = l.train, guide: { st: Station; m: number }[] = [], big: { st: Station; m: number }[] = [], seen = new Set<string>([shortName(net.stations[t.st[l.j]])]);
  for (let j = l.j + 1; j < t.st.length; j++) {
    const st = net.stations[t.st[j]], n = shortName(st), m = l.dep + t.arr[j] - t.dep[l.j];
    if (seen.has(n)) continue; seen.add(n);
    if (townsAt(st.code).length) guide.push({ st, m }); else if (j < t.st.length - 1) big.push({ st, m });
  }
  const pick = guide.length ? guide.slice(0, most) : big.sort((a, b) => b.st.halts - a.st.halts).slice(0, 3).sort((a, b) => a.m - b.m);
  return { pick, more: Math.max(0, guide.length - most), end: { st: net.stations[t.st[t.st.length - 1]], m: l.dep + t.arr[t.st.length - 1] - t.dep[l.j] } };
}
export function LeaveRow({ net, l, wk, short, mark }: { net: Network; l: Leaving; wk: number; short?: boolean; /** no notice stands over this list */ mark?: boolean }) {
  const w = worth(net, l, short ? 3 : 4), mins = l.dep - wk, t = l.train, code = net.stations[t.st[l.j]].code, word = timeWord(net, t, l.j, mark ? Math.floor(l.dep / DAY) : undefined), run = startOf(t, l.j, l.dep);
  return <button type="button" class="rly-leave" onClick={() => { tick("select"); go(`train/${t.no}?from=${code}&on=${dayQuery(Math.floor(l.dep / DAY))}`); }}>
    <span class="rly-when1"><b class="num">{fmtTime(l.dep)}</b><small>{mins < 0 ? "was due" : mins === 0 ? "now" : mins < 600 ? inShort(mins) : dayShort(Math.floor(l.dep / DAY))}</small></span>
    <span class="rly-what"><b>{shortName(w.end.st)}</b><span class="rly-k">{kindAt(net, t, run)} {noAt(net, t, run)}{!short && `, ${seatShort(t, l.seat)}`}</span>{word && <span class="rly-new">{word}</span>}
      {w.pick.length > 0 && <span class="rly-via">{w.pick.map((x, i) => <span key={x.st.code}>{i > 0 && ", "}<span class="rly-nb">{shortName(x.st)} <span class="num">{fmtTime(x.m)}</span></span></span>)}{w.more > 0 && ` and ${w.more} more`}</span>}
      {!short && !t.days && <span class="rly-old">Running days not known. Ask at the station.</span>}</span>
    <Icon n="caret-right" size={16} /></button>;
}
/** What is worth a look near a station, in one line: the names of the best three, and the way to all of it. */
function NearIt({ s }: { s: Station }) {
  const [l, set] = useState<Found[]>([]), at = s.lat !== null && s.lon !== null ? { lat: s.lat, lon: s.lon } : null;
  useEffect(() => { set([]); if (!at) return; let on = true; void Promise.all([near(at, { cats: WORTH, km: 8, limit: 60, by: "best" }), loadPhotos().catch(() => {})]).then(([x]) => on && set(x.filter((f) => !f.spot.rough && worthIt(f.spot)).slice(0, 3)), () => {}); return () => { on = false; }; }, [s.code]);
  if (!at || !l.length || (here.value && km(here.value, at) < 3)) return null; // where you are, the first screen says it
  return <button type="button" class="rly-near" onClick={() => { tick("select"); go(aroundPath(at, shortName(s))); }}><Icon n="compass" size={20} /><span><b>Near {shortName(s)}</b><i>{l.map((f) => `${f.spot.name}, ${sayKm(f.km)}`).join("; ")}</i></span><Icon n="caret-right" size={16} /></button>;
}
const roundUp = (m: number) => Math.ceil(m / 60) * 60;

function Anywhere({ a, src }: { a: Asked; src: Station }) {
  const net = rail.value!, view = a.q.get("v") === "far" ? "far" : "next";
  return <><NearIt s={src} /><div class="rly-two" role="tablist">{([["next", "Leaving next"], ["far", "Where can I get to"]] as const).map(([v, t]) => <button type="button" role="tab" key={v} aria-selected={view === v} onClick={() => { tick("select"); a.open({ v: v === "far" ? v : null }); }}>{t}</button>)}</div>
    {view === "next" ? <Next a={a} net={net} src={src} /> : <Far a={a} net={net} src={src} />}</>;
}
function Next({ a, net, src }: { a: Asked; net: Network; src: Station }) {
  const [n, setN] = useState(10), key = `${src.code}${a.chosen}${a.all}${a.timed}`;
  useEffect(() => { setN(10); setLate(false); }, [key]);
  const rows = useMemo(() => board(net, src.i, a.at, !a.all), [net, src, a.at, a.all]);
  // trains are often late: what was due in the last hour may still come
  const [late, setLate] = useState(false), due = useMemo(() => (a.isToday && !a.timed ? board(net, src.i, a.at - 60, !a.all).filter((l) => l.dep < a.at) : []), [net, src, a.at, a.all, a.isToday, a.timed]);
  const mark = !isOld(net, rows.map((l) => l.train), a.chosen);
  const sibs = net.placeOf[src.i].stations.filter((s) => s !== src.i && net.stations[s].halts > 20).slice(0, 3).map((s) => net.stations[s]);
  const dots = useMemo(() => {
    const m = new Map<string, Dot>(), me = dotAt(src, "end", src.name); if (me) m.set(src.code, me);
    for (const l of rows.slice(0, 20)) for (let j = l.j + 1; j < l.train.st.length; j++) { const s = net.stations[l.train.st[j]]; if (m.has(s.code) || !townsAt(s.code).length) continue; const d = dotAt(s, "stop", `${shortName(s)} ${fmtTime(l.dep + l.train.arr[j] - l.train.dep[l.j])}`); if (d) m.set(s.code, d); }
    return [...m.values()];
  }, [rows, townsAt(src.code)]);
  useDrawn([], dots, `next${key}`, (c) => c !== src.code && a.open({ to: c }, false));
  return <>
    <StationChange net={net} trains={rows.map((l) => l.train)} name={src.name} day={a.chosen} today={a.today} />
    {due.length > 0 && (late ? <div class="rly-list rly-due">{due.map((l) => <LeaveRow key={`${l.train.no}${l.dep}`} net={net} l={l} wk={a.wk} mark={mark} />)}</div> : <button type="button" class="rly-earlier" onClick={() => setLate(true)}><Icon n="caret-up" size={16} />{due.length} due in the last hour, may still come</button>)}
    {rows.length === 0 ? <Empty title={a.all ? "No train leaves here in the next 24 hours" : "No unreserved train in the next 24 hours"} text={a.all ? "Choose another day, or another station." : "Some trains here may carry reserved coaches only."} act={a.all ? undefined : "Show reserved trains too"} onTap={() => a.open({ all: "1" })} />
      : <div class="rly-list">{rows.slice(0, n).map((l, i) => <div key={`${l.train.no}${l.dep}`}>{(i ? Math.floor(rows[i - 1].dep / DAY) : Math.floor(a.at / DAY)) !== Math.floor(l.dep / DAY) && <h3 class="rly-dayh">{dateFull(Math.floor(l.dep / DAY))}</h3>}<LeaveRow net={net} l={l} wk={a.wk} mark={mark} /></div>)}</div>}
    {rows.length > n && <Btn wide onTap={() => setN(n + 15)}>Show later trains</Btn>}
    {sibs.length > 0 && <div class="rly-sibs"><p class="note">Other stations in {net.placeOf[src.i].name}</p>{sibs.map((s) => <Btn key={s.code} onTap={() => { used(s.code); a.open({ from: s.code }); }}>{s.name}</Btn>)}</div>}
    {rows.length > 0 && <p class="note rly-foot">Planned times, in India time. Long-distance trains are often late. “Usually has general coaches” goes by the kind of train; “has” was read on a page about that train.</p>}
    <Lacks at={[src]} />
    <button type="button" class="rly-more" onClick={() => go("tickets")}>Unreserved ticket rules</button>
  </>;
}
function Far({ a, net, src }: { a: Asked; net: Network; src: Station }) {
  const [n, setN] = useState(25);
  const limits = [2, 4, 6, 9, 12, 24].map((h) => roundUp(a.at + h * 60)), want = Number(a.q.get("by") ?? 6), i = Math.max(0, [2, 4, 6, 9, 12, 24].indexOf(want)), latest = limits[i];
  const rows = useMemo(() => {
    const all = reach(net, { from: src.i, at: a.at, unreserved: !a.all, latest }, (s) => townsAt(net.stations[s].code).length > 0 || net.stations[s].halts >= 90);
    const seen = new Set<string>([net.placeOf[src.i].id]);
    // one line a city, at whichever of its stations comes first; towns of the guide keep their own
    return all.filter((r) => { const st = net.stations[r.station], id = townOwn(st.code)?.id ?? net.placeOf[r.station].id; return !seen.has(id) && !seen.has(net.placeOf[r.station].id) && !!seen.add(id) && !!seen.add(net.placeOf[r.station].id); });
  }, [net, src, a.at, a.all, latest, townsAt("ALLP")]);
  const dots = useMemo(() => [dotAt(src, "end", src.name), ...rows.slice(0, 60).map((r) => dotAt(net.stations[r.station], townsAt(net.stations[r.station].code).length ? "town" : "stop", `${shortName(net.stations[r.station])} ${clock(r.journey.arr, a.at)}`))].filter((d): d is Dot => !!d), [rows, src]);
  useDrawn([], dots, `far${src.code}${latest > a.at + 700}${rows.length > 0}${a.chosen}`, (c) => c !== src.code && a.open({ to: c, by: null, v: null }, false));
  return <>
    <Chips label="Be there by" options={limits.map((m, k) => ({ v: [2, 4, 6, 9, 12, 24][k], t: `by ${clock(m, a.at)}` }))} value={[2, 4, 6, 9, 12, 24][i]} onChange={(h) => { setN(25); a.open({ by: h === 6 ? null : String(h) }); }} />
    {rows.length === 0 ? <Empty title={`Nowhere by ${clock(latest, a.at)}`} text={`No ${a.all ? "" : "unreserved "}train gets to a town of the guide or a bigger station by then. Choose a later time.`} />
      : <div class="rly-list">{rows.slice(0, n).map((r) => <FarRow key={r.station} net={net} r={r} a={a} src={src} />)}</div>}
    {rows.length > n && <Btn wide onTap={() => setN(n + 40)}>Show {Math.min(40, rows.length - n)} more</Btn>}
    <Lacks at={[src]} />
  </>;
}
function FarRow({ net, r, a, src }: { net: Network; r: Reached; a: Asked; src: Station }) {
  const on = r.journey.rides[0], up = net.stations[on.train.st[on.from]], st = net.stations[r.station], t = townOwn(st.code), c = r.journey.changes.length;
  return <button type="button" class="rly-farr" onClick={() => { tick("select"); used(st.code); a.open({ to: st.code, by: null, v: null }, false); }}>
    <span class="rly-mid"><b>{t ? townShort(t) : shortName(st)}</b>{t && <span class="rly-k">{t.tagline}</span>}<span class="rly-via">{c === 0 ? "Direct" : c === 1 ? "1 change" : `${c} changes`}, leaves {clock(r.journey.dep, a.at)}{up !== src && <b class="rly-els"> from {up.name}</b>}{t && !townShort(t).startsWith(shortName(st).split(" ")[0]) && `, get off at ${shortName(st)}`}</span></span>
    <span class="rly-arr"><b class="num">{fmtTime(r.journey.arr)}</b>{Math.floor(r.journey.arr / DAY) !== Math.floor(a.at / DAY) && <small>{dayShort(Math.floor(r.journey.arr / DAY))}</small>}</span></button>;
}

// ---------------------------------------------------------------- to one place
const sigOf = (j: Journey) => j.rides.map((r) => `${r.train.no}.${r.from}.${r.dep}`).join("_");
function Ways({ a, src, dst }: { a: Asked; src: Station; dst: Station }) {
  const net = rail.value!, js = useMemo(() => plan(net, { from: src.i, at: a.at, unreserved: !a.all }, dst.i), [net, src, dst, a.at, a.all]);
  const [sel, setSel] = useState(""), on = js.find((j) => sigOf(j) === sel) ?? (sel === "none" ? null : js[0]) ?? null;
  const towns = townsAt(dst.code), show = on ?? js[0], mark = !isOld(net, js.flatMap((j) => j.rides.map((r) => r.train)), a.chosen);
  const dots = useMemo(() => {
    if (!show) return [dotAt(src, "end", src.name), dotAt(dst, "end", dst.name)].filter((d): d is Dot => !!d);
    const out: (Dot | null)[] = [];
    show.rides.forEach((r) => { for (let j = r.from + 1; j < r.to; j++) { const s = net.stations[r.train.st[j]]; if (r.to - r.from < 40 || townsAt(s.code).length) out.push(dotAt(s, townsAt(s.code).length ? "stop" : "small", townsAt(s.code).length ? shortName(s) : undefined)); } });
    show.rides.forEach((r) => out.push(dotAt(net.stations[r.train.st[r.from]], "end", `${shortName(net.stations[r.train.st[r.from]])} ${fmtTime(r.dep)}`)));
    const z = show.rides[show.rides.length - 1]; out.push(dotAt(net.stations[z.train.st[z.to]], "end", `${shortName(net.stations[z.train.st[z.to]])} ${fmtTime(z.arr)}`));
    return out.filter((d): d is Dot => !!d);
  }, [show && sigOf(show), towns.length, src, dst]);
  useDrawn(show ? show.rides.map((r) => ({ pts: path(net, r.train, r.from, r.to) })) : [], dots, `way${src.code}${dst.code}${show ? sigOf(show) : ""}`);
  return <>
    <StationChange net={net} trains={js.flatMap((j) => j.rides.map((r) => r.train))} name={src.name} day={a.chosen} today={a.today} />
    <Lasts a={a} net={net} src={src} dst={dst} />
    {js.length === 0 ? <Empty title={a.all ? "No way there by train" : "No way on unreserved trains"} text={`Nothing from ${src.name} to ${dst.name} within four days, with up to five changes.`} act={a.all ? undefined : "Look at reserved trains too"} onTap={() => a.open({ all: "1" })} />
      : <ol class="rly-ways">{js.map((j) => { const k = sigOf(j), o = on === j; return <Way key={k} net={net} src={src} dst={dst} mark={mark} j={j} at={a.at} wk={a.wk} open={o} onTap={() => setSel(o ? "none" : k)} />; })}</ol>}
    {js.length > 0 && Math.floor((js[0].dep + 1) / DAY) < a.today + 7 && <Btn wide onTap={() => { const t = js[0].dep + 1; a.open({ day: String(Math.floor(t / DAY) % 7), at: fmtTime(t) }); }}>Look for later trains</Btn>}
    {towns.length > 0 && <div class="rly-sibs"><p class="note">From {dst.name}</p>{towns.slice(0, 4).map((t) => <Btn key={t.id} onTap={() => go(`town/${t.id}`)}>{townShort(t)}</Btn>)}</div>}
    <NearIt s={dst} />
    {js.length > 0 && <p class="note rly-foot">Planned times, in India time. Long-distance trains are often late, so a longer wait at a change is the safer one.</p>}
    <Lacks at={[src, dst]} />
  </>;
}
/** Until when you can stay, and how late you can still come back the same day. */
function Lasts({ a, net, src, dst }: { a: Asked; net: Network; src: Station; dst: Station }) {
  const [there, back] = useMemo(() => [lastDirect(net, src.i, dst.i, a.chosen, !a.all), lastDirect(net, dst.i, src.i, a.chosen, !a.all)], [net, src, dst, a.chosen, a.all]);
  if (!there && !back) return null;
  const cell = (what: string, there: string, st: Station, end: Station, l: typeof back) => l && <button type="button" onClick={() => { tick("select"); go(`train/${l.train.no}?from=${net.stations[l.train.st[l.from]].code}&to=${net.stations[l.train.st[l.to]].code}&on=${dayQuery(Math.floor(l.dep / DAY))}`); }}><span>{what}{l.train.st[l.from] !== st.i && `, from ${net.stations[l.train.st[l.from]].name}`}</span><b class="num">{clock(l.dep, a.chosen * DAY)}</b><small>{l.dep < a.wk ? "has left" : `${there} at ${clock(l.arr, l.dep)}`}{l.dep >= a.wk && l.train.st[l.to] !== end.i && `, at ${net.stations[l.train.st[l.to]].name}`}</small></button>;
  return <div class="rly-lasts" role="group" aria-label="The last direct trains of the day">{cell("Last direct train", "there", src, dst, there)}{cell("Last one back", "back", dst, src, back)}</div>;
}
function Way({ net, src, dst, mark, j, at, wk, open, onTap }: { net: Network; src: Station; dst: Station; mark: boolean; j: Journey; at: number; wk: number; open: boolean; onTap: () => void }) {
  const c = j.changes.length, tight = j.changes.some((x) => x.tight), left = j.dep - wk;
  // in a city with several stations it may be another one than was asked for: that has to be seen before anything is opened
  const a0 = j.rides[0], z0 = j.rides[j.rides.length - 1], up = net.stations[a0.train.st[a0.from]], down = net.stations[z0.train.st[z0.to]], day = (r: Journey["rides"][0]) => (mark ? Math.floor(r.dep / DAY) : undefined), word = timeWord(net, a0.train, a0.from, day(a0));
  const else1 = [up !== src && `From ${up.name}${up.lat !== null && src.lat !== null ? `, ${sayKm(km(up as { lat: number; lon: number }, src as { lat: number; lon: number }))} away` : ""}`, down !== dst && `${up !== src ? "to" : "To"} ${down.name}`].filter(Boolean).join(", ");
  return <li class={`rly-way${open ? " open" : ""}`}>
    <button type="button" class="rly-wh" aria-expanded={open} onClick={() => { tick("select"); onTap(); }}>
      <span class="rly-tt num">{clock(j.dep, at)}<Icon n="arrow-right" size={18} />{clock(j.arr, j.dep)}</span><span class="rly-du num">{sayMins(j.arr - j.dep)}</span>
      <span class="rly-k">{c === 0 ? "No change" : c === 1 ? "1 change" : `${c} changes`}{left >= 0 && left < 600 ? `, leaves in ${sayMins(left)}` : ""}{tight && <em>, tight change</em>}</span>
      {else1 && <span class="rly-els">{else1}</span>}
      {!open && word && <span class="rly-new">{word}</span>}
      {!open && <span class="rly-via">{j.rides.map((r, i) => `${i ? ", then " : ""}${kindAt(net, r.train, startOf(r.train, r.from, r.dep))} ${noAt(net, r.train, startOf(r.train, r.from, r.dep))}`).join("")}</span>}
    </button>
    {open && <div class="rly-legs">{j.rides.map((r, i) => {
      const A = net.stations[r.train.st[r.from]], B = net.stations[r.train.st[r.to]], ch = j.changes[i], word = timeWord(net, r.train, r.from, day(r)), run = startOf(r.train, r.from, r.dep), n = r.to - r.from - 1;
      return <div key={i}>
        <button type="button" class="rly-leg" onClick={() => { tick("select"); go(`train/${r.train.no}?from=${A.code}&to=${B.code}&on=${dayQuery(Math.floor(r.dep / DAY))}`); }}>
          <span class="rly-a num">{fmtTime(r.dep)}</span><b class="rly-an">{A.name}</b>
          <span class="rly-bar" aria-hidden="true" />
          <span class="rly-tn"><b>{kindAt(net, r.train, run)} {noAt(net, r.train, run)}</b><span>towards {shortName(net.stations[r.train.st[r.train.st.length - 1]])}, {seatShort(r.train, seatIn(net, r.train))}</span><span>{sayMins(r.arr - r.dep)}, {n === 0 ? "no stop between" : n === 1 ? "1 stop between" : `${n} stops between`}</span>{word && <span class="rly-new">{word}</span>}{!r.train.days && <span class="rly-old">Running days not known. Ask at the station.</span>}</span><Icon n="caret-right" size={16} />
          <span class="rly-b num">{fmtTime(r.arr)}</span><b class="rly-bn">{B.name}</b>
        </button>
        {ch && <p class={`rly-chg${ch.tight ? " tight" : ""}`}><Icon n={ch.tight ? "warning" : "clock"} size={18} /><span>{ch.at !== ch.to ? `${sayMins(ch.wait)} to get to ${net.stations[ch.to].name}, another station` : `${sayMins(ch.wait)} to change`}{ch.tight ? ". Tight: if the first train is late you miss the next." : nightWait(r.arr, ch.wait) ? ". You wait at night." : ""}</span></p>}
      </div>;
    })}</div>}
  </li>;
}
const nightWait = (from: number, wait: number) => { for (let m = from; m < from + wait; m += 30) if (m % DAY < 5 * 60) return wait >= 60; return false; };
