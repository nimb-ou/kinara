// One train: a painted line of stops you can get off at, and what each stop has.
import { useMemo, useState } from "preact/hooks";
import { km, sayMins } from "../app/location";
import { openUrl } from "../app/native";
import { rail } from "../app/rail";
import { go, here, now, online, route, toast } from "../app/state";
import { dayMs, dayNo } from "../core/days";
import { daysLabel, fmtTime, shiftDays } from "../core/format";
import type { Network, Train } from "../core/network";
import type { Dot } from "../map/map";
import { Btn, Empty, Head, Icon, Row } from "../ui/kit";
import { dayQuery, TrainChange, toldWord } from "./change";
import { seatLong, seatShort } from "./kinds";
import { clock, dayAt, dotAt, from1, Line, Need, path, shortName, townsAt, townShort, useDrawn, weekMinute, type Stop, dateFull } from "./parts";
import { underWay } from "./onboard";
import { alsoNo, DAY, nextDep, seatIn, startOf } from "./plan";
import { byNo, kindAt, noAt, renumOf } from "./renum";
import { lineFor, ride, riding, setAlarm, toCome } from "./riding";
import { addRide, Take } from "../trip/addto";
/** The end of an unreserved coach as it is painted: white stripes on blue, over the pale band along the windows. */
const General = () => <svg class="rly-gen" viewBox="0 0 34 18" aria-hidden="true"><path fill="var(--coach)" d="M0 0h34v18H0z" /><path fill="var(--band)" d="M0 12h34v6H0z" /><path fill="#fff" d="M5 10L10 2h4.500L9.500 10zM14 10L19 2h4.500L18.500 10zM23 10L28 2h4.500L27.500 10z" /></svg>;

export const LIVE = "https://enquiry.indianrail.gov.in/mntes/";
export const openLive = () => (online.value ? openUrl(LIVE) : toast("There is no network now. Live running status needs one."));

export function TrainView() {
  const no = route.value.parts[1] ?? "";
  return <div class="tr"><Need>{() => {
    const net = rail.value!, l = byNo(net, no);
    return l.length ? <One key={no} net={net} all={l} /> : <><Head title={`Train ${no}`} home="trains" /><Empty title="This train is not in the timetable" text="The number may be new. Live running status may know it." act="Open live running status" onTap={openLive} /></>;
  }}</Need></div>;
}
const halt = (net: Network, t: Train, code: string | null, after = -1) => { if (!code) return -1; for (let j = after + 1; j < t.st.length; j++) if (net.stations[t.st[j]].code === code) return j; return -1; };

