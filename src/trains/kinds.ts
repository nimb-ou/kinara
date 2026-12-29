// What kind of train this is and whether you can just turn up with an unreserved ticket. Rules by type and name, and what pages
// about single trains say (coaches.ts): the timetable itself does not list coaches.
import type { Train } from "../core/network";
import { HAS, OPEN as ALL_OPEN, RESERVED } from "./coaches";

/** open: every coach is unreserved · general: normally carries general coaches · reserved: a booking is needed · ask: not known */
export type Seat = "open" | "general" | "reserved" | "ask";

const OPEN = new Set(["MEMU", "DEMU", "Pass"]);
const BOOKED = new Set(["VB", "Raj", "Shtb", "JShtb", "Drnt", "GR"]);
const BOOKED_NAME = /vande ?bharat|rajdhani|shatabdi|shatabadi|duronto|garib ?rath|humsafar|tejas|\buday\b|double[ -]?decker|\byuva\b|\ba\.?c\.?\b/i;

export function seatOf(t: Pick<Train, "type" | "name" | "no">): Seat {
  if (RESERVED.has(t.no) || BOOKED.has(t.type) || BOOKED_NAME.test(t.name) || /^26\d{3}$/.test(t.no)) return "reserved";
  if (ALL_OPEN.has(t.no) || OPEN.has(t.type) || /antyodaya/i.test(t.name)) return "open";
  return t.type === "Toy" ? "ask" : "general";
}
/** General coaches read on a page about this very train: how many, and when that page was written. */
export const seen = (t: Pick<Train, "no">) => HAS[t.no] ?? null;
export const seatShort = (t: Pick<Train, "no">, s: Seat) => ({ open: "all unreserved", general: seen(t) ? "has general coaches" : "usually has general coaches", reserved: "reserved only", ask: "ask about tickets" })[s];
export function seatLong(t: Pick<Train, "no">, s: Seat): string {
  if (s === "open") return "Every coach is unreserved. Buy a ticket at the counter and get on.";
  if (s === "reserved") return "Reserved only. An unreserved ticket is not valid on this train.";
  if (s === "ask") return "A hill or heritage train. Ask at the station about tickets.";
  const h = seen(t);
  return h ? `${h[0] ? `${h[0]} general coaches` : "General coaches"}, by a page about this train (${h[1] || "without a date"}). An unreserved ticket is enough for those; other coaches need a reservation.`
    : "Trains of this kind have general coaches, and an unreserved ticket is enough for those. Not confirmed for this train: ask at the counter. Other coaches need a reservation.";
}
