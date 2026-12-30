// A ticket you already have: from its message, or typed. It is kept on the phone only; nothing is looked up with the PNR.
import { useMemo, useState } from "preact/hooks";
import { rail } from "../app/rail";
import { sheet } from "../app/sheet";
import { go, route, toast } from "../app/state";
import { newId } from "../app/store";
import { dayMs } from "../core/days";
import { daysLabel, shiftDays } from "../core/format";
import type { Network } from "../core/network";
import { Need } from "../trains/parts";
import { PickStation } from "../trains/pick";
import { DAY } from "../trains/plan";
import { byNo } from "../trains/renum";
import { Btn, Head, Icon, Row } from "../ui/kit";
import { allStops, onDay, remove } from "./addto";
import { isoNo, type Ride } from "./plan";
import { take } from "./remind";
import { hm, isoOf, readTicket, rideOf } from "./ride";
import { Area, sayDay, today } from "./util";

const full = () => sheet.open("full", true);
export function In({ label, value, onInput, type = "text", mode, max = 60, hint }: { label: string; value: string; onInput: (v: string) => void; type?: "text" | "tel" | "date" | "time"; mode?: "numeric" | "tel"; max?: number; hint?: string }) {
  return <label class="tk-f"><span>{label}</span><input {...({ type } as object)} inputMode={mode} value={value} maxLength={type === "text" || type === "tel" ? max : undefined} placeholder={hint} autoCapitalize="words" autoComplete="off" autoCorrect="off" onFocus={full} onInput={(e) => onInput(e.currentTarget.value)} /></label>;
}
function Pick({ label, value, onPick, list, ask }: { label: string; value: string; onPick: (v: string) => void; list: { v: string; t: string }[]; ask: string }) {
  return <label class="tk-f"><span>{label}</span><select value={value} onChange={(e) => onPick(e.currentTarget.value)}><option value="" disabled>{ask}</option>{list.map((x) => <option key={x.v} value={x.v}>{x.t}</option>)}</select><Icon n="caret-down" size={18} /></label>;
}
export function TicketView() { return <Need>{() => <Ticket key={route.value.q.get("id") ?? ""} net={rail.value!} />}</Need>; }
function Ticket({ net }: { net: Network }) {
  const q = route.value.q, old = allStops().find((s) => s.id === q.get("id")), o = old?.ride;
  const [paste, setPaste] = useState(""), [no, setNo] = useState(o?.no ?? ""), [iso, setIso] = useState(o ? isoOf(o.dep) : today()), [from, setFrom] = useState(o?.from ?? ""), [to, setTo] = useState(o?.to ?? ""), [coach, setCoach] = useState(o?.coach ?? ""), [seat, setSeat] = useState(o?.seat ?? ""), [pnr, setPnr] = useState(o?.pnr ?? ""), [note, setNote] = useState(old?.note ?? "");
  const [own, setOwn] = useState(!!o?.own), [dep, setDep] = useState(o?.own ? hm(o.dep) : ""), [arr, setArr] = useState(o?.own ? hm(o.arr) : ""), [asks, setAsks] = useState<"from" | "to" | null>(null);
  const by = useMemo(() => new Map(net.stations.map((s) => [s.code, s])), [net.stations]);
  const all = /^\d{5}$/.test(no) ? byNo(net, no) : [], t = all[0], gone = /^\d{5}$/.test(no) && !t, typed = own || gone;
  const codes = t ? [...t.st].map((s) => net.stations[s]) : [], a = codes.findIndex((s) => s.code === from), b = codes.findIndex((s, i) => i > a && s.code === to);
  const got = !typed && t && a >= 0 && b > a && iso ? rideOf(net, t.no, from, to, iso) : null;
  const read = (x: string) => { setPaste(x); const r = readTicket(x, (c) => by.has(c)); if (r.no) setNo(r.no); if (r.iso) setIso(r.iso); if (r.from && r.to) { setFrom(r.from); setTo(r.to); } if (r.pnr) setPnr(r.pnr); if (r.coach) { setCoach(r.coach); setSeat(r.seat!); } };
  const said = paste.trim() ? readTicket(paste, (c) => by.has(c)) : null, saw = said && [said.no && "train", said.iso && "date", said.from && "stations", said.coach && "seat", said.pnr && "PNR"].filter(Boolean);
  const mine = (): Ride | null => { const A = by.get(from), B = by.get(to); if (!A || !B || A === B || !dep || !arr || !iso) return null; const m = (x: string) => { const [h, n] = x.split(":").map(Number); return (h * 60 + n) * 60_000; }, d0 = dayMs(isoNo(iso)), pt = (s: typeof A) => (s.lat === null || s.lon === null ? null : { lat: s.lat, lon: s.lon }), d = d0 + m(dep), e = d0 + m(arr); return { no: no.trim(), name: "", from, to, fromName: A.name, toName: B.name, dep: d, arr: e <= d ? e + 86_400_000 : e, a: pt(A), b: pt(B), own: true }; };
  const ride: Ride | null = typed ? mine() : got && typeof got === "object" ? got : null;
  const save = () => { if (!ride) return; const x = { id: old?.id ?? newId(), name: `Train to ${ride.toName}`, ...(old?.remind === false ? { remind: false } : {}), ...(old?.done ? { done: true } : {}), ...(note.trim() ? { note: note.trim() } : {}), ride: { ...ride, coach: coach.trim() || undefined, seat: seat.trim() || undefined, pnr: pnr.replace(/\D/g, "") || undefined, wake: o?.wake } }; take(x); toast(old ? "Changed" : `In your trip, ${onDay(iso)} ${hm(ride.dep)}`); go("trip", true); };
  if (asks) return <PickStation to={asks === "to"} onPick={(c) => { (asks === "from" ? setFrom : setTo)(c); setAsks(null); }} onBack={() => setAsks(null)} />;
  const runs = t ? daysLabel(shiftDays(t.days, Math.floor(t.dep[Math.max(0, a)] / DAY))) : "";
  const stn = (k: "from" | "to") => { const s = by.get(k === "from" ? from : to); return <Row lead={<Icon n="train" fill />} title={s?.name ?? (k === "from" ? "Where you get on" : "Where you get off")} sub={k === "from" ? "Get on" : "Get off"} end={<Icon n="caret-right" size={18} />} onTap={() => setAsks(k)} />; };
  return <>
    <Head title={old ? "Your ticket" : "Add a ticket"} home="trip" />
    {!old && <><Area value={paste} onInput={read} hint="Paste the booking message here" label="Booking message" />{saw && <p class="note tk-saw" role="status">{saw.length ? `Read from it: ${saw.join(", ")}. Check it below.` : "Nothing in it looks like a train ticket. Fill it in below."}</p>}</>}
    <div class="tk-two"><In label="Train number" value={no} onInput={(v) => { setNo(v.replace(/\D/g, "").slice(0, 5)); }} mode="numeric" hint="66313" /><In label="Date" type="date" value={iso} onInput={setIso} /></div>
    {t && <p class="tk-name"><b>{t.name}</b></p>}
    {t && !typed && <div class="tk-two"><Pick label="Get on" ask="Choose" value={a >= 0 ? from : ""} onPick={(v) => { setFrom(v); const k = codes.findIndex((s) => s.code === v); if (to && codes.findIndex((s, i) => i > k && s.code === to) < 0) setTo(""); }} list={codes.slice(0, -1).map((s) => ({ v: s.code, t: s.name }))} /><Pick label="Get off" ask="Choose" value={b > a ? to : ""} onPick={setTo} list={codes.slice(Math.max(0, a) + 1).map((s) => ({ v: s.code, t: s.name }))} /></div>}
    {typed && <>{gone && <p class="note">Train {no} is not in Kinara’s timetable. Take the times from your ticket.</p>}{stn("from")}{stn("to")}<div class="tk-two"><In label="Leaves" type="time" value={dep} onInput={setDep} /><In label="Arrives" type="time" value={arr} onInput={setArr} /></div></>}
    {got === "day" && <div class="warnbox"><Icon n="warning" /><span>By the timetable it does not run {/^\w+$/.test(sayDay(iso)) ? onDay(iso) : `on ${sayDay(iso)}`}. It runs {runs === "Daily" ? "daily" : runs}. <button type="button" class="rly-more" onClick={() => setOwn(true)}>My ticket says otherwise</button></span></div>}
    {ride && <div class="rly-run tk-got"><p class="rly-tt num">{hm(ride.dep)}<Icon n="arrow-right" size={22} />{hm(ride.arr)}</p><p>{ride.fromName} to {ride.toName}, {onDay(iso)}{typed ? ". Times as you typed them" : ""}</p></div>}
    <div class="tk-two"><In label="Coach" value={coach} onInput={(v) => setCoach(v.toUpperCase())} max={6} hint="S3" /><In label="Seat" value={seat} onInput={(v) => setSeat(v.toUpperCase())} max={12} hint="45" /></div>
    <In label="PNR" value={pnr} onInput={setPnr} mode="numeric" max={12} hint="If you want it at hand" />
    <Area value={note} onInput={setNote} hint="Note for this train" />
    <div class="tk-save"><Btn kind="main" wide icon="check" disabled={!ride} onTap={save}>{old ? "Save" : "Add to my trip"}</Btn>{!ride && <p class="note">{!no && !typed ? "It needs the train number, the date and your two stations." : got === "day" ? "Choose a day on which it runs." : typed ? "It needs both stations and both times." : no.length < 5 ? "A train number has five digits." : "Choose your two stations."}</p>}</div>
    {!old && <Row lead={<Icon n="magnifying-glass" />} title="No ticket yet?" sub="Find a train, then tap Add to my trip on its page" end={<Icon n="caret-right" size={18} />} onTap={() => go("trains")} />}
    {old && <div class="acts"><Btn icon="trash" kind="danger" onTap={() => { remove(old); go("trip", true); }}>Take it out of the trip</Btn></div>}
    <p class="note">Kept on this phone only. Kinara does not check a PNR: waiting list and changes are on Live status or 139.</p>
  </>;
}
