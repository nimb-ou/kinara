// Trains, beds and times in the plan: the order they give a day, what a ticket message says, and when to be reminded. Plain functions (test/mytrip.test.ts).
import { dayMs, dayNo } from "../core/days";
import { fmtTime, istNow } from "../core/format";
import type { Network, Train } from "../core/network";
import { byNo } from "../trains/renum";
import { DAY, runsOn } from "../trains/plan";
import { after, bedFor, goTo, isoNo, lay, placed, straight, type Day, type Plan, type Ride, type Stop } from "./plan";

export const hm = (ms: number) => fmtTime(istNow(new Date(ms)));
const MIN = 60_000;
export interface Found { t: Train; j: number; k: number; /** day number it leaves its first station */ start: number; dep: number; arr: number }
export type Why = "train" | "stops" | "day";
/** The run of a train that leaves `from` on this day, by the timetable of that day. */
export function runOn(net: Network, no: string, from: string, to: string, iso: string): Found | Why {
  const all = byNo(net, no), D = isoNo(iso); if (!all.length) return "train"; let why: Why = "stops";
  for (const t of all) {
    const codes = [...t.st].map((s) => net.stations[s].code), j = codes.findIndex((c, i) => c === from && t.dep[i] >= 0 && i < codes.length - 1), k = codes.findIndex((c, i) => i > j && c === to && t.arr[i] >= 0); if (j < 0 || k < 0) continue;
    why = "day"; const start = D - Math.floor(t.dep[j] / DAY); if (start < t.since || start > t.until || !runsOn(t, start)) continue;
    return { t, j, k, start, dep: dayMs(start) + t.dep[j] * MIN, arr: dayMs(start) + t.arr[k] * MIN };
  }
  return why;
}
export function rideOf(net: Network, no: string, from: string, to: string, iso: string): Ride | Why {
  const r = runOn(net, no, from, to, iso); if (typeof r === "string") return r;
  const A = net.stations[r.t.st[r.j]], B = net.stations[r.t.st[r.k]], pt = (s: typeof A) => (s.lat === null || s.lon === null ? null : { lat: s.lat, lon: s.lon });
  return { no: r.t.no, name: r.t.name, from, to, fromName: A.name, toName: B.name, dep: r.dep, arr: r.arr, a: pt(A), b: pt(B) };
}
export const isoOf = (ms: number) => new Date(ms + 5.5 * 3_600_000).toISOString().slice(0, 10);
/** The same ride by the timetable the app has now: null when it no longer runs like that. */
export const rideNow = (net: Network, r: Ride): Found | null => { if (r.own) return null; const f = runOn(net, r.no, r.from, r.to, isoOf(r.dep)); return typeof f === "string" ? null : f; };

