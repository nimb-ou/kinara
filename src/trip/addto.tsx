// "Add to my trip" on a train and on a place, and what then happens by itself.
import { useState } from "preact/hooks";
import { native } from "../app/native";
import { go, now, toast } from "../app/state";
import type { Spot } from "../app/types";
import { dayAfter } from "../core/days";
import type { Network } from "../core/network";
import { newId } from "../app/store";
import { Btn, Icon } from "../ui/kit";
import type { Ride, Stop } from "./plan";
import { plans, putOn, setPlan, stopOf, thePlan } from "./plans";
import { armed, mayRemind, take, toRing } from "./remind";
import { hm, isoOf, rideOf } from "./ride";
import { sayDay, today } from "./util";
import { riding } from "../trains/riding";

type Taken = Stop & { ride: Ride };
export const allStops = () => plans.value.flatMap((p) => p.days).flatMap((d) => d.stops);
/** This train on this day, when it is in the trip. */
export const takenRide = (no: string, iso: string) => allStops().find((s): s is Taken => s.ride?.no === no && isoOf(s.ride.dep) === iso);
const low = (s: string) => (/^(Today|Tomorrow|Yesterday)$/.test(s) ? s.toLowerCase() : s);
export const onDay = (iso: string) => low(sayDay(iso));
/** "Reminders today 20:00 and tomorrow 15:24. Alarm 6 km before Mararikulam." */
export function rings(s: Stop): string {
  if (s.done) return "Done";
  const l = toRing.value.filter((b) => b.id.startsWith(`${s.id}-`) && !b.id.endsWith("-soon")).map((b) => `${onDay(isoOf(b.at))} ${hm(b.at)}`), out: string[] = [], r = s.ride, t = now.value;
  if (s.remind === false) out.push("Reminders are off."); else if (!native) out.push("Reminders ring only in the iPhone app."); else if (mayRemind.value === false) out.push("Kinara may not send notifications: allow them in the iPhone’s Settings."); else if (l.length) out.push(`Reminds you ${l.join(" and ")}.`);
  if (r && r.arr > t) {
    if (r.wake === false) out.push("No alarm before the station."); else if (armed.value === s.id) { const a = riding.value!.alarm!; const far = `${a.meters / 1000} km before ${r.toName}`; out.push(a.rang ? "The alarm has rung." : native ? (a.sound === "none" ? "The phone does not let Kinara ring: allow notifications and alarms in its Settings." : a.sound === "notification" ? `A notification ${far}. To be woken by an alarm, allow alarms for Kinara in the iPhone’s Settings.` : a.sound === "alarm" ? `Alarm ${far}.` : `Setting the alarm ${far}.`) : `Alarm ${far}, while this page is open.`); }
    else if (r.own) out.push("No GPS alarm: this train is not in the timetable."); else if (native) out.push(r.dep - t > 36 * 3_600_000 ? `The alarm before ${r.toName} sets itself the day before.` : riding.value ? "The alarm sets itself after the ride you are on." : "");
  }
  return out.filter(Boolean).join(" ");
}
export const remove = (s: Stop) => { const p = plans.value.find((x) => x.days.some((d) => d.stops.some((y) => y.id === s.id))); if (!p) return; setPlan({ ...p, days: p.days.map((d) => ({ ...d, stops: d.stops.filter((x) => x.id !== s.id) })) }); toast(`Out of your trip: ${s.name}`, "Undo", () => { if (plans.value.some((x) => x.id === p.id)) setPlan(p); }); };

/** The button on a train's page, or that it is in your trip. Without a stop to get off at, it asks for that first. */
export function Take({ net, no, from, to, iso, kind, ask }: { net: Network; no: string; from: string; to: string | null; iso: string; kind: "main" | "quiet"; ask: () => void }) {
  const had = takenRide(no, iso);
  if (had) return <InTrip s={had} />;
  return <Btn kind={kind} icon="plus" wide onTap={() => { if (!to) return ask(); addRide(net, no, from, to, iso); }}>Add to my trip</Btn>;
}
export function addRide(net: Network, no: string, from: string, to: string, iso: string): boolean {
  const r = rideOf(net, no, from, to, iso); if (typeof r === "string") { toast(r === "day" ? "It does not run on that day." : "This train does not go there."); return false; }
  take({ id: newId(), name: `Train to ${r.toName}`, ride: r }); toast(`In your trip, ${onDay(iso)} ${hm(r.dep)}`); return true;
}
export function InTrip({ s }: { s: Stop }) {
  const day = s.ride ? isoOf(s.ride.dep) : plans.value.flatMap((p) => p.days).find((d) => d.stops.some((x) => x.id === s.id))?.date, text = rings(s);
  return <div class="tk-in"><p><Icon n="check" size={22} /><span><b>In your trip{day ? `, ${onDay(day)}` : ""}</b>{text && <span>{text}</span>}</span></p>
    <div class="acts"><Btn icon="backpack" onTap={() => go("trip")}>My trip</Btn>{s.ride && <Btn icon="ticket" onTap={() => go(`ticket?id=${s.id}`)}>Seat, PNR, note</Btn>}<Btn icon="trash" label="Take it out of the trip" onTap={() => remove(s)} /></div></div>;
}

/** A place: which day? A bed: which night? */
export function AddPlace({ s, stay }: { s: Spot; stay: boolean }) {
  const [open, setOpen] = useState(false), t = today(), had = allStops().find((x) => x.name === s.name && x.lat === s.lat && x.lon === s.lon && !x.done);
  if (had) return <InTrip s={had} />;
  const add = (iso: string) => { const x = stopOf(s); putOn(iso, x); setOpen(false); toast(`In your trip, ${onDay(iso)}`); };
  const days = [...new Set([t, dayAfter(t, 1440), ...(thePlan()?.days ?? []).flatMap((d) => (d.date && d.date > t ? [d.date] : []))])].sort().slice(0, 6), pin = s.cat === "pin" || !s.cat;
  const bed = () => go(`mystay?ll=${s.lat.toFixed(6)},${s.lon.toFixed(6)}${pin ? "" : `&name=${encodeURIComponent(s.name)}&cat=${s.cat}`}${s.phone && !s.central ? `&phone=${encodeURIComponent(s.phone)}` : ""}`);
  return <><div class="acts tk-add">{stay || pin ? <Btn kind={stay ? "main" : "quiet"} icon="bed" onTap={bed}>{stay ? "I’m staying here" : "My stay is here"}</Btn> : null}{!stay && <Btn icon="plus" onTap={() => setOpen(!open)}>Add to my trip</Btn>}</div>
    {open && <div class="tk-days" role="group" aria-label="Which day?">{days.map((d) => <button type="button" class="chip" key={d} onClick={() => add(d)}>{sayDay(d)}</button>)}<label class="chip tk-date"><Icon n="calendar-blank" size={18} />Another day<input type="date" aria-label="Another day" min={t} onChange={(e) => { const v = e.currentTarget.value; if (v) add(v); }} /></label></div>}</>;
}
