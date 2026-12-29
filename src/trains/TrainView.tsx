// One train: a painted line of stops you can get off at, and what each stop has.
import { useMemo, useState } from "preact/hooks";
import { km, sayMins } from "../app/location";
import { openUrl } from "../app/native";
import { rail, second } from "../app/rail";
import { go, here, now, online, route, toast } from "../app/state";
import { daysLabel, fmtTime, shiftDays } from "../core/format";
import type { Network, Train } from "../core/network";
import type { Dot } from "../map/map";
import { Btn, Empty, Head, Icon } from "../ui/kit";
import { ageOf, changeNote, seatLong } from "./kinds";
import { clock, dayAt, dotAt, Line, Need, path, townsAt, townShort, useDrawn, weekMinute, type Stop } from "./parts";
import { alsoNo, nextDep, seatIn } from "./plan";
import { noAt, renumOf } from "./renum";
import { ride, riding, setAlarm } from "./riding";

export const LIVE = "https://enquiry.indianrail.gov.in/mntes/";
export const openLive = () => (online.value ? openUrl(LIVE) : toast("There is no network now. Live running status needs one."));

export function TrainView() {
  const no = route.value.parts[1] ?? "";
  return <div class="tr"><Need>{() => {
    const net = rail.value!, t = net.trains.find((x) => x.no === no);
    return t ? <One key={no} net={net} t={t} /> : <><Head title={`Train ${no}`} home="trains" /><Empty title="This train is not in the timetable" text="The number may be new. Live running status may know it." act="Open live running status" onTap={openLive} /></>;
  }}</Need></div>;
}
/** How far apart the two sources are at each stop that differs, in minutes. */
const rowsGap = (net: Network, t: Train, o: Record<string, number>) => [...t.st].map((s, j) => { const b = o[net.stations[s].code]; if (b === undefined) return 0; const a = (j < t.st.length - 1 ? t.dep[j] : t.arr[j]) % 1440, d = Math.abs(a - b); return Math.min(d, 1440 - d); });
const halt = (net: Network, t: Train, code: string | null, after = -1) => { if (!code) return -1; for (let j = after + 1; j < t.st.length; j++) if (net.stations[t.st[j]].code === code) return j; return -1; };