/** When it begins, ms: a train by its departure, anything else by the time you gave it. Null without a day or a time. */
export const begins = (s: Stop, day: Day): number | null => (s.ride ? s.ride.dep : s.at && day.date ? dayMs(isoNo(day.date)) + mins(s.at) * MIN : null);
export const ends = (s: Stop, day: Day): number | null => (s.ride ? s.ride.arr : begins(s, day));
const mins = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const time = (s: Stop, d: Day) => { const b = begins(s, d); return b === null ? (s.at ? mins(s.at) : null) : (b - dayMs(dayNo(b))) / MIN; };
/** Into a day at its time. A train without anything later goes before the first place that is nearer to where it arrives; the rest goes to the end. */
export function slot(d: Day, s: Stop): Day {
  const rest = d.stops.filter((x) => x.id !== s.id), t = time(s, d); let i = t === null ? -1 : rest.findIndex((x) => (time(x, d) ?? -1) > t);
  if (s.ride?.a && s.ride.b && t !== null) { const { a, b } = s.ride, from = rest.findLastIndex((x) => { const y = time(x, d); return y !== null && y <= t; }) + 1, k = rest.findIndex((x, n) => n >= from && time(x, d) === null && placed(x) && straight(b, x) < straight(a, x)); if (k >= 0 && (i < 0 || k < i)) i = k; }
  return { ...d, stops: i < 0 ? [...rest, s] : [...rest.slice(0, i), s, ...rest.slice(i)] };
}
/** Into the day with this date. Without such a day an empty one gets the date, else a new one is put where it belongs. */
export function put(p: Plan, iso: string, s: Stop, id: string): Plan {
  const days = p.days.map((d) => (d.stops.some((x) => x.id === s.id) ? { ...d, stops: d.stops.filter((x) => x.id !== s.id) } : d));
  if (!days.some((d) => d.date === iso)) { const free = days.findIndex((d) => !d.date && !d.stops.length), day: Day = free < 0 ? { id, stops: [] } : days.splice(free, 1)[0], later = days.findIndex((d) => d.date && d.date > iso); days.splice(later < 0 ? days.length : later, 0, { ...day, date: iso }); }
  return { ...p, days: days.map((d) => (d.date === iso ? slot(d, s) : d)).filter((d, i, l) => l.findIndex((x) => x.id === d.id) === i) };
}
/** A train keeps its date, wherever its day was moved to. The same plan when all is right. */
export function keepDates(p: Plan, id: () => string): Plan {
  for (const d of p.days) for (const s of d.stops) if (s.ride && d.date !== isoOf(s.ride.dep)) p = put(p, isoOf(s.ride.dep), s, id());
  return p;
}
/** What cannot work: a train or an appointment that begins before you can be there. By stop. */
export function clash(p: Plan, way: (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => { mins: number } | null): Record<string, string> {
  const out: Record<string, string> = {}; let end = -Infinity, name = "";
  for (const { stop: s, day, was } of lay(p)) {
    const d = p.days[day], b = begins(s, d), to = goTo(s), other = s.bed && d.date ? bedFor(p, isoNo(d.date)) : null; if (other && other.id !== s.id) out[s.id] = `You also sleep at ${other.name} that night`; if (s.done || b === null) continue;
    const w = was && to ? way(was, to) : null, left = (b - end) / MIN;
    if (left < 0) out[s.id] = `Begins before ${name} is over`; else if (w && left < w.mins) out[s.id] = `Too tight: ${Math.round(left)} min after ${name}, and the way takes ${Math.round(w.mins)}`;
    const e = ends(s, d)!; if (e > end) { end = e; name = s.ride ? `the train to ${s.ride.toName}` : s.name; }
  }
  return out;
}
/** Still aboard when that night begins: no bed is needed. */
export const nightTrain = (d: Day) => d.stops.some((s) => s.ride && isoOf(s.ride.arr) > isoOf(s.ride.dep));

export interface Ticket { no?: string; iso?: string; from?: string; to?: string; pnr?: string; coach?: string; seat?: string }
const MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/** What a booking message says. Only what is clearly there; the rest is asked. */
export function readTicket(text: string, isCode: (c: string) => boolean): Ticket {
  const out: Ticket = {}, x = text.replace(/\s+/g, " ");
  const pnr = /PNR\D{0,8}(\d{3}[- ]?\d{7})\b/i.exec(x); if (pnr) out.pnr = pnr[1].replace(/\D/g, "");
  const no = /\b(?:TRN|TRAIN|TN)\b[^\d]{0,12}(\d{5})\b/i.exec(x) ?? /(?<![\d-])(\d{5})(?=\s*[/(])/.exec(x) ?? /(?<![\d-])(\d{5})(?![\d-])/.exec(x); if (no) out.no = no[1];
  const dates = [...x.matchAll(/(\b(?:DOJ|DT|DATE|JOURNEY|DEPARTURE|START)[^\d]{0,14})?(?<!\d)(\d{1,2})[-/. ](\d{1,2}|[A-Za-z]{3,9})[-/., ]+(\d{4}|\d{2})(?!\d)/gi)].flatMap((m) => { const mon = /^\d/.test(m[3]) ? +m[3] : MON.indexOf(m[3].slice(0, 3).toLowerCase()) + 1, y = +m[4] < 100 ? 2000 + +m[4] : +m[4], d = +m[2]; return mon >= 1 && mon <= 12 && d >= 1 && d <= 31 && y >= 2020 && y < 2100 ? [{ told: !!m[1], iso: `${y}-${String(mon).padStart(2, "0")}-${String(d).padStart(2, "0")}` }] : []; });
  const told = dates.filter((d) => d.told), best = (told.length ? told : dates).map((d) => d.iso).sort().at(-1); if (best) out.iso = best; // the journey is never before the booking
  for (const m of x.matchAll(/\b([A-Z]{2,5})\s*(?:-|–|→|\bto\b)\s*([A-Z]{2,5})\b/gi)) { const [a, b] = [m[1].toUpperCase(), m[2].toUpperCase()]; if (a !== b && isCode(a) && isCode(b)) { out.from = a; out.to = b; break; } }
  const seat = /\b(?!PNR)([A-Z]{1,2}\d{1,2})\s*[ ,/-]\s*(\d{1,3})\b/.exec(x); if (seat) { out.coach = seat[1]; out.seat = seat[2]; }
  return out;
}

export interface Way { mins: number; by: "walk" | "drive"; km: number }
export interface Bell { id: string; at: number; title: string; body: string }
/** Everything the phone should say, in order. `armed`: the ride whose station alarm is already set. */
export function bells(p: Plan, now: number, way: (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => Way | null, armed = "", /** its time may have moved with a new timetable */ unsure: (r: Ride) => boolean = () => false): Bell[] {
  const out: Bell[] = [], rows = lay(p); let came: Stop | null = null;
  for (const { stop: s, day, was } of rows) {
    const d = p.days[day], from = came; came = s; if (s.done || s.remind === false) continue;
    const t = begins(s, d), to = goTo(s), w = was && to ? way(was, to) : null, note = s.note ? ` ${s.note}` : "", walk = w && w.mins >= 2 ? `${Math.round(w.mins)} min ${w.by === "walk" ? "on foot" : "by road"}` : "";
    if (s.ride) {
      const r = s.ride, leave = r.dep - (w ? Math.round(w.mins) + 20 : 60) * MIN, eve = dayMs(dayNo(r.dep) - 1) + 20 * 60 * MIN, seat = [r.coach, r.seat].filter(Boolean).join(" "), old = unsure(r) ? " This is December’s time and may have moved: check on 139." : "";
      if (r.dep - eve > 3 * 60 * MIN) out.push({ id: `${s.id}-eve`, at: eve, title: `${(istNow(new Date(r.dep)) % DAY) < 300 ? "Tonight" : "Tomorrow"} ${hm(r.dep)}: train to ${r.toName}`, body: `${r.no} from ${r.fromName}.${seat ? ` Seat ${seat}.` : ""} ${walk ? `Set off by ${hm(leave)}, ${walk}.` : "Be there 20 minutes before."}${old}${note}` });
      out.push({ id: `${s.id}-go`, at: leave, title: walk ? `Time to set off: ${r.fromName}, ${walk}` : `${hm(r.dep)}: train to ${r.toName}`, body: `${r.no} leaves ${r.fromName} at ${hm(r.dep)}.${seat ? ` Seat ${seat}.` : ""}${old}${note}` });
      if (r.wake !== false && armed !== s.id) out.push({ id: `${s.id}-soon`, at: r.arr - 10 * MIN, title: `${r.toName} at ${hm(r.arr)}`, body: "Get your things together. This goes by the timetable: the train may be late." });
    } else if (t !== null) out.push({ id: `${s.id}-go`, at: t - (w ? Math.round(w.mins) + 10 : 30) * MIN, title: `${s.name} at ${hm(t)}`, body: `${walk ? `It is ${walk}.` : "Soon."}${note}` });
    if (!s.ride && t === null && from?.ride && walk && after(from)) out.push({ id: `${s.id}-way`, at: from.ride.arr + 3 * MIN, title: `Next: ${s.name}`, body: `${walk} from ${from.ride.toName}. Open Safar for the way.${note}` });
  }
  return out.filter((b) => b.at > now + MIN / 2).sort((a, b) => a.at - b.at).slice(0, 40);
}

const OLC = "23456789CFGHJMPQRVWX";
/** A position in what was pasted: a Google Maps link, "9.601, 76.298", or a plus code such as "J8X5+2F" near `at`. */
export function readPlace(text: string, at: { lat: number; lon: number } | null): { lat: number; lon: number } | "short" | null {
  const x = text.trim(), ok = (a: string, b: string) => { const lat = +a, lon = +b; return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat || lon) ? { lat, lon } : null; }, N = "(-?\\d{1,3}\\.\\d{2,})";
  for (const r of [`!3d${N}!4d${N}`, `[?&](?:q|ll|query|destination|daddr)=(?:loc:)?${N}(?:,|%2C)\\+?(?:%20)?${N}`, `@${N},${N}`, `^geo:${N},${N}`, `${N}\\s*°?\\s*N?\\s*[, ]\\s*${N}`]) { const m = new RegExp(r, "i").exec(x); if (m) { const p = ok(m[1], m[2]); if (p) return p; } }
  const c = new RegExp(`(?:^|\\s)([${OLC}]{4}(?:[${OLC}]{4})?)\\+([${OLC}]{2,3})(?=$|[\\s,])`, "i").exec(x);
  if (c) { const head = c[1].toUpperCase(), tail = c[2].toUpperCase();
    const read = (code: string) => { let lat = -90, lon = -180, u = 20; for (let i = 0; i < 10; i += 2) { lat += OLC.indexOf(code[i]) * u; lon += OLC.indexOf(code[i + 1]) * u; if (i < 8) u /= 20; } let h = u, w = u; if (code[10]) { const n = OLC.indexOf(code[10]); h = u / 5; w = u / 4; lat += Math.floor(n / 4) * h; lon += (n % 4) * w; } return { lat: lat + h / 2, lon: lon + w / 2 }; };
    if (head.length === 8) { const p = read(head + tail); return ok(String(p.lat), String(p.lon)); }
    if (!at) return null; const own = (v: number, k: number) => [Math.floor(v / 20), Math.floor(v % 20)].map((n) => OLC[n] ?? "2")[k], p = read(own(at.lat + 90, 0) + own(at.lon + 180, 0) + own(at.lat + 90, 1) + own(at.lon + 180, 1) + head + tail);
    for (const k of ["lat", "lon"] as const) { if (p[k] - at[k] > 0.5) p[k] -= 1; else if (at[k] - p[k] > 0.5) p[k] += 1; } return p; }
  return /maps\.app\.goo\.gl|goo\.gl\/maps/i.test(x) ? "short" : null;
}
