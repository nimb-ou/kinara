// The plan: days, stops in order, how far it is from one to the next. Order by buttons, by dragging, or the shortest way.
import { signal } from "@preact/signals";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { sayKm, sayMins } from "../app/location";
import { call, tick } from "../app/native";
import { nearStations, rail } from "../app/rail";
import { sheet } from "../app/sheet";
import { go, here, now, toast } from "../app/state";
import { newId } from "../app/store";
import type { Spot } from "../app/types";
import { dayLabel, dayNo } from "../core/days";
import { towns } from "../guide/data";
import { map, mapReady, type Dot, type LatLon } from "../map/map";
import { catOf } from "../places/cats";
import { find } from "../places/data";
import { shortName } from "../trains/parts";
import { between } from "../trains/plan";
import { Btn, Chips, Empty, Field, Head, Icon, Row, Wait } from "../ui/kit";
import { after, bedFor, dropStop, goTo, isoNo, lay, moveTo, pathKm, placed, planText, shortest, step, type Plan, type Stop } from "./plan";
import { addStop, dayOn, newPlan, planOn, plans, setPlan, stopOf, thePlan } from "./plans";
import { openSpot, savedByDistance } from "./savedview";
import { trainPath, wayPath } from "./ahead";
import { rings } from "./addto";
import { onDay as spentOn, rupees } from "./money";
import { spent } from "./moneyview";
import { notes } from "./notes";
import { patchStop, wake, wayOrGuess, unsure } from "./remind";
import { clash, hm, isoOf, keepDates, nightTrain, rideNow, slot } from "./ride";
import { plural } from "../core/format";
import { noAt } from "../trains/renum";
import { Area, copy, sayDay, today } from "./util";

export const open = signal("");
const adding = signal<string | null>(null), naming = signal(false);
/** After moving things by hand: a train goes back to the day it runs. */
const setTrue = (p: Plan) => { const k = keepDates(p, newId); setPlan(k); if (k !== p) toast("A train stays on its date. Change the date in its ticket."); };
const undoable = (p: Plan, next: Plan, text: string) => { setPlan(next); toast(text, "Undo", () => { if (plans.value.some((x) => x.id === p.id)) setPlan(p); else plans.value = [...plans.value, p]; }); };

