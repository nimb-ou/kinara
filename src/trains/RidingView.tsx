// On the train: where you are on its line, what is next, how late it is, and the alarm before your stop.
import { useEffect, useMemo, useState } from "preact/hooks";
import { km, locate, sayKm, sayMins, wantGps } from "../app/location";
import { native, shareText, tick } from "../app/native";
import { rail } from "../app/rail";
import { go, here, locState, now, route } from "../app/state";
import { dayNo } from "../core/days";
import { fmtTime } from "../core/format";
import type { Network, Train } from "../core/network";
import type { Dot } from "../map/map";
import { keepAwake } from "../record/awake";
import { Ahead } from "../places/ahead";
import { Board, Btn, Chips, Empty, Fig, Head, Icon, Wait } from "../ui/kit";
import { dayAt, dotAt, from1, Line, Need, path, townsAt, useDrawn, townShort, weekMinute, type Stop } from "./parts";
import type { Now } from "./onboard";
import { DAY } from "./plan";
import { alarmKm, away, clearAlarm, leave, leavesAt, METERS, offAt, otherRun, ride, riding, ridingTrain, ringing, setAlarm, soundReady, status, stillOn, stopRinging, toCome, trySound, type Riding } from "./riding";
import { kindAt, noAt } from "./renum";
import { openLive } from "./TrainView";
import { tellNow } from "../trip/tell";

export function RidingView() {
  const r = riding.value;
  if (!r) return <div class="tr"><Head title="On the train" home="trains" /><Empty title="You are not on a train" text="Open the train you are on and tap “I’m on this train”. The app then shows the next stops and can wake you before yours." act="Find the train" onTap={() => go("trains")} /></div>;
  return <div class="tr"><Need>{() => {
    const t = ridingTrain.value, s = status.value;
    return t && s ? <On net={rail.value!} r={r} t={t} s={s} /> : <><Head title={`Train ${r.no}`} home="trains" /><Empty title="This train is no longer in the timetable" act="Leave this train" onTap={leave} /></>;
  }}</Need></div>;
}
/** Asked on the first screen, among the trains and here, when you stand at your stop or have not got further for ten minutes. */
export function GotOff() {
  const q = offAt.value, r = riding.value, t = ridingTrain.value;
  if (!q || !r || !t) return null;
  return <section class="rly-off" aria-live="polite"><b>Did you get off {noAt(rail.value!, t, dayNo(r.start))}{q.name && ` at ${q.name}`}?</b>{q.name === null && <span>You are {sayKm(away.value!)} from its line.</span>}
    <div class="acts"><Btn kind="main" onTap={() => { leave(); if (route.peek().parts[0] === "riding") go("", true); }}>Yes</Btn><Btn onTap={stillOn}>No</Btn></div></section>;
}
const lateWords = (s: Now) => (Math.abs(s.late) <= 2 ? "On time" : s.late > 0 ? `${sayMins(s.late)} late` : `${sayMins(-s.late)} early`);

