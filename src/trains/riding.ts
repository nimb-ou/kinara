// The train you are on: kept through a restart, followed by GPS on any page, with an alarm before a chosen stop.
// The numbers come from onboard.ts; the iPhone app rings by itself (docs/native.md), a web page can only ring while it is open.
import { computed, effect, signal } from "@preact/signals";
import { dayNo } from "../core/days";
import type { Train } from "../core/network";
import { km, locate } from "../app/location";
import { ask, hear, native } from "../app/native";
import { rail } from "../app/rail";
import { sheet } from "../app/sheet";
import { go, here, now, toast, type Fix } from "../app/state";
import { kept } from "../app/store";
import { keepAwake } from "../record/awake";
import { onLocked, rideOf } from "./live";
import { gotOffAt, lineOf, nowOn, onLine, runOf, stillAt, track, underWay, type Line, type Now, type Still, type Track } from "./onboard";

export interface Alarm { j: number; name: string; lat: number; lon: number; meters: number; /** set before the train left, close to the stop: it waits until you have been away from there */ inside?: boolean; /** when it rang, ms */ rang?: number; /** what the iPhone app said it can do */ sound?: "alarm" | "notification" | "none" }
export interface Riding { no: string; /** 00:00 of the day it left its first station, ms */ start: number; /** halts you got on and mean to get off at, -1 = not said */ from: number; to: number; /** the same two by station code, to find them again after an update */ at?: [string, string]; since: number; alarm: Alarm | null; last: Track | null; still?: Still; /** seen moving off before its time */ gone?: boolean; /** "No, still aboard": not asked again before, ms */ hush?: number }
export const riding = kept<Riding | null>("riding", null);
/** The newest place on the line; saved into `riding` only now and then. */
const live = signal<Track | null>(null);
/** Kilometres from the line when the last good fix was too far away to be this train. */
export const away = signal<number | null>(null);
export const ringing = signal(false);
const ALARM = "station";
export const METERS = [3000, 6000, 10000, 15000];

const lines = new WeakMap<Train["geom"], Line>();
export const lineFor = (t: Train) => { const net = rail.value!; let l = lines.get(t.geom); if (!l) lines.set(t.geom, (l = lineOf(net, t))); return l; };
export const ridingTrain = computed<Train | null>(() => { const r = riding.value, net = rail.value; return r && net?.ready ? trainThen(net.trains.filter((t) => t.no === r.no), r.start) : null; });
/** The timetable of the day it left its first station. */
const trainThen = (all: Train[], start: number) => all.find((t) => dayNo(start) >= t.since && dayNo(start) <= t.until) ?? all[0] ?? null;
/** What to show now; null when you are on no train or the timetable is still loading. */
export const status = computed<Now | null>(() => {
  const r = riding.value, t = ridingTrain.value;
  if (!r || !t) return null;
  // before it leaves, it stands at your stop, wherever you are
  if (toCome.value) { const j = boards(r, t); return nowOn(t, r.start, { km: t.km[j], t: now.value, late: 0, speed: null, trail: [] }, now.value, j); }
  return nowOn(t, r.start, live.value ?? r.last, Math.max(now.value, live.value?.t ?? 0), r.from);
});
/** The halt where you get on; the first one when that was not said. */
const boards = (r: Riding, t: Train) => Math.min(Math.max(0, r.from), t.st.length - 2);
/** When it leaves there by its timetable, ms. */
export const leavesAt = (r: Riding, t: Train) => r.start + t.dep[boards(r, t)] * 60_000;
/** It has not left yet, perhaps not before tomorrow: until then GPS says where you wait, not where the train is. */
export const toCome = computed(() => { const r = riding.value, t = ridingTrain.value; return !!r && !!t && !r.gone && now.value < leavesAt(r, t); });
/** Another run of the same train that you could be on already: today's, when the ride is for tomorrow. */
export const otherRun = computed<number | null>(() => {
  const r = riding.value, t = ridingTrain.value, net = rail.value;
  if (!r || !t || !net || !toCome.value) return null;
  const s = underWay(net.trains.filter((x) => x.no === r.no), lineFor(t), now.value, fresh(here.value), boards(r, t));
  return s === r.start ? null : s;
});

