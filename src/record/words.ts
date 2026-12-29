// How tracks are said: durations, pace, days in India, totals.
import type { Kind } from "./meter";
export interface Saved { id: string; kind: Kind; name: string; started: number; ended: number; km: number; secs: number; climb: number | null }
export const KINDS: Record<Kind, { t: string; ing: string; icon: string; pace: boolean }> = {
  walk: { t: "Walk", ing: "Walking", icon: "person-simple-walk", pace: true }, run: { t: "Run", ing: "Running", icon: "person-simple-run", pace: true }, ride: { t: "Ride", ing: "Riding", icon: "bicycle", pace: false },
  paddle: { t: "Paddle", ing: "Paddling", icon: "boat", pace: false }, travel: { t: "Travel", ing: "Travelling", icon: "train", pace: false },
};
const two = (n: number) => String(n).padStart(2, "0");
/** 754 -> "12:34", 3849 -> "1:04:09" */
export const dur = (secs: number) => { const s = Math.max(0, Math.round(secs)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`; };
/** Metres a second as minutes for a kilometre, "" when too slow to mean anything. */
export const pace = (v: number) => (v < 0.28 ? "" : dur(1000 / v));
export const rate = (kind: Kind, v: number) => (KINDS[kind].pace ? { v: pace(v) || "–", u: "min a km" } : { v: v > 0 ? (v * 3.6).toFixed(v * 3.6 < 10 ? 1 : 0) : "–", u: "km/h" });
export const dist = (km: number) => (km < 100 ? km.toFixed(2) : km.toFixed(1));
const IST = 5.5 * 3600e3, DAY = 864e5;
const D = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", year: "numeric" });
export const day = (ms: number) => { const p = Object.fromEntries(D.formatToParts(ms).map((x) => [x.type, x.value])); return `${p.weekday} ${p.day} ${p.month} ${p.year}`; };
const T = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export const clock = (ms: number) => T.format(ms);
/** Monday 00:00 in India of the week that holds `t`. */
export const weekStart = (t: number) => { const d = Math.floor((t + IST) / DAY); return (d - ((d + 3) % 7)) * DAY - IST; };
export function totals(list: Saved[], now: number) {
  const from = weekStart(now);
  return (Object.keys(KINDS) as Kind[]).map((kind) => { const all = list.filter((t) => t.kind === kind), week = all.filter((t) => t.started >= from), sum = (a: Saved[]) => ({ km: a.reduce((s, t) => s + t.km, 0), secs: a.reduce((s, t) => s + t.secs, 0), n: a.length }); return { kind, week: sum(week), all: sum(all) }; }).filter((x) => x.all.n);
}
export function title(kind: Kind, started: number, from: string | null, to: string | null) {
  const k = KINDS[kind].t;
  if (from && to && from !== to) return kind === "travel" ? `${from} to ${to}` : `${k}, ${from} to ${to}`;
  if (from ?? to) return `${k} in ${from ?? to}`;
  const h = Number(clock(started).slice(0, 2));
  return `${h < 4 ? "Night" : h < 11 ? "Morning" : h < 16 ? "Midday" : h < 20 ? "Evening" : "Night"} ${k.toLowerCase()}`;
}