/** The stations a train of the trip passes between getting on and off; straight for a ticket typed by hand. */
const run = (r: NonNullable<Stop["ride"]>): LatLon[] => { const net = rail.value, f = net?.ready ? rideNow(net, r) : null, k = f ? f.t.st.findIndex((x, i) => i > f.j && net!.stations[x].code === r.to) : -1; return f && k > 0 ? [...f.t.st.slice(f.j, k + 1)].flatMap((x): LatLon[] => { const { lat, lon } = net!.stations[x]; return lat && lon ? [[lat, lon]] : []; }) : [r.a, r.b].flatMap((x): LatLon[] => (x ? [[x.lat, x.lon]] : [])); };
export function PlanView() {
  const p = thePlan(), rows = p ? lay(p) : [], pts = rows.filter((r) => placed(r.stop)), sig = rows.map((r) => `${r.n}${r.stop.name}${r.stop.lat}${r.stop.lon}${r.stop.ride?.no}`).join();
  useEffect(() => {
    if (!mapReady.value) return;
    const at = rows.flatMap((r): LatLon[] => (r.stop.ride ? [r.stop.ride.a, r.stop.ride.b] : [goTo(r.stop)]).filter((x) => !!x).map((x) => [x!.lat, x!.lon]));
    if (!at.length) { map.dots("plan", null); map.line("plan", null); map.line("plan-rail", null); return; }
    const own = rows.flatMap((r): LatLon[][] => { const to = goTo(r.stop); return r.was && to && r.km! > 0.08 ? [[[r.was.lat, r.was.lon], [to.lat, to.lon]]] : []; }), trains = rows.flatMap((r): LatLon[][] => (r.stop.ride ? [run(r.stop.ride)] : [])).filter((l) => l.length > 1);
    map.line("plan", own.length ? own : null, { width: 3, dash: true }); map.line("plan-rail", trains.length ? trains : null, { width: 4, color: "--ink" });
    map.dots("plan", rows.flatMap((r): Dot[] => { const { ride: k, id } = r.stop; return k ? [{ p: k.a, t: k.fromName }, { p: k.b, t: k.toName }].flatMap((x) => (x.p ? [{ ...x.p, label: x.t, kind: "end" as const, key: id }] : [])) : placed(r.stop) ? [{ lat: r.stop.lat, lon: r.stop.lon, label: `${r.n} ${r.stop.name}`, kind: "town" as const, key: id }] : []; }).filter((x, i, l) => x.kind !== "end" || l.findIndex((y) => y.label === x.label) === i), (id) => { open.value = id; sheet.open("half"); requestAnimationFrame(() => document.querySelector(`[data-stop="${id}"]`)?.scrollIntoView({ block: "center" })); });
    const t = setTimeout(() => map.fit(at, 14), 120); return () => clearTimeout(t);
  }, [sig, mapReady.value, rail.value?.ready]);
  useEffect(() => () => { map.dots("plan", null); map.line("plan", null); map.line("plan-rail", null); adding.value = null; naming.value = false; }, []);
  if (!p) return <><Head title="Plan" home="trip" /><Empty icon="flag" title="No plan yet" text="Put towns, places and anything else in order, by day if you like. Nothing has to have a date." act="Start a plan" onTap={() => { dayOn.value = newPlan().days[0].id; adding.value = dayOn.value; sheet.to("full"); }} /></>;
  if (adding.value) return <Add p={p} />;
  const stops = rows.length, put = (days: Plan["days"]) => setPlan({ ...p, days });
  const order = () => { const days = p.days.map((d) => ({ ...d, stops: shortest(d.stops) })); const was = pathKm(pts.map((r) => r.stop as Stop & { lat: number; lon: number })), next = { ...p, days }, now = pathKm(lay(next).filter((r) => placed(r.stop)).map((r) => r.stop as Stop & { lat: number; lon: number })); if (days.every((d, i) => d.stops === p.days[i].stops)) toast("This is already the shortest order."); else undoable(p, next, was - now >= 0.1 ? `${sayKm(was - now)} shorter. Each day still starts where it did.` : "Order changed. Each day still starts where it did."); };
  return <>
    <Head title={naming.value ? "Name of the plan" : p.name} sub={stops ? `${plural(p.days.length, "day")}, ${plural(stops, "stop")}` : undefined} home="trip" end={<Btn icon="pencil-simple" label="Rename or delete this plan" onTap={() => (naming.value = !naming.value)} />} />
    {naming.value && <form class="tp-budget" onSubmit={(e) => { e.preventDefault(); naming.value = false; }}><label class="field"><input type="text" aria-label="Name of the plan" value={p.name} autoFocus onFocus={() => sheet.open("full", true)} onInput={(e) => setPlan({ ...p, name: e.currentTarget.value.slice(0, 60) })} onBlur={() => { if (!p.name.trim()) setPlan({ ...p, name: "My plan" }); }} /></label><Btn onTap={() => (naming.value = false)}>Done</Btn><Btn icon="trash" kind="danger" label="Delete this plan" onTap={() => { naming.value = false; plans.value = plans.value.filter((x) => x.id !== p.id); toast(`Deleted ${p.name}`, "Undo", () => { plans.value = [...plans.value, p]; planOn.value = p.id; }); }} /></form>}
    {(plans.value.length > 1 || stops > 0) && <Chips label="Plans" value={p.id} options={[...plans.value.map((x) => ({ v: x.id, t: x.name || "Unnamed" })), { v: "+", t: "New plan", icon: "map-trifold" }]} onChange={(v) => { open.value = ""; if (v === "+") newPlan(); else planOn.value = v; }} />}
    <Days p={p} rows={rows} />
    <div class="acts"><Btn icon="plus" onTap={() => { const last = p.days.at(-1)?.date; put([...p.days, { id: newId(), ...(last ? { date: isoOf(Date.parse(`${last}T12:00:00+05:30`) + 86_400_000) } : {}), stops: [] }]); }}>Add a day</Btn><Btn icon="ticket" onTap={() => go("ticket")}>Ticket</Btn><Btn icon="bed" onTap={() => go("mystay")}>My stay</Btn>{pts.length > 2 && <Btn icon="path" onTap={order}>Shortest order</Btn>}</div>
    {stops > 0 && <div class="acts"><Btn icon="copy" onTap={() => void copy(planText(p, dayLabel, sayKm), "Plan copied as text")}>Copy as text</Btn></div>}
    {stops > 1 && <p class="note">Tap a way to see it on the map. “About” is a guess from the straight distance, until the way is worked out.</p>}
  </>;
}