/** "I'm on this train." The halt you are standing at is where you got on, when none was chosen. `start`: the run that was meant, else the likeliest now. */
export function ride(all: Train[], from = -1, to = -1, start?: number) {
  const t = all[0], f = fresh(here.peek()); start ??= runOf(all, lineFor(t), Date.now(), f, Math.max(0, from));
  if (from < 0 && f) { let d = 2; t.st.forEach((s, j) => { const x = rail.value!.stations[s]; if (x.lat === null) return; const k = km(f, x as { lat: number; lon: number }); if (k < d) { d = k; from = j; } }); }
  clearAlarm();
  live.value = null; away.value = null; stood = false;
  riding.value = { no: t.no, start, from, to, at: codes(t, from, to), since: Date.now(), alarm: null, last: null };
  void locate();
  if (f) take(f);
}
export function leave() {
  const was = riding.value, k = live.value;
  clearAlarm(); live.value = null; away.value = null; riding.value = null;
  if (was) toast("You left the train.", "Undo", () => { riding.value = { ...was, alarm: null, last: k ?? was.last }; if (was.alarm && !was.alarm.rang) void setAlarm(was.alarm.j, was.alarm.meters); });
}
const codes = (t: Train, from: number, to: number): [string, string] => [from, to].map((j) => (j < 0 ? "" : rail.peek()!.stations[t.st[j]].code)) as [string, string];
/** An update can bring a train other stops. Get on, get off and the alarm are then looked up again: by station, the alarm by its place. */
export function settle(r: Riding, t: Train, stations: { code: string; lat: number | null; lon: number | null }[]): Riding {
  const st = [...t.st].map((s) => stations[s]), find = (c: string | undefined, j: number) => (c === undefined ? j : c && st[j]?.code !== c ? st.findIndex((x) => x.code === c) : j);
  let { from, to, alarm } = r;
  from = find(r.at?.[0], from); to = find(r.at?.[1], to);
  if (alarm && (st[alarm.j]?.lat !== alarm.lat || st[alarm.j]?.lon !== alarm.lon)) {
    let d = Infinity, j = -1; st.forEach((x, i) => { if (x.lat === null) return; const k = km(alarm!, x as { lat: number; lon: number }); if (k < d) { d = k; j = i; } });
    if (!r.at) from = -1; // saved before codes were kept: only the alarm's place is certain
    alarm = { ...alarm, j }; to = j;
  }
  return from === r.from && to === r.to && alarm === r.alarm ? r : { ...r, from, to, alarm };
}
effect(() => { const r = riding.value, t = ridingTrain.value; if (!r || !t) return; const s = settle(r, t, rail.peek()!.stations); if (s !== r) riding.value = s; });
// the train on the locked screen; while the timetable loads it stays as it is
effect(() => { const r = riding.value, t = ridingTrain.value; if (!r) onLocked(null); else if (t) onLocked(rideOf(rail.peek()!, t, r)); });
const fresh = (f: Fix | null) => (f && Date.now() - f.t < 180_000 ? f : null);

