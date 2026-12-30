// Take me somewhere: whole outings from where you are, there and back by unreserved train (outing.ts), for someone without a plan.
import { signal } from "@preact/signals";
import { useEffect, useMemo, useState } from "preact/hooks";
import { sayMins, wantGps } from "../app/location";
import { tick } from "../app/native";
import { nearStations, rail } from "../app/rail";
import { go, here, now, route, toast } from "../app/state";
import { newId } from "../app/store";
import { spotPath } from "../app/types";
import { fmtTime } from "../core/format";
import type { Network } from "../core/network";
import { loadGuide, towns } from "../guide/data";
import { map, type Dot } from "../map/map";
import { kindOf, WORTH } from "../places/cats";
import { countNear, told } from "../places/data";
import { Pic } from "../places/pics";
import { loadPhotos, worthIt } from "../places/photos";
import { loadSights, sights } from "../places/sights";
import { loadThings } from "../places/things";
import { plans } from "../trip/plans";
import { putOn, stopOf } from "../trip/plans";
import { take } from "../trip/remind";
import { rideOf } from "../trip/ride";
import { takenRide } from "../trip/addto";
import { Btn, Chips, Empty, Head, Icon, Wait } from "../ui/kit";
import { changeDay, dayQuery, mayMove } from "./change";
import { dayNum, dotAt, Need, path, shortName, townOwn, useDrawn, weekMinute } from "./parts";
import { PickStation } from "./pick";
import { DAY } from "./plan";
import { outings, wayFor, type Leg, type Mode, type Outing } from "./outing";
import { noAt } from "./renum";
import "./outings.css";

const PER = 5, MODES: { v: Mode; t: string }[] = [{ v: "few", t: "A few hours" }, { v: "day", t: "The whole day" }, { v: "night", t: "One night" }];
const things = new Set(WORTH), ready = signal(false);
const load = () => Promise.all([loadGuide(), loadSights(), loadThings(), loadPhotos()].map((p) => p.catch(() => {}))).then(() => { ready.value = true; });
/** The station nearest to you and a larger one of the same town: whichever has the better train. */
export function startsNear(at: { lat: number; lon: number }) {
  const l = nearStations(at, 8), a = l[0]; if (!a) return [];
  const b = l.slice(1).filter((x) => x.km < a.km + 4 && x.km < 12 && x.station.halts > a.station.halts * 1.3).sort((p, q) => q.station.halts - p.station.halts)[0];
  return b ? [a, b] : [a];
}
const said = (s: string) => { const m = /^.*?[.](?=\s[A-Z]|$)/.exec(s); return m && m[0].length > 30 ? m[0] : s.length > 170 ? `${s.slice(0, s.lastIndexOf(" ", 160))} …` : s; };

