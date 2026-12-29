// What kind of train this is and whether you can just turn up with an unreserved ticket. Rules by type and name:
// the timetable does not list coaches, so nothing here is a promise.
import type { Train } from "../core/network";

/** open: every coach is unreserved · general: normally carries general coaches · reserved: a booking is needed · ask: not known */
export type Seat = "open" | "general" | "reserved" | "ask";

const OPEN = new Set(["MEMU", "DEMU", "Pass"]);
const BOOKED = new Set(["VB", "Raj", "Shtb", "JShtb", "Drnt", "GR"]);
const BOOKED_NAME = /vande ?bharat|rajdhani|shatabdi|shatabadi|duronto|garib ?rath|humsafar|tejas|\buday\b|double[ -]?decker|\byuva\b|\ba\.?c\.?\b/i;

export function seatOf(t: Pick<Train, "type" | "name" | "no">): Seat {
  if (BOOKED.has(t.type) || BOOKED_NAME.test(t.name) || /^26\d{3}$/.test(t.no)) return "reserved";
  if (OPEN.has(t.type) || /antyodaya/i.test(t.name)) return "open";
  return t.type === "Toy" ? "ask" : "general";
}
export const seatShort: Record<Seat, string> = { open: "all unreserved", general: "normally has general coaches", reserved: "reserved only", ask: "ask about tickets" };
export const seatLong: Record<Seat, string> = {
  open: "Every coach is unreserved. Buy a ticket at the counter and get on.",
  general: "Normally has general coaches at the ends. An unreserved ticket for this kind of train is enough for those; other coaches need a reservation.",
  reserved: "Reserved only. An unreserved ticket is not valid on this train.",
  ask: "A hill or heritage train. Ask at the station about tickets.",
};

/** How far the times can be trusted: this year's, a 2017 copy, or a 2017 train that this year's timetable does not have. */
export type Age = "now" | "old" | "gone";
export const ageOf = (t: Pick<Train, "source">): Age => (!t.source.includes("2017") ? "now" : t.source.includes("doesn't list") ? "gone" : "old");

/** "Alappuzha – Ernakulam Junction MEMU" is only its two ends and its kind; this gives a name only when there is one. */
export const isLocal = (t: Pick<Train, "type">) => OPEN.has(t.type);

/** Southern Railway's new timetable, whose station times are not in the data yet. Take this out when they are. */
const CHANGE = Date.UTC(2026, 11, 31, 18, 30), SOUTH = new Set(["Kerala", "Tamil Nadu", "Puducherry"]);
export const changeNote = (ms: number, states: (string | null | undefined)[]) => !states.some((s) => s && SOUTH.has(s)) || ms < CHANGE - 7 * 86_400_000 ? ""
  : ms < CHANGE ? "Southern Railway starts a new timetable on 1 January 2027. Times and numbers may change from that day." : "Southern Railway has had a new timetable since 1 January 2027. These times are from before it. Check the train on live running status, on 139 or at the station.";