let stood = false; // you were seen at the stop where you get on
/** Off before its time: you were at your stop, and now you move along its line. A new timetable can do that. */
function leftEarly(r: Riding, t: Train, f: Fix) {
  const j = boards(r, t), s = rail.peek()!.stations[t.st[j]];
  if (leavesAt(r, t) - f.t > 90 * 60_000 || f.acc > 200 || s.lat === null) return false;
  if (km(f, s as { lat: number; lon: number }) < 1) stood = true;
  const k = stood ? track(t, lineFor(t), r.start, null, f, r.from) : null;
  return !!k && k.km - t.km[j] > 3 && (k.speed ?? 0) > 20;
}
function take(f: Fix) {
  let r = riding.peek(); const t = ridingTrain.peek();
  if (!r || !t || f.acc > 3000) return;
  if (!r.gone && f.t < leavesAt(r, t)) { if (!leftEarly(r, t, f)) return; r = { ...r, gone: true }; riding.value = r; }
  const l = lineFor(t), had = live.peek() ?? r.last, k = track(t, l, r.start, had, f, r.from);
  if (!k) { away.value = onLine(l, f, null)?.off ?? null; return; }
  away.value = null;
  if (k === had) return;
  live.value = k;
  const still = stillAt(r.still, k);
  if (still !== r.still || !r.last || k.t - r.last.t > 30_000) riding.value = { ...r, still, last: { ...k, trail: k.trail.slice(-3) } };
}
/** You seem to have got off: at this station, or (null) far from the line. It only asks, for the alarm hangs on the ride. */
export const offAt = computed<{ name: string | null } | null>(() => {
  const r = riding.value, t = ridingTrain.value, s = status.value;
  if (!r || !t || !s || toCome.value || now.value < (r.hush ?? 0)) return null;
  if (away.value !== null) return { name: null };
  const j = gotOffAt(t, s, r, now.value);
  return j < 0 ? null : { name: rail.value!.stations[t.st[j]].name };
});
export const stillOn = () => { const r = riding.peek(); if (r) riding.value = { ...r, still: undefined, hush: Date.now() + 15 * 60_000 }; };
effect(() => { const f = here.value; if (f && riding.value && ridingTrain.value) take(f); });
// long over: a train you forgot to leave does not follow you for days
effect(() => { const r = riding.value, t = ridingTrain.value; if (r && t && now.value > r.start + (t.arr[t.st.length - 1] + 14 * 60) * 60_000 && now.value - r.since > 14 * 3_600_000) { clearAlarm(); live.value = null; riding.value = null; } });

// ---------------------------------------------------------------- the alarm
/** Straight distance from you to the alarm's stop, km. */
export const alarmKm = computed(() => { const a = riding.value?.alarm, f = here.value; return a && f && now.value - f.t < 180_000 ? km(f, a) : null; });

/** Set it, from a tap (a browser only allows sound that a tap has started). */
export async function setAlarm(j: number, meters = 6000): Promise<void> {
  const r = riding.value, t = ridingTrain.value, net = rail.value;
  if (!r || !t || !net) return;
  const s = net.stations[t.st[j]];
  if (s.lat === null || s.lon === null) return toast("The place of this station is not known, so an alarm cannot be set for it.");
  const at = { lat: s.lat, lon: s.lon }, f = fresh(here.peek()), later = toCome.value, on = net.stations[t.st[boards(r, t)]];
  // how far you ride: from here, or from where you get on when the train has not left yet
  const base = later ? (on.lat === null ? null : (on as { lat: number; lon: number })) : f, d = base ? km(base, at) * 1000 : Infinity;
  if (!later && d < 1500) return toast(`You are at ${s.name} already.`);
  // closer than the chosen distance: ring halfway instead of at once
  const m = d <= meters ? Math.round((d / 2) / 500) * 500 || 500 : meters;
  if (m !== meters) toast(`${s.name} is only ${Math.round(d / 1000)} km ${later ? `from ${on.name}` : "away"}. It will ring ${m / 1000} km before.`);
  const alarm: Alarm = { j, name: s.name, ...at, meters: m, ...(later && f && km(f, at) * 1000 <= m + 1000 ? { inside: true } : {}) };
  riding.value = { ...r, to: j, at: codes(t, r.from, j), alarm };
  void locate();
  if (!native) { arm(); return; }
  const eta = etaOf(j), was = await ask("alarm.set", { id: ALARM, ...at, meters: m, title: `${s.name} is next`, body: `About ${m / 1000} km to go. Get your things together.`, ...(eta ? { eta } : {}), ...(later ? { starts: leavesAt(r, t) } : {}) });
  const cur = riding.value;
  if (cur?.alarm?.j !== j || cur.alarm.meters !== m) return;
  riding.value = { ...cur, alarm: { ...cur.alarm, sound: was?.ok ? was.sound : "none" } };
}
export function clearAlarm() {
  stopRinging();
  if (riding.peek()?.alarm) { if (native) void ask("alarm.clear", { id: ALARM }); riding.value = { ...riding.peek()!, alarm: null }; }
}
/** Expected arrival at halt `j`, ms. */
function etaOf(j: number) { const r = riding.peek(), a = status.peek()?.ahead.find((x) => x.j === j); return r && a ? Math.round(r.start + a.eta * 60_000) : null; }

