// What the phone does for the trip by itself: the ways between its places, reminders, and the alarm before your station.
import { computed, effect, signal } from "@preact/signals";
import { ask, hear, native } from "../app/native";
import { off } from "../app/offline";
import { rail } from "../app/rail";
import { now } from "../app/state";
import { kept } from "../app/store";
import { findWay } from "../route/ways";
import { mayMove } from "../trains/change";
import { byNo } from "../trains/renum";
import { clearAlarm, ride, riding, ridingTrain, setAlarm, toCome as early } from "../trains/riding";
import { goTo, lay, rough, straight, type Plan, type Stop } from "./plan";
import { plans, putOn, setPlan } from "./plans";
import { bells, isoOf, rideNow, type Bell, type Way } from "./ride";

type Pt = { lat: number; lon: number };
const ways = kept<Record<string, Way>>("trip.ways", {});
const key = (a: Pt, b: Pt) => [a.lat, a.lon, b.lat, b.lon].map((x) => x.toFixed(4)).join();
const FAR = 60, STROLL = 3; // km: beyond it is no way by auto; up to it one walks
/** The way from one place of the trip to the next: worked out on the road map, or null until then. */
export const wayOf = (a: Pt, b: Pt): Way | null => ways.value[key(a, b)] ?? null;
/** With a guess from the straight distance as long as nothing better is known. */
export const wayOrGuess = (a: Pt, b: Pt): (Way & { guess?: boolean }) | null => { const w = wayOf(a, b), km = straight(a, b); if (w || km > FAR) return w; return km * 1.3 <= STROLL ? { km: km * 1.3, mins: km * 1.3 * 12.8, by: "walk", guess: true } : { km: km * 1.3, mins: rough(km).mins, by: "drive", guess: true }; };
const asked = new Set<string>();
async function work(a: Pt, b: Pt) {
  if (!native && !off.peek().map) return; // the road map is large: a web page fetches it only when you ask for a way
  const k = key(a, b), d = straight(a, b); if (ways.peek()[k] || asked.has(k) || d > FAR || d < 0.05) return; asked.add(k);
  for (const by of d < STROLL ? (["walk", "drive"] as const) : (["drive"] as const)) {
    const w = await findWay([a.lat, a.lon], [b.lat, b.lon], by); if (typeof w === "string") { if (w === "missing") asked.delete(k); continue; }
    if (by === "walk" && w.km > STROLL) continue;
    ways.value = Object.fromEntries([...Object.entries(ways.peek()), [k, { km: w.km, mins: w.mins, by }]].slice(-120)); return;
  }
}
/** The legs one has to make oneself, from now on. */
export const legsOf = (p: Plan) => lay(p).flatMap((r) => { const to = goTo(r.stop); return r.was && to && !r.stop.done ? [[r.was, to] as [Pt, Pt]] : []; });

/** The trains of the trip, each by the timetable the app has now. */
const rides = () => plans.value.flatMap((p) => p.days).flatMap((d) => d.stops).filter((s): s is Stop & { ride: NonNullable<Stop["ride"]> } => !!s.ride && !s.done).sort((a, b) => a.ride.dep - b.ride.dep);
/** The stop of the trip whose station alarm is set. */
export const armed = computed(() => { const r = riding.value, t = ridingTrain.value, net = rail.value; if (!r?.alarm || !t || !net?.ready) return ""; return rides().find((s) => { const f = rideNow(net, s.ride); return !!f && f.t.no === r.no && r.start === Math.round(s.ride.dep / 60_000 - f.t.dep[f.j]) * 60_000; })?.id ?? ""; });
const patch = (id: string, f: (s: Stop) => Stop) => { const p = plans.peek().find((x) => x.days.some((d) => d.stops.some((s) => s.id === id))); if (p) setPlan({ ...p, days: p.days.map((d) => (d.stops.some((s) => s.id === id) ? { ...d, stops: d.stops.map((s) => (s.id === id ? f(s) : s)) } : d)) }); };
export const patchStop = patch;