/** A train by its number. When its times change on a day, the timetable of its next run counts, or of the day in the address. */
function One({ net, all }: { net: Network; all: Train[] }) {
  const q = route.value.q, wake = q.get("wake") === "1", add = q.get("add") === "1", wk = weekMinute(now.value), on = Date.parse(`${q.get("on")}T12:00:00+05:30`);
  const soonest = (at: number, j: number) => { let b = all[all.length - 1], m = Infinity; for (const x of all) { const d = nextDep(x, j, at); if (d !== null && d < m) { m = d; b = x; } } return b; };
  // the stops are the same in both, so the first one tells which stop is meant; nobody gets on at the last one
  const last = all[0].st.length - 1, said = halt(net, all[0], q.get("from")), asked = said === last ? -1 : said, to = halt(net, all[0], q.get("to"), asked), f = here.value;
  // standing at one of its stops: that is where you would get on
  const near = useMemo(() => { if (asked >= 0 || !f) return -1; let d = 3, b = -1; all[0].st.forEach((s, j) => { const x = net.stations[s]; if (x.lat === null || j === last) return; const k = km(f, x as { lat: number; lon: number }); if (k < d) { d = k; b = j; } }); return b; }, [asked, f && Math.round(f.lat * 100), f && Math.round(f.lon * 100)]);
  const from = asked >= 0 ? asked : near, a = Math.max(0, from), b = to > a ? to : last;
  // the run of the day in the address, also when it is late today; the one you are on; else the next
  const first = (at: number) => nextDep(soonest(at, a), a, at), meant = on ? first(dayNo(on) * DAY) : riding.value?.no === all[0].no ? first(dayNo(riding.value.start) * DAY + Math.floor(all[0].dep[a] / DAY) * DAY) : null;
  const when = meant !== null && wk - meant <= (on ? 720 : Infinity) ? meant : Math.max(wk, on ? dayNo(on) * DAY : 0), t = q.get("new") === "1" ? all[all.length - 1] : soonest(when, a);
  const [open, setOpen] = useState(-1), [early, setEarly] = useState(false);
  const next = nextDep(t, a, when), start = next === null ? Math.floor(when / DAY) : startOf(t, a, next), days = shiftDays(t.days, Math.floor(t.dep[a] / DAY)), seat = seatIn(net, t), also = useMemo(() => alsoNo(net, t), [t]), ren = useMemo(() => renumOf(net, t), [t]), no = noAt(net, t, start);
  const mine = riding.value?.no === t.no, board = net.stations[t.st[a]];
  const dep = next ?? start * DAY + t.dep[a], arr = dep + t.arr[b] - t.dep[a], ahead = Math.floor(dep / DAY) - Math.floor(wk / DAY), runs = daysLabel(days), past = dep < wk;
  // today's may be late: you could be waiting for it, or sit in it, while this page is about tomorrow's
  const way = underWay(all, lineFor(all[0]), now.value, f && now.value - f.t < 180_000 ? f : null, a), wayDep = way === null || past || dayNo(way) === start ? null : dayNo(way) * DAY + t.dep[a], after = past ? first(wk) : null;
  const other = (m: number, text: string) => <button type="button" class="rly-more" onClick={() => { const p = new URLSearchParams(q); p.set("from", board.code); p.set("on", dayQuery(Math.floor(m / DAY))); go(`train/${t.no}?${p}`, true); }}>{text}</button>;
  const others = wayDep !== null ? other(wayDep, `The one due ${dayAt(wayDep, wk)} may still be on its way`) : after !== null && other(after, `Next one ${dayAt(after, wk)}`);

  const dots = useMemo(() => [...t.st].map((s, j) => { const x = net.stations[s], tw = townsAt(x.code).length > 0, end = j === a || j === b; return dotAt(x, end ? "end" : tw ? "stop" : "small", end || tw ? x.name : undefined); }).filter((d): d is Dot => !!d), [t, a, b, townsAt("ALLP")]);
  useDrawn([...(a > 0 ? [{ pts: path(net, t, 0, a), faint: true }] : []), ...(b < last ? [{ pts: path(net, t, b, last), faint: true }] : []), { pts: path(net, t, a, b) }], dots, `t${t.no}${a}${b}`);

  // the big button is for when you are about to board; until then the stops matter more
  const waits = mine && toCome.value && dep - wk > 15, soon = !waits && (mine || dep - wk <= 15), aboard = () => (mine ? go("riding") : get(-1));
  // an alarm is for the run on this page; "I'm on it" for the one that is about here now
  const get = (j: number) => { if (!mine || riding.value!.start !== dayMs(start)) ride(all, from, to, j >= 0 || past ? dayMs(start) : undefined); if (j >= 0) void setAlarm(j); go("riding"); };
  const rows: Stop[] = [];
  for (let j = !early && a > 1 && !wake && !add ? a : wake ? a + 1 : 0; j <= last; j++) {
    const st = net.stations[t.st[j]], arr = j ? t.arr[j] : t.dep[0], stay = j && j < last ? t.dep[j] - t.arr[j] : 0;
    rows.push({ j, st, on: j >= a && j <= b, time: clock(start * DAY + arr, dep), open: open === j && !wake,
      under: [stay >= 5 ? `stops ${sayMins(stay)}, leaves ${fmtTime(t.dep[j])}` : "", t.approx[j] ? "estimated time" : toldWord(t, j)].filter(Boolean).join(". "),
      body: <>{townsAt(st.code).slice(0, 3).map((w) => <Btn key={w.id} icon="compass" onTap={() => go(`town/${w.id}`)}>About {townShort(w)}</Btn>)}<Btn icon="train" onTap={() => go(`trains/from/${st.code}${from1(start * DAY + arr, wk)}`)}>Trains from here</Btn>{j > a && <Btn icon="alarm" onTap={() => get(j)}>Wake me before</Btn>}</> });
  }
  // into the trip: first where you get on, when that is not known, then where you get off
  if (add) { const pickOn = from < 0, set = (o: Record<string, string | null>) => { const p = new URLSearchParams(q); for (const [k, v] of Object.entries(o)) v === null ? p.delete(k) : p.set(k, v); go(`train/${t.no}?${p}`, true); };
    return <><Head title={pickOn ? "Where do you get on?" : "Where do you get off?"} sub={`${kindAt(net, t, start)} ${no}`} home={`train/${t.no}`} />{!pickOn && <p>From {board.name}, {dayAt(dep, wk)}.</p>}<Line label="Choose a stop" stops={rows.filter((r) => (pickOn ? r.j < last : r.j > a)).map((r) => ({ ...r, body: undefined, open: false }))} onTap={(j) => { const code = net.stations[t.st[j]].code; if (pickOn) set({ from: code, to: null }); else if (addRide(net, t.no, board.code, code, dayQuery(Math.floor(dep / DAY)))) set({ to: code, add: null }); }} /></>; }
  if (wake) return <><Head title="Wake me before" sub={`${kindAt(net, t, start)} ${no}`} home={`train/${t.no}`} /><p>For the train that {past ? "was due to leave" : "leaves"} {board.name} {dayAt(dep, wk)}.{others && <> {others}</>}</p><p class="note">Choose where you get off. It rings 6 km before; you can change that next.</p><Line label="Choose a stop" stops={rows} onTap={get} /></>;
  return <><Head title={t.name} sub={`${no}${!ren && also.length ? `, also ${also.join(", ")}` : ""} · ${kindAt(net, t, start)}`} home="trains" />
    <div class="rly-run">
      <p class="rly-tt num">{fmtTime(dep)}<Icon n="arrow-right" size={22} />{clock(arr, dep)}<small>{sayMins(arr - dep)}</small></p>
      <p class="rly-ab">{board.name} to {net.stations[t.st[b]].name}</p>
      <p>{next === null ? "Running days not known. Ask at the station." : `${ahead === 0 ? "Today" : ahead === 1 ? "Tomorrow" : ahead === -1 ? "Yesterday" : dateFull(Math.floor(dep / DAY))}${past ? `, was due ${sayMins(wk - dep)} ago` : dep - wk < 720 ? `, in ${sayMins(dep - wk)}` : ""}. Runs ${runs === "Daily" ? "daily" : runs}.`}</p>
      {others && <p>{others}</p>}
      <p class={seat === "reserved" ? "rly-old" : ""}>{seat === "open" && <General />}{seatShort(t, seat).replace(/^./, (c) => c.toUpperCase())}.</p>
    </div>
    {soon && <Btn kind="main" icon="train" wide onTap={aboard}>{mine ? "Show where this train is" : "I’m on this train"}</Btn>}
    {next !== null && !past && (from >= 0 || to < 0) && <Take net={net} no={t.no} from={board.code} to={to > a ? net.stations[t.st[to]].code : null} iso={dayQuery(Math.floor(dep / DAY))} kind={soon ? "quiet" : "main"} ask={() => { const p = new URLSearchParams(q); p.set("add", "1"); p.set("on", dayQuery(Math.floor(dep / DAY))); if (from >= 0) p.set("from", board.code); go(`train/${t.no}?${p}`); }} />}
    <div class="acts rly-acts">{!soon && <Btn icon="train" onTap={aboard}>{waits ? "The ride" : "I’m on it"}</Btn>}<Btn icon="alarm" onTap={() => go(`train/${t.no}?from=${board.code}${to > a ? `&to=${q.get("to")}` : ""}&on=${dayQuery(Math.floor(dep / DAY))}${q.get("new") ? "&new=1" : ""}&wake=1`)}>Wake me up</Btn><Btn icon="arrow-up-right" onTap={openLive}>Live status</Btn></div>
    <TrainChange net={net} t={t} day={start} from={board.code} />
    <h2 class="rly-lh">Where it stops</h2>
    {!early && a > 1 && <button type="button" class="rly-earlier" onClick={() => setEarly(true)}><Icon n="caret-up" size={16} />{a} stops before {board.name}</button>}
    <Line label={`Stops of ${no}`} stops={rows} onTap={(j) => setOpen(open === j ? -1 : j)} />
    {b > a && <Row lead={<Icon n="binoculars" fill />} title="What lies along this ride" sub={`Beaches, sights, food and drinks between ${shortName(board)} and ${shortName(net.stations[t.st[b]])}`} end={<Icon n="caret-right" size={18} />} onTap={() => go(`discover/rail/${board.code}/${net.stations[t.st[b]].code}`)} />}
    <h2 class="rly-lh">About this train</h2>
    <dl class="rly-facts">
      <div><dt>Ticket</dt><dd>{seatLong(t, seat)}{seat !== "reserved" && <button type="button" class="rly-more" onClick={() => go("tickets")}>Unreserved ticket rules</button>}</dd></div>
      <div><dt>Times</dt><dd>{t.source}<button type="button" class="rly-more" onClick={() => go("about")}>How sure is this?</button></dd></div>
      {ren && <div><dt>Number</dt><dd>{start < ren.from ? `${ren.old} becomes ${ren.now} on ${ren.day}` : `${ren.now} since ${ren.day}, before that ${ren.old}`}</dd></div>}
    </dl>
  </>;
}
