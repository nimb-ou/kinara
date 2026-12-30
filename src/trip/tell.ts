// "Tell someone": the message about your train, ready for WhatsApp or SMS. You choose who gets it; Safar sends nothing by itself.
import type { Fix } from "../app/state";
import { dayLabel } from "../core/days";
import type { Ride } from "./plan";
import { hm, isoOf } from "./ride";

const pin = (f: Fix) => `https://maps.google.com/?q=${f.lat.toFixed(5)},${f.lon.toFixed(5)}`;
/** Before the ride, by the timetable. */
export function tellPlan(r: Ride, /** its time may have moved with a new timetable */ unsure = false) {
  return `I’m taking train ${r.no} on ${dayLabel(isoOf(r.dep))}: ${hm(r.dep)} from ${r.fromName}, ${hm(r.arr)} at ${r.toName}.${r.coach || r.seat ? ` Seat ${[r.coach, r.seat].filter(Boolean).join(" ")}.` : ""} ${unsure ? "The time is from the old timetable and may change." : "Trains here often run late."}`;
}
export interface Riding { no: string; to: string; /** ms */ eta: number; /** minutes */ late: number; next: string | null; /** false: only the timetable says so */ seen: boolean }
/** On the train: how far it is, when you should be there, and where you are if GPS knows. */
export function tellNow(r: Riding, f: Fix | null, now: number) {
  const late = Math.abs(r.late) <= 2 ? "on time" : r.late > 0 ? `${Math.round(r.late)} min late` : `${Math.round(-r.late)} min early`, here = f && now - f.t < 300_000 && f.acc < 1000 ? ` I am here: ${pin(f)}` : "";
  return `I’m on train ${r.no}${r.seen ? `, ${late}` : ""}. ${r.next && r.next !== r.to ? `The next stop is ${r.next}. ` : ""}I should be at ${r.to} around ${hm(r.eta)}${r.seen ? "" : ", by the timetable"}.${here}`;
}