function ring() {
  const r = riding.peek();
  if (!r?.alarm || r.alarm.rang) return;
  riding.value = { ...r, alarm: { ...r.alarm, rang: Date.now() } };
  if (native) ringing.value = true; else startRinging(); // the app makes the sound; the page shows the big Stop
  go("riding"); sheet.to("half");
}
hear("alarm", (p) => { if (p?.id === ALARM) ring(); });
// a web page checks for itself, on each fix and every few seconds
effect(() => {
  const a = riding.value?.alarm, f = here.value, s = status.value; void now.value;
  if (native || !a || a.rang) return;
  const later = toCome.value;
  if (f && f.acc < 2500 && now.value - f.t < 180_000) {
    const d = km(f, a) * 1000;
    // the evening before, near the stop you will travel to: only once you have been away from it
    if (later && a.inside) { if (d > a.meters + 1000) riding.value = { ...riding.peek()!, alarm: { ...a, inside: undefined } }; return; }
    if (d <= a.meters || (!later && s && s.from === "gps" && s.next > a.j)) ring();
    return;
  }
  if (later) return;
  // no GPS: go by the time it should be there, with some minutes in hand
  const eta = etaOf(a.j);
  if (s && ((eta !== null && eta - Date.now() < 10 * 60_000) || s.next > a.j)) ring();
});

/** False after a restart, until a tap: a browser starts no sound by itself. */
export const soundReady = signal(false);
let sound: AudioContext | null = null, beeps = 0;
// a web page can only ring while the screen is on; for tomorrow's train that starts a quarter of an hour before it leaves
effect(() => { const r = riding.value, t = ridingTrain.value, a = r?.alarm; keepAwake("alarm", !native && !!r && !!t && !!a && !a.rang && (!toCome.value || leavesAt(r, t) - now.value < 15 * 60_000)); });
/** Make sound possible and keep the screen on. Must be called from a tap. */
export function arm() {
  try {
    const session = (navigator as { audioSession?: { type: string } }).audioSession; if (session) session.type = "playback"; // sounds with the silent switch on
    sound ??= new AudioContext(); void sound.resume().then(() => (soundReady.value = sound?.state === "running"));
  } catch { /* no sound here; it still shows and vibrates */ }
}
function beep() {
  navigator.vibrate?.([500, 150, 500]);
  if (!sound) return;
  void sound.resume();
  for (const [at, hz] of [[0, 880], [0.22, 1175], [0.44, 880], [0.66, 1175]]) {
    const o = sound.createOscillator(), g = sound.createGain(), t0 = sound.currentTime + at;
    o.type = "square"; o.frequency.value = hz; g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.5, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
    o.connect(g).connect(sound.destination); o.start(t0); o.stop(t0 + 0.21);
  }
}
function startRinging() { ringing.value = true; beep(); clearInterval(beeps); beeps = window.setInterval(beep, 1300); }
export function stopRinging() { ringing.value = false; clearInterval(beeps); navigator.vibrate?.(0); }
/** One round of the alarm, to hear how loud it is. */
export function trySound() { arm(); beep(); }