/** Train, time there, train: how the hours are spent. Roughly to scale: short rides keep room for their times. */
function Hours({ net, o, day }: { net: Network; o: Outing; day: number }) {
  const w = (m: number) => ({ flexGrow: Math.max(1, Math.round(m)) }), leg = (l: Leg, a: string, b: string) => <span class="og-leg" style={w(l.arr - l.dep)}><i /><b class="num">{fmtTime(l.dep)}<span aria-hidden="true">–</span><span class="sr"> to </span>{fmtTime(l.arr)}</b><small>{a}{b && <><br />{b}</>}</small></span>;
  const stay = o.leave - o.here, dusk = o.sunset;
  return <div class="og-hours">
    {leg(o.go, `Train ${noAt(net, o.go.train, day)}`, sayMins(o.go.arr - o.go.dep))}
    <span class="og-stay" style={w(Math.max(stay, 60))}><i>{dusk && o.back && <em style={{ left: `${Math.min(96, Math.max(4, ((dusk - o.here) / stay) * 100))}%` }} />}</i><b>{o.back ? `${sayMins(Math.round(stay / 5) * 5)} there` : "You stay"}</b>{dusk ? <small>{`Sunset ${fmtTime(dusk)}`}</small> : null}</span>
    {o.back && leg(o.back, `Train ${noAt(net, o.back.train, day)}`, o.last ? `Last one ${fmtTime(o.last.dep)}` : "The last one")}
  </div>;
}
function addAll(net: Network, o: Outing, day: number) {
  const before = plans.peek(), iso = dayQuery(day), code = (l: Leg, j: number) => net.stations[l.train.st[j]].code, ride = (l: Leg) => rideOf(net, l.train.no, code(l, l.j), code(l, l.k), dayQuery(Math.floor(l.dep / DAY)));
  const a = ride(o.go), b = o.back && ride(o.back); if (typeof a === "string" || typeof b === "string") return toast("One of the trains does not run on that day.");
  take({ id: newId(), name: `Train to ${a.toName}`, ride: a }); putOn(iso, { ...stopOf(o.spot), at: fmtTime(o.here) }); if (b) take({ id: newId(), name: `Train to ${b.toName}`, ride: b });
  tick("success"); toast(`In your trip: ${o.spot.name}${b ? ", there and back" : ""}`, "Undo", () => { plans.value = before; });
}
function One({ net, o, day, on, open }: { net: Network; o: Outing; day: number; on: boolean; open: () => void }) {
  const s = o.spot, st = net.stations[o.to], iso = dayQuery(day), t = townOwn(st.code), [stays, setStays] = useState<number | null>(null);
  useEffect(() => { if (on && !o.back) void countNear(s, ["homestay", "hotel", "resort", "hostel"], 4).then(setStays, () => {}); }, [on, o]);
  const had = !!takenRide(o.go.train.no, iso), maybe = mayMove(net, o.go.train, o.go.j, day) || (!!o.back && mayMove(net, o.back.train, o.back.j, day)), from = net.stations[o.from].code;
  return <li class={`og${on ? " on" : ""}`}>
    <button type="button" class="og-top" aria-expanded={on} onClick={() => { tick("select"); open(); }}>
      <Pic s={s} /><span class="og-name"><h2>{s.name}</h2><small>{kindOf(s)}. {o.way.by === "walk" ? `${o.way.mins} min on foot` : `About ${o.way.mins} min by road`} from {shortName(st)}</small></span>
    </button>
    <Hours net={net} o={o} day={day} />
    {on && <div class="og-more">
      {s.text && <p>{said(s.text)}</p>}
      {o.more.length > 0 && <p class="note">Also there: {o.more.map((x) => x.name).join(", ")}.</p>}
      {!o.back && stays !== null && <p class="note">{stays ? `${stays} places to stay within 4 km.` : "No place to stay is listed within 4 km."} {t && stays ? <button type="button" class="og-in" onClick={() => go(`town/${t.id}?show=stay`)}>See them</button> : null}</p>}
      {["museum", "fort", "lighthouse"].includes(s.cat) && <p class="note">{s.hours ? `Open: ${s.hours}.` : "Its hours are not known here. Ask before you set off."}</p>}
      {maybe && <p class="tk-bad"><Icon n="warning" size={18} />December’s times. They may have moved on 1 January: check on 139.</p>}
      {had ? <div class="acts"><Btn kind="main" icon="backpack" onTap={() => go("plan")}>It is in your trip</Btn></div> : <div class="acts"><Btn kind="main" icon="plus" onTap={() => addAll(net, o, day)}>{o.back ? "Add all of it to my trip" : "Add it to my trip"}</Btn></div>}
      <div class="acts"><Btn icon="train" onTap={() => go(`train/${o.go.train.no}?from=${from}&to=${st.code}&on=${iso}`)}>The train</Btn><Btn icon="map-pin" onTap={() => go(spotPath(s))}>The place</Btn></div>
    </div>}
  </li>;
}
export function OutingsView() {
  useEffect(() => { void load(); }, []);
  const q = route.value.q;
  if (q.get("pick")) return <PickStation to={false} onBack={() => history.back()} onPick={(c) => set({ pick: null, from: c }, true)} onNone={() => set({ pick: null, from: null }, true)} />;
  return <Need>{() => <List net={rail.value!} />}</Need>;
}
function set(o: Record<string, string | null>, replace = true) { const p = new URLSearchParams(route.peek().q); for (const [k, v] of Object.entries(o)) if (v) p.set(k, v); else p.delete(k); const s = p.toString(); go(`go${s ? `?${s}` : ""}`, replace); }
function List({ net }: { net: Network }) {
  const q = route.value.q, wk = weekMinute(now.value), today = Math.floor(wk / DAY), mode = (MODES.find((m) => m.v === q.get("for"))?.v ?? "few") as Mode;
  const pos = here.value ?? map.center, cell = pos ? `${pos.lat.toFixed(2)},${pos.lon.toFixed(2)}` : "", code = q.get("from");
  const starts = useMemo(() => { const s = code ? net.stations.find((x) => x.code === code) : null; return s ? [{ station: s, km: 0 }] : pos ? startsNear(pos) : []; }, [net, code, cell]);
  const spots = useMemo(() => told.value.list.filter((s) => things.has(s.cat) && !s.rough && worthIt(s)), [ready.value, towns.value.length, sights.value.length]);
  // to the station first: the way there and ten minutes at the counter
  const lead = starts[0] && !code && here.value ? Math.round(wayFor(starts[0].km).mins) + 10 : 5, slot = Math.floor((wk + lead) / 10) * 10;
  const find = (d: number) => outings(net, spots, { from: starts.map((s) => s.station.i), at: d === today ? Math.max(slot, today * DAY + 270) : d * DAY + ({ few: 420, day: 360, night: 480 })[mode], mode, today: d === today }).filter((o) => d !== today || o.go.dep >= wk);
  const asked = q.get("day"), chosen = asked !== null && /^[0-6]$/.test(asked) ? today + ((Number(asked) - (today % 7) + 7) % 7) : null, key = `${starts.map((s) => s.station.code)}|${mode}|${spots.length}|${slot}|${net.ready}`;
  const { day, all, moved } = useMemo(() => { const d = chosen ?? today, l = ready.value ? find(d) : []; if (chosen === null && ready.value && l.length < 3) { const n = find(today + 1); if (n.length > l.length) return { day: today + 1, all: n, moved: true }; } return { day: d, all: l, moved: false }; }, [key, chosen, ready.value]);
  const [page, setPage] = useState(0), [on, setOn] = useState(0), pages = Math.max(1, Math.ceil(all.length / PER)), p = page % pages, l = all.slice(p * PER, p * PER + PER), o = l[on];
  useEffect(() => { setPage(0); setOn(0); }, [starts[0]?.station.code, mode, day]);
  const dots: Dot[] = o ? [dotAt(net.stations[o.from], "end", net.stations[o.from].name), dotAt(net.stations[o.to], "end", net.stations[o.to].name), { lat: o.spot.lat, lon: o.spot.lon, kind: "stop", label: o.spot.name, color: "--mark", key: "spot" } as Dot].filter((d): d is Dot => !!d) : [];
  useDrawn(o ? [{ pts: path(net, o.go.train, o.go.j, o.go.k) }] : [], dots, o ? `${o.spot.name}${o.go.train.no}` : "", (k) => { if (k === "spot" && o) go(spotPath(o.spot)); });
  const s = starts[0]?.station;
  return <>
    <Head title="Take me somewhere" sub={s ? <button type="button" class="og-from" onClick={() => set({ pick: "1" }, false)}>From {s.name}<Icon n="caret-down" size={16} /></button> : "There and back by unreserved train"} />
    <Chips label="How long" value={mode} options={MODES} onChange={(v) => set({ for: v === "few" ? null : v })} />
    <Chips label="Day" value={day} options={Array.from({ length: 7 }, (_, i) => ({ v: today + i, t: i === 0 ? "Today" : i === 1 ? "Tomorrow" : dayNum(today + i) }))} onChange={(d) => set({ day: String(d % 7) })} />
    {!s ? <Empty icon="crosshair-simple" title="From where?" text="Turn on GPS, or choose a station to start from." act={here.value ? "Choose a station" : "Use GPS"} onTap={() => (here.value ? set({ pick: "1" }, false) : wantGps())} />
      : !ready.value ? <Wait text="Looking for outings" />
      : !all.length ? <Empty icon="train" title={`Nothing found for ${day === today ? "today" : "that day"}`} text={mode === "night" ? "No unreserved train goes on from here in time. Try another day." : `No unreserved train from ${s.name} leaves enough time for a stop and brings you back the same day. Try another day, or one night.`} />
      : <>
        {moved && <p class="note og-moved">Too late for today. These are for tomorrow.</p>}
        {day >= changeDay() && <p class="note og-moved">From 1 January some trains run at new times. Where only December’s time is known, it says so.</p>}
        <ol class="ogs">{l.map((x, i) => <One key={`${x.spot.name}${x.go.train.no}${day}`} net={net} o={x} day={day} on={i === on} open={() => setOn(i === on ? -1 : i)} />)}</ol>
        {pages > 1 && <div class="acts"><Btn icon="arrows-clockwise" wide onTap={() => { setPage(p + 1); setOn(0); document.querySelector(".scroller")?.scrollTo({ top: 0 }); }}>{p + 1 < pages ? "Show me others" : "Back to the first ones"}</Btn></div>}
        <p class="note og-end">Times by the timetable in the app. Trains run late, so do not count on the last one. Ways from a station are estimates.</p>
      </>}
  </>;
}