/** Its time is from December's timetable, and a new one holds on its day. */
export const unsure = (r: NonNullable<Stop["ride"]>) => { const net = rail.value, f = net?.ready ? rideNow(net, r) : null; return !!f && mayMove(net!, f.t, f.j, f.start); };
const HOURS = 36;
/** Sets the alarm of the next train of the trip, unless another ride is on. A web page can only do that from a tap. */
export function arm(tap = false) {
  const net = rail.peek(), r = riding.peek(), t = ridingTrain.peek(), at = Date.now(); if (!net?.ready || (!native && !tap)) return;
  if (r && t) { const end = r.start + t.arr[r.to >= 0 ? r.to : t.st.length - 1] * 60_000; if (at < end + 90 * 60_000 && !(r.alarm?.rang && at - r.alarm.rang > 30 * 60_000)) return; }
  const s = rides().find((x) => x.ride.arr > at), f = s && s.ride.wake !== false && s.ride.dep < at + HOURS * 3_600_000 ? rideNow(net, s.ride) : null; if (!s || !f) return;
  ride(byNo(net, f.t.no), f.j, f.k, s.ride.dep - f.t.dep[f.j] * 60_000); void setAlarm(f.k);
}
const drop = (id: string) => { if (armed.peek() === id && early.peek()) { clearAlarm(); riding.value = null; } };
/** Into the trip, or changed there: on its day, with its alarm. From a tap. */
export function take(s: Stop & { ride: NonNullable<Stop["ride"]> }) { drop(s.id); putOn(isoOf(s.ride.dep), s); arm(true); }
export function wake(s: Stop, on: boolean) { if (!on) drop(s.id); patch(s.id, (x) => ({ ...x, ride: { ...x.ride!, wake: on ? undefined : false } })); if (on) arm(true); }
/** What the app says about reminders: null before it was asked. */
export const mayRemind = signal<boolean | null>(null);
const set = kept<Record<string, string>>("trip.bells", {});
const sign = (b: Bell) => `${b.at}|${b.title}|${b.body}`;
async function ring(l: Bell[]) {
  if (!native) return; const had = set.peek(), next: Record<string, string> = {};
  for (const id of Object.keys(had)) if (!l.some((b) => b.id === id)) await ask("remind.clear", { id });
  for (const b of l) { if (had[b.id] === sign(b)) { next[b.id] = had[b.id]; continue; } const r = await ask("remind.set", { id: b.id, title: b.title, body: b.body, at: b.at }); if (r) mayRemind.value = !!r.ok; if (r?.ok) next[b.id] = sign(b); }
  set.value = next;
}
/** The reminders to come, as they are shown on the page too. */
export const toRing = computed(() => plans.value.flatMap((p) => bells(p, now.value, wayOrGuess, armed.value, unsure)).sort((a, b) => a.at - b.at).slice(0, 40));

let timer = 0, busy: Promise<void> = Promise.resolve();
/** Hand the phone what it does not have yet: after a change, and again when a permission may have been given meanwhile. */
export const ringAgain = () => (busy = busy.then(() => ring(toRing.peek())));
export function startTrip() {
  hear("resume", () => void ringAgain());
  // times by the timetable of today's app: an update may have moved a train
  effect(() => { const net = rail.value; if (!net?.ready) return; for (const s of rides()) { const f = rideNow(net, s.ride); if (f && (f.dep !== s.ride.dep || f.arr !== s.ride.arr)) { patch(s.id, (x) => ({ ...x, ride: { ...x.ride!, dep: f.dep, arr: f.arr } })); return; } } });
  effect(() => { const l = plans.value.flatMap(legsOf); void (async () => { for (const [a, b] of l) await work(a, b); })(); });
  effect(() => { void toRing.value; void rail.value; clearTimeout(timer); timer = setTimeout(() => void ringAgain(), 600) as unknown as number; });
  effect(() => { void now.value; void plans.value; void rail.value; void riding.value; if (native) setTimeout(() => arm(), 300); });
  // the alarm of a train of the trip was taken off by hand: it stays off. The train was taken out of the trip: its alarm goes too
  let was = ""; effect(() => { const id = armed.value, had = was; was = id; if (!had || id) return; setTimeout(() => {
    const r = riding.peek(), s = plans.peek().flatMap((p) => p.days).flatMap((d) => d.stops).find((x) => x.id === had); if (armed.peek()) return;
    if (!s) { if (r && early.peek()) { clearAlarm(); riding.value = null; } return; }
    if (s.ride && !s.done && Date.now() < s.ride.arr && (!r || r.no === s.ride.no)) patch(had, (x) => ({ ...x, ride: { ...x.ride!, wake: false } }));
  }, 60); });
}