/** Between two stops far enough apart: the unreserved trains, from a station near the one to a station near the other. */
function ByTrain({ a, b, date }: { a: { lat: number; lon: number }; b: { lat: number; lon: number }; date?: string }) {
  const net = rail.value, today = dayNo(now.value), day = date && dayNo(Date.parse(`${date}T12:00:00+05:30`)) > today ? dayNo(Date.parse(`${date}T12:00:00+05:30`)) : today;
  const way = useMemo(() => {
    if (!net?.ready) return null; const A = nearStations(a, 3, 1, 12), B = nearStations(b, 3, 1, 12); if (!A.length || !B.length || A.some((x) => B.some((y) => y.station === x.station))) return null;
    const all = A.flatMap((x) => B.map((y) => ({ x, y, l: between(net, x.station.i, y.station.i, day) }))), score = (w: (typeof all)[number]) => w.l.length - (w.x.km + w.y.km) * 1.5 + (w.l.length ? 40 : 0); return all.sort((p, q) => score(q) - score(p))[0];
  }, [net, a.lat, a.lon, b.lat, b.lon, day]);
  if (!way) return null; const { x, y, l } = way, mins = l.map((t) => t.arr - t.dep).sort((p, q) => p - q)[l.length >> 1];
  return <button type="button" class="tp-train" onClick={() => { tick("select"); go(`trains/go/${x.station.code}/${y.station.code}${day > today ? `?day=${day % 7}&at=05:00` : ""}`); }}><Icon n="train" fill size={18} /><span><b>{shortName(x.station)} to {shortName(y.station)}</b> {l.length ? `about ${sayMins(mins)}, ${l.length === 1 ? "one unreserved train" : `${l.length} unreserved trains`} ${day > today ? "that day" : "a day"}` : "with a change of train"}</span><Icon n="caret-right" size={18} /></button>;
}
/** What the day has cost and what you wrote down, once there is something. */
function DaySum({ iso }: { iso: string }) {
  const rs = spentOn(spent.value, iso), n = notes.value.filter((x) => today(x.at) === iso).length; if (!rs && !n) return null;
  return <div class="tk-sum">{rs > 0 && <button type="button" onClick={() => go("money")}><Icon n="wallet" size={18} />{rupees(rs)} spent</button>}{n > 0 && <button type="button" onClick={() => go("notes")}><Icon n="note-pencil" size={18} />{plural(n, "note")}</button>}</div>;
}
/** A night of the trip without a bed: near where the day ends. Not on the way home, and not aboard a night train. */
function NoBed({ p, i }: { p: Plan; i: number }) {
  const d = p.days[i], s = d.stops.at(-1); if (!d.date || !s || d.date < today() || bedFor(p, isoNo(d.date)) || nightTrain(d) || (i > 0 && i === p.days.length - 1 && s.ride)) return null;
  const end = [...d.stops].reverse().map((x) => ({ at: after(x), name: x.ride ? x.ride.toName : x.name })).find((x) => x.at); if (!end) return null;
  return <div class="tk-nobed"><p><Icon n="bed" size={20} />No bed for this night yet</p><div class="acts"><Btn onTap={() => go(`discover?at=${end.at!.lat.toFixed(5)},${end.at!.lon.toFixed(5)},${encodeURIComponent(end.name)}&show=stay`)}>Stays near {end.name}</Btn><Btn onTap={() => go(`mystay?on=${d.date}`)}>I have one</Btn></div></div>;
}
interface Drag { id: string; y0: number; dy: number; day: number; at: number }
function Days({ p, rows }: { p: Plan; rows: ReturnType<typeof lay> }) {
  const box = useRef<HTMLDivElement>(null), [drag, setDrag] = useState<Drag | null>(null), live = useRef<{ y: number; top: number; raf: number } | null>(null);
  const scroller = () => box.current!.closest<HTMLElement>(".scroller")!;
  // where a finger at height y would drop the stop: the day, and the place among its other stops
  const target = (y: number, id: string) => {
    const days = [...box.current!.querySelectorAll<HTMLElement>("[data-day]")]; let day = days.findIndex((d) => y < d.getBoundingClientRect().bottom); if (day < 0) day = days.length - 1;
    const others = [...days[day].querySelectorAll<HTMLElement>("[data-stop]")].filter((e) => e.dataset.stop !== id);
    const at = others.findIndex((e) => { const r = e.getBoundingClientRect(); return y < r.top + r.height / 2; });
    return { day, at: at < 0 ? others.length : at };
  };
  const down = (e: PointerEvent, id: string) => {
    if (e.button) return; e.preventDefault(); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); tick("select"); open.value = "";
    const s = scroller(), y0 = e.clientY; live.current = { y: y0, top: s.scrollTop, raf: 0 };
    const run = () => { const l = live.current; if (!l) return; const edge = l.y < 130 ? -8 : l.y > innerHeight - 150 ? 8 : 0; if (edge) s.scrollTop += edge; setDrag({ id, y0, dy: l.y - y0 + s.scrollTop - l.top, ...target(l.y, id) }); l.raf = requestAnimationFrame(run); };
    s.style.scrollSnapType = "none"; run();
  };
  const move = (e: PointerEvent) => { if (live.current) live.current.y = e.clientY; };
  const up = (e: PointerEvent, ok: boolean) => { const l = live.current; if (!l) return; cancelAnimationFrame(l.raf); live.current = null; scroller().style.scrollSnapType = ""; const id = drag?.id; setDrag(null); if (ok && id) { const t = target(e.clientY, id); setTrue(moveTo(p, id, t.day, t.at)); tick("tap"); } };
  useEffect(() => () => { if (live.current) cancelAnimationFrame(live.current.raf); }, []);
  const next = rows.find((r) => !r.stop.done)?.stop.id, net = rail.value, bad = clash(p, wayOrGuess);
  return <div ref={box} class={drag ? "tp-dragging" : ""}>{p.days.map((d, i) => {
    const mine = rows.filter((r) => r.day === i); let k = 0;
    return <section class={`tp-dayplan${drag && drag.day === i && drag.at >= mine.filter((r) => r.stop.id !== drag.id).length ? " drop-end" : ""}`} data-day={i} key={d.id}>
      <h2><span>{p.days.length > 1 || d.date ? `Day ${i + 1}` : "Stops"}{d.date && <small> {sayDay(d.date)}</small>}</span>
        <label class="tp-date"><Icon n="calendar-blank" size={20} /><span>{d.date ? "Change" : "Date"}</span><input type="date" aria-label={`Date of day ${i + 1}`} value={d.date ?? ""} onInput={(e) => { const v = e.currentTarget.value; setTrue({ ...p, days: p.days.map((x) => (x.id === d.id ? { ...x, date: v || undefined } : x)) }); }} /></label>
        {p.days.length > 1 && <button type="button" class="tp-x" aria-label={`Remove day ${i + 1}`} onClick={() => undoable(p, { ...p, days: p.days.filter((x) => x.id !== d.id) }, d.stops.length ? `Day ${i + 1} and its stops removed` : `Day ${i + 1} removed`)}><Icon n="x" size={18} /></button>}</h2>
      {d.date && <DaySum iso={d.date} />}
      {mine.map((r) => { const s = r.stop, on = open.value === s.id, me = drag?.id === s.id, slotAt = me ? -1 : k++, first = i === 0 && r.at === 0, last = i === p.days.length - 1 && r.at === d.stops.length - 1, to = goTo(s), w = r.was && to && r.km! > 0.08 ? wayOrGuess(r.was, to) : null;
        const lost = s.ride && !s.ride.own && !s.done && net?.ready && s.ride.arr > now.value && !rideNow(net, s.ride), f = s.ride && net?.ready ? rideNow(net, s.ride) : null, edit = (o: Partial<Stop>) => patchStop(s.id, (x) => ({ ...x, ...o }));
        return <div key={s.id} data-stop={s.id} class={`tp-stop${me ? " held" : ""}${r === mine[0] && !(r.km !== null && r.km > 0.08) ? " starts" : ""}${r === mine[mine.length - 1] ? " ends" : ""}${drag && drag.day === i && drag.at === slotAt ? " drop" : ""}${s.done ? " done" : ""}${on ? " on" : ""}`} style={me ? { transform: `translateY(${drag!.dy}px)` } : undefined}>
          {r.km !== null && r.km > 0.08 && !me && (w ? <button type="button" class="tp-leg" onClick={() => go(wayPath(s, r.was, w.by))}>{w.guess ? "About " : ""}{sayKm(w.km)}, {sayMins(w.mins)} {w.by === "walk" ? "on foot" : "by road"}<Icon n="caret-right" size={14} /></button> : <p class="tp-leg">{sayKm(r.km)} in a straight line</p>)}
          {!me && r.km !== null && r.km > 8 && to && <ByTrain a={r.was!} b={to} date={d.date} />}
          <div class="tp-line"><button type="button" class="tp-main" aria-expanded={on} onClick={() => { tick("select"); open.value = on ? "" : s.id; }}><span class={`tp-num${s.id === next ? " next" : ""}${s.ride ? " rail" : ""}`}>{s.done ? <Icon n="check" size={17} /> : s.ride ? <Icon n="train" fill size={17} /> : s.bed ? <Icon n="bed" fill size={17} /> : r.n}</span><span class="tp-mid"><b>{s.ride ? <><span class="num">{hm(s.ride.dep)}</span> {s.name}</> : <>{s.at && <span class="num">{s.at} </span>}{s.name}</>}</b>
              {s.ride ? <span>{f ? noAt(net!, f.t, f.start) : s.ride.no} from {s.ride.fromName}, arrives {hm(s.ride.arr)}{s.ride.coach || s.ride.seat ? `, seat ${[s.ride.coach, s.ride.seat].filter(Boolean).join(" ")}` : ""}</span> : (s.cat || s.bed) && <span>{[s.cat && catOf(s.cat).t, s.bed && plural(s.bed.nights, "night")].filter(Boolean).join(", ")}</span>}
              {s.ride && !s.done && !lost && unsure(s.ride) && <span class="tk-bad"><Icon n="warning" size={16} />December’s time, it may have moved. Check on 139.</span>}
              {s.note && !on && <span class="tk-note">{s.note}</span>}
              {(lost || (!s.done && bad[s.id])) && <span class="tk-bad"><Icon n="warning" size={16} />{lost ? "The timetable no longer has this train like that on this day. Check it." : bad[s.id]}</span>}</span></button>
            <button type="button" class="tp-grip" aria-label={`Drag to move ${s.name}`} tabIndex={-1} onPointerDown={(e) => down(e, s.id)} onPointerMove={move} onPointerUp={(e) => up(e, true)} onPointerCancel={(e) => up(e, false)}><Icon n="list" size={22} /></button></div>
          {on && <div class="tp-open">
            <div class="acts">{s.ride ? <><Btn icon="train" onTap={() => go(s.ride!.own ? `ticket?id=${s.id}` : trainPath(s))}>The train</Btn>{!s.ride.own && <Btn icon="ticket" onTap={() => go(`ticket?id=${s.id}`)}>Ticket</Btn>}</> : <>{placed(s) && <Btn icon="navigation-arrow" onTap={() => go(wayPath(s, null, w?.by ?? "walk"))}>Way there</Btn>}{s.bed?.phone && <Btn icon="phone" onTap={() => call(s.bed!.phone!)}>Call</Btn>}{s.bed ? <Btn icon="pencil-simple" onTap={() => go(`mystay?id=${s.id}`)}>Change</Btn> : placed(s) && <Btn onTap={() => openSpot(s)}>Open</Btn>}</>}</div>
            <div class="acts">{!s.ride && <label class="tp-date tk-time"><Icon n="clock" size={18} /><span>{s.at ?? "Set a time"}</span><input type="time" aria-label={`Time for ${s.name}`} value={s.at ?? ""} onChange={(e) => { const v = e.currentTarget.value, x = { ...s, at: v || undefined }; setPlan({ ...p, days: p.days.map((y) => (y.id === d.id ? (v ? slot(y, x) : { ...y, stops: y.stops.map((z) => (z.id === s.id ? x : z)) }) : y)) }); }} /></label>}
              {(s.ride || s.at) && <Btn icon={s.remind === false ? "bell-slash" : "bell"} onTap={() => edit({ remind: s.remind === false ? undefined : false })}>{s.remind === false ? "Reminders off" : "Reminders on"}</Btn>}
              {s.ride && !s.ride.own && <Btn icon="alarm" onTap={() => wake(s, s.ride!.wake === false)}>{s.ride.wake === false ? "Alarm off" : "Alarm on"}</Btn>}</div>
            {(s.ride || s.at) && !s.done && <p class="note">{rings(s)}</p>}
            {!s.ride && !s.bed && <Area value={s.note ?? ""} onInput={(v) => edit({ note: v || undefined })} hint="Your note" label={`Your note on ${s.name}`} />}
            <div class="acts"><Btn icon="caret-up" label={`Move ${s.name} up`} disabled={first} onTap={() => setTrue(step(p, s.id, -1))} /><Btn icon="caret-down" label={`Move ${s.name} down`} disabled={last} onTap={() => setTrue(step(p, s.id, 1))} /><Btn icon="check" onTap={() => { edit({ done: !s.done }); open.value = ""; }}>{s.done ? "Not done" : "Done"}</Btn><Btn icon="trash" kind="danger" label={`Remove ${s.name}`} onTap={() => undoable(p, dropStop(p, s.id), `Removed ${s.name}`)} /></div></div>}
        </div>; })}
      {!drag && <NoBed p={p} i={i} />}
      <Row lead={<Icon n="plus" />} title={mine.length ? "Add a stop" : "Add the first stop"} onTap={() => { dayOn.value = d.id; adding.value = d.id; sheet.to("full"); }} />
    </section>;
  })}</div>;
}