function On({ net, r, t, s }: { net: Network; r: Riding; t: Train; s: Now }) {
  const [open, setOpen] = useState(-1), [past, setPast] = useState(false), n = s.ahead[0], nx = n ? net.stations[t.st[n.j]] : null, at = s.at >= 0 ? net.stations[t.st[s.at]] : null;
  const later = toCome.value, wait = later || (s.at >= 0 && s.at === r.from && s.at < t.st.length - 1), gps = locState.value, other = otherRun.value, aim = (later && s.ahead.find((x) => x.j === r.to)) || n; // before it leaves, your own stop says more than the next one
  const close = !!at && at.lat !== null && !!here.value && km(here.value, at as { lat: number; lon: number }) < 1.5;
  useEffect(() => { if (gps === "off") void locate(); }, []);
  useEffect(() => { if (native && !later) keepAwake("riding", true); return () => { if (native) keepAwake("riding", false); }; }, [later]);
  // hours late, or far ahead of its time (a train never leaves early, it only makes up its spare time): most likely another train, or another day
  const due = leavesAt(r, t), odd = !later && (s.late > 240 || s.late < -75);
  const first = Math.max(0, r.from), last = t.st.length - 1, end = r.to > first ? r.to : last;
  const ahead = new Map(s.ahead.map((x) => [x.j, x]));
  const rows: Stop[] = [];
  for (let j = past ? 0 : Math.max(0, Math.min(n ? n.j : last, last) - 1); j <= last; j++) {
    const st = net.stations[t.st[j]], x = ahead.get(j), plan = fmtTime(j && !(later && j === s.at) ? t.arr[j] : t.dep[j]), eta = x ? fmtTime(x.eta) : plan, mine = r.alarm?.j === j;
    rows.push({ j, st, on: j >= first && j <= end, past: !x, time: eta, open: open === j,
      under: <>{x ? <>{sayKm(x.km)} to go{eta !== plan && `, due ${plan}`}</> : j === s.at ? (later ? "You get on here" : "You are here") : later ? "Before you get on" : "Passed"}{mine && !r.alarm?.rang && <b>. Alarm set</b>}</>,
      body: <>{townsAt(st.code).slice(0, 3).map((w) => <Btn key={w.id} icon="compass" onTap={() => go(`town/${w.id}`)}>About {townShort(w)}</Btn>)}<Btn icon="train" onTap={() => go(`trains/from/${st.code}${x ? from1(dayNo(r.start) * DAY + x.eta, weekMinute(now.value)) : ""}`)}>Trains from here</Btn>{x && !mine && <Btn icon="alarm" onTap={() => { setOpen(-1); void setAlarm(j, r.alarm?.meters ?? 6000); }}>Wake me before</Btn>}</> });
  }
  const dots = useMemo(() => [...t.st].map((c, j) => { const x = net.stations[c], tw = townsAt(x.code).length > 0, e = j === end || j === n?.j; return dotAt(x, e ? "end" : tw ? "stop" : "small", e || tw ? x.name : undefined); }).filter((d): d is Dot => !!d), [t, end, n?.j, townsAt("ALLP")]);
  const from = Math.max(0, (n?.j ?? last) - 1);
  useDrawn([...(from > 0 ? [{ pts: path(net, t, 0, from), faint: true }] : []), { pts: path(net, t, from, last) }], dots, `on${t.no}`);
  const seg = n && n.j > 0 ? t.km[n.j] - t.km[n.j - 1] : 0, you = n && s.at < 0 && seg > 0 ? { before: n.j, f: Math.min(1, Math.max(0, (s.km - t.km[n.j - 1]) / seg)) } : null;

  return <><Head title={t.name} sub={`${kindAt(net, t, dayNo(r.start))} ${noAt(net, t, dayNo(r.start))}`} home="trains" />
    {ringing.value && r.alarm && <div class="rly-ring" role="alert"><b>{r.alarm.name} is next</b><span>{alarmKm.value !== null ? `${sayKm(alarmKm.value)} to go.` : "By the time, it is close."} Get your things together.</span><Btn kind="rail" wide onTap={() => { stopRinging(); clearAlarm(); }}>Stop the alarm</Btn></div>}
    <GotOff />
    <section class="rly-nowon" aria-live="polite">
      {s.over ? <><p class="rly-lab">{s.from === "timetable" ? "By the timetable it has reached" : "It has reached"} its last station</p><Board name={net.stations[t.st[last]].name} local={net.stations[t.st[last]].local} code={net.stations[t.st[last]].code} /></>
        : later ? <><p class="rly-lab">Leaves {close && "here "}{dayAt(weekMinute(due), weekMinute(now.value))}{!close && " from"}</p><Board name={at!.name} local={at!.local} code={at!.code} /></>
        : wait ? <><p class="rly-lab">Leaves here at {fmtTime(t.dep[s.at])}{s.late > 2 ? `, now ${sayMins(s.late)} past that` : ""}</p><Board name={at!.name} local={at!.local} code={at!.code} /></>
        : nx && <><p class="rly-lab">{at ? `At ${at.name}. Next stop` : s.from === "timetable" ? "Next stop, by the timetable" : "Next stop"}</p><Board name={nx.name} local={nx.local} code={nx.code} onTap={() => setOpen(n!.j)} /></>}
      {aim && <div class="figs"><Fig v={fmtTime(aim.eta)} u={wait ? `at ${net.stations[t.st[aim.j]].name}` : "expected"} /><Fig v={sayKm(aim.km).split(" ")[0]} u={`${sayKm(aim.km).split(" ")[1]} ${later ? "by train" : "to go"}`} />{s.speed !== null && <Fig v={Math.round(s.speed)} u="km/h" />}</div>}
      {s.from !== "timetable" && !s.over && !wait && !odd && <p class={`rly-late${s.late > 2 ? " bad" : ""}`}>{lateWords(s)}{s.from === "carried" && `, from a GPS position ${sayMins(s.age)} ago`}</p>}
    </section>
    {other !== null && <div class="note rly-nogps"><p>The one due {dayAt(weekMinute(other + due - r.start), weekMinute(now.value))} may still be on its way.</p><Btn onTap={() => { const a = r.alarm; ride(net.trains.filter((x) => x.no === r.no), r.from, r.to, other); if (a && !a.rang) void setAlarm(a.j, a.meters); }}>I’m on that one</Btn></div>}
    {odd && !s.over && <div class="warnbox"><Icon n="warning" /><span>By the timetable this train left {net.stations[t.st[Math.max(0, Math.min(r.from, t.st.length - 2))]].name} {dayAt(weekMinute(due), weekMinute(now.value))}. Check the number on the coach. If it is another train, leave this one.</span></div>}
    {!later && <Gps s={s} gps={gps} />}
    <AlarmBox net={net} t={t} r={r} s={s} />
    {!later && !s.over && !odd && <Ahead net={net} t={t} from={Math.max(0, n && s.at < 0 ? n.j - 1 : Math.max(0, s.at))} at={s.at >= 0 || !n ? 0 : s.km - t.km[Math.max(0, n.j - 1)]} eta={(c) => { const x = s.ahead.find((y) => net.stations[t.st[y.j]].code === c); return x ? { t: fmtTime(x.eta), mins: Math.max(1, dayNo(r.start) * DAY + x.eta - weekMinute(now.value)) } : null; }} />}
    <h2 class="rly-lh">Stops ahead</h2>
    {!past && (n?.j ?? last) > 1 && <button type="button" class="rly-earlier" onClick={() => setPast(true)}><Icon n="caret-up" size={16} />{later ? "Stops before yours" : "Stops already passed"}</button>}
    <Line label="Stops of this train" stops={rows} you={you} onTap={(j) => setOpen(open === j ? -1 : j)} />
    {!later && !s.over && !odd && <div class="acts"><Btn icon="paper-plane-tilt" wide onTap={() => { tick("select"); const x = ahead.get(end); void shareText(tellNow({ no: noAt(net, t, dayNo(r.start)), to: net.stations[t.st[end]].name, eta: r.start + (x?.eta ?? t.arr[end]) * 60_000, late: s.late, next: nx?.name ?? null, seen: s.from !== "timetable" }, here.value, now.value)); }}>Tell someone when I arrive</Btn></div>}
    <div class="acts"><Btn icon="arrow-up-right" onTap={openLive}>Live running status</Btn><Btn kind="danger" onTap={() => { leave(); go("trains", true); }}>Leave this train</Btn></div>
    <p class="note rly-foot">{later ? "Planned times. Once it has left, today’s delay is added." : "Expected times add today’s delay to the planned ones."} The line follows stations, so distances are close, not exact.</p>
  </>;
}
/** What the position rests on, said only when it is not a good GPS fix. */
function Gps({ s, gps }: { s: Now; gps: string }) {
  if (away.value !== null) return <div class="warnbox"><Icon n="warning" /><span>You are about {sayKm(away.value)} from this train’s line, so this shows {s.from === "timetable" ? "the timetable" : "the last position that fitted"}.</span></div>;
  if (s.from === "gps") return null;
  if (gps === "denied") return <div class="rly-nogps"><p class="note">Location is off for Safar. This shows where the timetable would have the train.</p><Btn icon="crosshair-simple" onTap={wantGps}>Use GPS</Btn></div>;
  if (s.from === "carried") return <p class="note">No GPS just now. The train is carried on at its usual pace. Near a window it comes back sooner.</p>;
  if (gps === "asking") return <Wait text="Looking for GPS. Until then, this is the timetable." />;
  return <div class="rly-nogps"><p class="note">{gps === "on" && here.value && now.value - here.value.t < 180_000 ? "The GPS position is too rough to use yet." : "No GPS."} This shows where the timetable would have the train.</p>{gps !== "on" && <Btn icon="crosshair-simple" onTap={wantGps}>Use GPS</Btn>}</div>;
}
function AlarmBox({ net, t, r, s }: { net: Network; t: Train; r: Riding; s: Now }) {
  const [choose, setChoose] = useState(false), a = r.alarm;
  if (choose || !a) return choose ? <section class="rly-alarm"><h2>Wake me before</h2><div class="rly-list">{s.ahead.map((x) => { const st = net.stations[t.st[x.j]]; return <button type="button" class="rly-wk" key={x.j} onClick={() => { setChoose(false); void setAlarm(x.j, a?.meters ?? 6000); }}><span>{st.name}</span><span class="num">{fmtTime(x.eta)}</span></button>; })}</div><Btn wide onTap={() => setChoose(false)}>Cancel</Btn></section>
    : s.ahead.length > 0 ? <Btn kind="main" icon="alarm" wide onTap={() => setChoose(true)}>Wake me before my stop</Btn> : null;
  if (a.rang) return <section class="rly-alarm"><h2>The alarm for {a.name} rang at {fmtTime(Math.floor((a.rang + 19_800_000) / 60_000))}</h2><div class="acts"><Btn onTap={() => setChoose(true)}>Set another</Btn><Btn onTap={clearAlarm}>Done</Btn></div></section>;
  const opts = METERS.includes(a.meters) ? METERS : [a.meters, ...METERS].sort((x, y) => x - y);
  return <section class="rly-alarm"><h2><Icon n="alarm" size={22} />Alarm before {a.name}</h2>
    <Chips label="How far before" options={opts.map((m) => ({ v: m, t: `${m / 1000} km` }))} value={a.meters} onChange={(m) => void setAlarm(a.j, m)} />
    <p class={native && a.sound === "none" ? "bad" : "note"}>{native ? a.sound === "alarm" ? "Rings with the phone locked and on silent." : a.sound === "notification" ? "Rings as a notification. Keep the phone off silent, or allow alarms for Safar in Settings." : a.sound === "none" ? "The phone will not let Safar ring. Allow notifications and alarms for it in Settings, then set this again." : "Setting the alarm."
      : `${toCome.value ? "When you are on the train, open Safar again and keep this page open with the screen on." : "Keep this page open and the screen on."} A web page cannot ring when the phone is locked.`}{alarmKm.value === null && !toCome.value && " Without GPS it goes by the expected time."}{!native && !soundReady.value && <b> Sound is off since the app was opened again. Tap “Try the sound” once to turn it on.</b>}</p>
    <div class="acts">{!native && <Btn icon="bell-ringing" onTap={trySound}>Try the sound</Btn>}<Btn onTap={() => setChoose(true)}>Other stop</Btn><Btn onTap={clearAlarm}>Turn off</Btn></div></section>;
}
