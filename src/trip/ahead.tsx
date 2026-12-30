// The top of the Trip page: what comes next, what follows, and the reminders.
import { km, sayKm, sayMins } from "../app/location";
import { ask, call, native, shareText, showPhone, tick } from "../app/native";
import { go, here, now, toast } from "../app/state";
import { Btn, Empty, Head, Icon, Sect } from "../ui/kit";
import { rings } from "./addto";
import { bedFor, goTo, isoNo, lay, type Plan, type Stop } from "./plan";
import { riding } from "../trains/riding";
import { thePlan } from "./plans";
import { armed, mayRemind, ringAgain, toRing, unsure, wayOrGuess } from "./remind";
import { begins, ends, hm, isoOf } from "./ride";
import { tellPlan } from "./tell";
import { sayDay, today } from "./util";

export const wayPath = (s: Stop, was: { lat: number; lon: number; name: string } | null, by: string) => { const t = goTo(s)!; return `to/${t.lat.toFixed(5)},${t.lon.toFixed(5)}/${encodeURIComponent(s.ride ? s.ride.fromName : s.name)}?by=${by}${was ? `&from=${was.lat.toFixed(5)},${was.lon.toFixed(5)},${encodeURIComponent(was.name)}` : ""}`; };
export const trainPath = (s: Stop) => `train/${s.ride!.no}?from=${s.ride!.from}&to=${s.ride!.to}&on=${isoOf(s.ride!.dep)}`;
/** What is still to come, in order: not ticked off, not over by its time, not on a day that is gone. */
export function ahead(p: Plan | undefined, at: number) {
  const t = isoOf(at); return p ? lay(p).filter(({ stop: s, day }) => { const d = p.days[day], e = ends(s, d); if (s.done) return false; if (s.ride) return s.ride.arr + 30 * 60_000 > at; if (s.bed && d.date) return isoNo(d.date) + s.bed.nights > isoNo(t) && !(isoNo(d.date) < isoNo(t)); return (!d.date || d.date >= t) && (e === null || e + 60 * 60_000 > at); }) : [];
}
export function Ahead({ p }: { p: Plan | undefined }) {
  const at = now.value, l = ahead(p, at), n = l[0], me = here.value && at - here.value.t < 600_000 ? here.value : null;
  if (!p || !n) { const bed = p && bedFor(p, isoNo(today())); return <div class="tk-none">{bed ? <Bed s={bed} me={me} /> : <p>{p?.days.some((d) => d.stops.length) ? "Everything in your trip is done." : "Put a train, a ticket or your stay in here. The days, the way between them and the reminders then come by themselves."}</p>}</div>; }
  const s = n.stop, d = p.days[n.day], r = s.ride, b = begins(s, d), day = r ? isoOf(r.dep) : d.date, to = goTo(s), was = me && (!day || day === today()) ? { lat: me.lat, lon: me.lon, name: "where you are" } : n.was, w = was && to && km(was, to) > 0.08 ? wayOrGuess(was, to) : null;
  const go1 = to && <Btn icon="navigation-arrow" onTap={() => go(wayPath(s, was === n.was ? n.was : null, w?.by ?? "walk"))}>{r ? "To the station" : "Way there"}</Btn>;
  const wayText = w ? `${w.guess ? "about " : ""}${sayMins(w.mins)} ${w.by === "walk" ? "on foot" : "by road"}${was === n.was && was ? ` from ${was.name}` : " from here"}` : "";
  return <section class="tk-next" aria-label="Next">
    <h2>{day ? sayDay(day) : "Next"}</h2>
    {r ? <><div class="rly-run"><p class="rly-tt num">{hm(r.dep)}<Icon n="arrow-right" size={22} />{hm(r.arr)}</p><p class="rly-ab">{r.fromName} to {r.toName}</p></div>
      <p>Train {r.no}{r.coach || r.seat ? `, seat ${[r.coach, r.seat].filter(Boolean).join(" ")}` : ""}{r.pnr ? `, PNR ${r.pnr}` : ""}</p>
      {!s.done && unsure(r) && <p class="tk-bad"><Icon n="warning" size={18} />December’s time. A new timetable began on 1 January, so it may have moved: check on 139.</p>}
      {at < r.dep ? w && <p>Set off by <b>{hm(r.dep - (Math.round(w.mins) + 20) * 60_000)}</b>: {wayText}, and 20 min for the ticket.</p> : <p>{at < r.arr ? "By the timetable you are on it now." : "By the timetable it has arrived."}</p>}
      {s.note && <p class="tk-note">{s.note}</p>}
      {!s.done && <p class="note tk-ring">{rings(s)}</p>}
      <div class="acts">{armed.value === s.id && at > r.dep - 20 * 60_000 ? <Btn kind="main" icon="train" onTap={() => go("riding")}>Follow the train</Btn> : null}<Btn icon="train" onTap={() => (r.own ? go(`ticket?id=${s.id}`) : go(trainPath(s)))}>{r.own ? "Your ticket" : "The train"}</Btn>{at < r.dep && go1}{at < r.dep && <Btn icon="paper-plane-tilt" label="Tell someone about this train" onTap={() => { tick("select"); void shareText(tellPlan(r, unsure(r))); }} />}</div></>
      : <><p class="tk-what">{b !== null && <span class="num">{hm(b)}</span>}{s.name}</p>{w && <p>{sayKm(w.km)}, {wayText}</p>}{s.note && <p class="tk-note">{s.note}</p>}<div class="acts">{go1}{s.bed?.phone && <Btn icon="phone" onTap={() => call(s.bed!.phone!)}>Call {showPhone(s.bed.phone)}</Btn>}</div></>}
    {l.length > 1 && <Then p={p} l={l.slice(1, 6)} day={day} />}
  </section>;
}
/** On the first screen: the next thing of the trip, from the evening before on. */
export function UpNext() {
  const at = now.value, n = ahead(thePlan(), at)[0]; if (!n) return null;
  const s = n.stop, d = thePlan()!.days[n.day], r = s.ride, b = begins(s, d); if (b === null || b - at > 30 * 3_600_000 || (r && riding.value?.no === r.no)) return null;
  const me = here.value && at - here.value.t < 600_000 && b - at < 5 * 3_600_000 ? here.value : null, to = goTo(s), was = me ?? n.was, w = was && to && km(was, to) > 0.08 ? wayOrGuess(was, to) : null;
  const off = w ? b - (Math.round(w.mins) + (r ? 20 : 10)) * 60_000 : null, word = sayDay(isoOf(b));
  return <button type="button" class="up-next" onClick={() => { tick("select"); go("trip"); }}><b class="num">{hm(b)}</b><span><strong>{s.name}</strong><small>{`${word}${off && off > at ? `. Set off by ${hm(off)}` : off && at < b ? ". Time to set off" : ""}`}</small></span><Icon n="caret-right" size={18} /></button>;
}
/** What follows, under the day it is on. */
function Then({ p, l, day }: { p: Plan; l: ReturnType<typeof ahead>; day?: string }) {
  let last = day;
  return <ol class="tk-then">{l.flatMap((x) => { const s = x.stop, e = begins(s, p.days[x.day]), dd = s.ride ? isoOf(s.ride.dep) : p.days[x.day].date, head = dd && dd !== last ? <li key={`${s.id}-day`} class="tk-dd">{sayDay(dd)}</li> : null; last = dd ?? last;
    return [head, <li key={s.id}><button type="button" onClick={() => go("plan")}><span class="num">{e !== null ? hm(e) : ""}</span><Icon n={s.ride ? "train" : s.bed ? "bed" : "map-pin"} fill size={18} /><span><b>{s.name}</b>{s.ride && unsure(s.ride) && <small>December’s time, check on 139</small>}</span></button></li>]; })}</ol>;
}
function Bed({ s, me }: { s: Stop; me: { lat: number; lon: number } | null }) {
  const to = goTo(s), w = me && to ? wayOrGuess(me, to) : null;
  return <><h2>Tonight</h2><p class="tk-what">{s.name}</p>{w && <p>{sayKm(w.km)}, {w.guess ? "about " : ""}{sayMins(w.mins)} {w.by === "walk" ? "on foot" : "by road"} from here</p>}<div class="acts">{to && <Btn icon="navigation-arrow" onTap={() => go(wayPath(s, null, w?.by ?? "walk"))}>Way there</Btn>}{s.bed?.phone && <Btn icon="phone" onTap={() => call(s.bed!.phone!)}>Call {showPhone(s.bed.phone)}</Btn>}</div></>;
}
export const nextBell = () => toRing.value[0];
export function RemindersView() {
  const l = toRing.value, days = [...new Set(l.map((b) => isoOf(b.at)))];
  const test = async () => { const r = await ask("remind.set", { id: "try", title: "Reminders work", body: "This is how Safar will remind you.", at: Date.now() + 8000 }); mayRemind.value = !!r?.ok; if (r?.ok) void ringAgain(); toast(r?.ok ? "Lock the phone: it comes in 8 seconds." : "Notifications are off for Safar. Allow them in the iPhone’s Settings."); };
  return <><Head title="Reminders" sub={l.length ? `${l.length} to come` : undefined} home="trip" />
    {!native && <div class="warnbox"><Icon n="warning" /><span>In the browser nothing can ring while Safar is closed. The iPhone app does it. This is what it would say.</span></div>}
    {native && mayRemind.value === false && <div class="warnbox"><Icon n="warning" /><span>Notifications are off for Safar. Turn them on in the iPhone’s Settings, under Safar, Notifications.</span></div>}
    {native && <div class="acts"><Btn icon="bell" onTap={() => void test()}>Try one now</Btn></div>}
    {!l.length && <Empty icon="bell" title="No reminders yet" text="They come from your trip: the evening before a train, when to set off, and before your station." act="Add a ticket" onTap={() => go("ticket")} />}
    {days.map((d) => <Sect key={d} title={sayDay(d)}>{l.filter((b) => isoOf(b.at) === d).map((b) => <div class="tk-bell" key={b.id}><b class="num">{hm(b.at)}</b><span><b>{b.title}</b><span>{b.body}</span></span></div>)}</Sect>)}
    {l.length > 0 && <p class="note">They follow your trip: change a train or its stay and they change too. To switch them off for one thing, open it in the plan.</p>}
  </>;
}