function Add({ p }: { p: Plan }) {
  const [q, setQ] = useState(""), [hits, setHits] = useState<Spot[] | null>(null), [bad, setBad] = useState(false), seq = useRef(0), k = q.trim();
  const i = p.days.findIndex((d) => d.id === adding.value), n = p.days[i]?.stops.length ?? 0;
  useEffect(() => {
    const me = ++seq.current; setBad(false);
    if (k.length < 2) { setHits(null); return; }
    const t = setTimeout(() => find(k, here.value ?? map.center, 25).then((x) => { if (me === seq.current) setHits(x.map((f) => f.spot)); }, () => { if (me === seq.current) { setBad(true); setHits([]); } }), 160);
    return () => clearTimeout(t);
  }, [k]);
  const add = (s: Stop) => { addStop(s); setQ(""); toast(`Added ${s.name}`); };
  const row = (s: Spot, key: string) => { const c = catOf(s.cat); return <Row key={key} lead={<span class="dotc" style={{ background: `var(${c.color})` }}><Icon n={c.icon} fill size={18} /></span>} title={s.name} sub={[c.t, s.area].filter(Boolean).join(", ")} end={<Icon n="plus" />} onTap={() => add(stopOf(s))} />; };
  const mine = savedByDistance();
  return <>
    <header class="head"><button type="button" class="nav" aria-label="Back to the plan" onClick={() => (adding.value = null)}><Icon n="caret-left" size={22} /></button><div class="ht"><h1>Add stops</h1><p>{p.days.length > 1 ? `Day ${i + 1}, ` : ""}{n} so far</p></div><Btn onTap={() => (adding.value = null)}>Done</Btn></header>
    <Field value={q} onInput={setQ} hint="Town, place, or anything" />
    {k && <Row lead={<Icon n="note-pencil" />} title={`Add “${k}” as written`} sub="Without a place on the map" end={<Icon n="plus" />} onTap={() => add({ id: newId(), name: k })} />}
    {k.length >= 2 ? <>{hits === null ? <Wait text="Looking" /> : hits.map((s, n) => row(s, `${n}${s.name}`))}{bad && <p class="note">The list of places did not load. You can still add it as written.</p>}</>
      : !k && <>{mine.length > 0 && <section class="sect"><h2>Saved places</h2>{mine.slice(0, 12).map((s, n) => row(s, `s${n}`))}</section>}
        <section class="sect"><h2>Towns in the guide</h2>{towns.value.map((t) => row({ name: t.name, cat: "town", lat: t.lat, lon: t.lon, town: t.id, area: t.state }, t.id))}{!towns.value.length && <Wait text="Opening the guide" />}</section></>}
  </>;
}