function One({ net, t }: { net: Network; t: Train }) {
  const q = route.value.q, wake = q.get("wake") === "1", last = t.st.length - 1;
  const asked = halt(net, t, q.get("from")), to = halt(net, t, q.get("to"), asked), f = here.value;
  // standing at one of its stops: that is where you would get on
  const near = useMemo(() => { if (asked >= 0 || !f) return -1; let d = 3, b = -1; t.st.forEach((s, j) => { const x = net.stations[s]; if (x.lat === null || j === last) return; const k = km(f, x as { lat: number; lon: number }); if (k < d) { d = k; b = j; } }); return b; }, [asked, f && Math.round(f.lat * 100), f && Math.round(f.lon * 100)]);
  const from = asked >= 0 ? asked : near, a = Math.max(0, from), b = to > a ? to : last;
  const [open, setOpen] = useState(-1), [early, setEarly] = useState(false);
  const wk = weekMinute(now.value), next = nextDep(t, a, wk), days = shiftDays(t.days, Math.floor(t.dep[a] / 1440)), age = ageOf(t), seat = seatIn(net, t), also = useMemo(() => alsoNo(net, t), [t]), ren = useMemo(() => renumOf(net, t), [t]), two = second.value[t.no], off = two ? Object.keys(two[1]).length : 0, gap = two ? Math.max(0, ...rowsGap(net, t, two[1])) : 0, change = age === "gone" ? "" : changeNote(now.value, [...t.st].map((x) => net.stations[x].state));
  const mine = riding.value?.no === t.no, board = net.stations[t.st[a]];

  const dots = useMemo(() => [...t.st].map((s, j) => { const x = net.stations[s], tw = townsAt(x.code).length > 0, end = j === a || j === b; return dotAt(x, end ? "end" : tw ? "stop" : "small", end || tw ? x.name : undefined); }).filter((d): d is Dot => !!d), [t, a, b, townsAt("ALLP")]);
  useDrawn([...(a > 0 ? [{ pts: path(net, t, 0, a), faint: true }] : []), ...(b < last ? [{ pts: path(net, t, b, last), faint: true }] : []), { pts: path(net, t, a, b) }], dots, `t${t.no}${a}${b}`);

  const get = (j: number) => { ride(t, from, to); if (j >= 0) void setAlarm(j); go("riding"); };
  const rows: Stop[] = [];
  for (let j = !early && a > 1 && !wake ? a : wake ? a + 1 : 0; j <= last; j++) {
    const st = net.stations[t.st[j]], arr = j ? t.arr[j] : t.dep[0], stay = j && j < last ? t.dep[j] - t.arr[j] : 0;
    rows.push({ j, st, on: j >= a && j <= b, time: clock(arr, t.dep[a]), open: open === j && !wake,
      under: <>{stay >= 5 && <>stops {sayMins(stay)}, leaves {fmtTime(t.dep[j])}</>}{!!t.approx[j] && <>{stay >= 5 && ". "}estimated time</>}{two?.[1][st.code] !== undefined && <b class="rly-alt">{(stay >= 5 || !!t.approx[j]) && ". "}{fmtTime(two[1][st.code])} in the second timetable</b>}</>,
      body: <>{townsAt(st.code).slice(0, 3).map((w) => <Btn key={w.id} icon="compass" onTap={() => go(`town/${w.id}`)}>About {townShort(w)}</Btn>)}<Btn icon="train" onTap={() => go(`trains/from/${st.code}`)}>Trains from here</Btn>{j > a && <Btn icon="alarm" onTap={() => get(j)}>Wake me before</Btn>}</> });
  }
  if (wake) return <><Head title="Wake me before" sub={`${t.typeLabel} ${t.no}`} home={`train/${t.no}`} /><p class="note">Choose where you get off. It rings 6 km before; you can change that next.</p><Line label="Choose a stop" stops={rows} onTap={get} /></>;
  return <><Head title={t.name} sub={`${noAt(net, t, now.value)}${!ren && also.length ? `, also ${also.join(", ")}` : ""} · ${t.typeLabel}`} home="trains" />
    <dl class="rly-facts">
      <div><dt>Runs</dt><dd>{t.days ? daysLabel(days) : "Days not known"}{a > 0 && t.days && days !== 127 ? ` from ${board.name}` : ""}</dd></div>
      <div><dt>Leaves</dt><dd>{next === null ? `${board.name} at ${fmtTime(t.dep[a])}` : `${board.name} ${dayAt(next, wk)}${next - wk < 720 ? `, in ${sayMins(next - wk)}` : ""}`}</dd></div>
      <div><dt>Ticket</dt><dd>{seatLong[seat]}{seat !== "reserved" && <button type="button" class="rly-more" onClick={() => go("tickets")}>Unreserved ticket rules</button>}</dd></div>
      <div><dt>Times from</dt><dd>{t.source}. {!two ? "No second source to compare with." : !off ? `A second timetable from November 2026 agrees at all ${two[0]} stops.` : `A second timetable from November 2026 differs at ${off} of ${two[0]} stops, by up to ${sayMins(gap)}. Both times are shown below: be there for the earlier one.`}</dd></div>
      {ren && <div><dt>Number</dt><dd>{now.value < ren.from ? `${ren.old} becomes ${ren.now} on ${ren.day}` : `${ren.now} since ${ren.day}, before that ${ren.old}`}</dd></div>}
    </dl>
    {age !== "now" && <div class="warnbox"><Icon n="warning" /><span>{age === "gone" ? "This train is not in the 2026 timetable. It may have a new number, other times, or not run at all. Ask at the station." : "These times are from 2017 and may have changed. Ask at the station before you count on it."}</span></div>}
    {change && <div class="warnbox"><Icon n="warning" /><span>{change}</span></div>}
    <Btn kind="main" icon="train" wide onTap={() => (mine ? go("riding") : get(-1))}>{mine ? "Show where this train is" : "I’m on this train"}</Btn>
    <div class="acts"><Btn icon="alarm" onTap={() => go(`train/${t.no}?from=${board.code}&wake=1`)}>Wake me before…</Btn><Btn icon="arrow-up-right" onTap={openLive}>Live running status</Btn></div>
    <h2 class="rly-lh">Where it stops</h2>
    {!early && a > 1 && <button type="button" class="rly-earlier" onClick={() => setEarly(true)}><Icon n="caret-up" size={16} />{a} stops before {board.name}</button>}
    <Line label={`Stops of ${t.no}`} stops={rows} onTap={(j) => setOpen(open === j ? -1 : j)} />
  </>;
}
