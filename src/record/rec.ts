// The recorder. In the iPhone app the phone itself records, also when locked, and this fetches the points; in a browser the
// points come from the page's own GPS. Either way every point is written down at once, so nothing is lost if the page dies.
import { effect, signal } from "@preact/signals";
import { locate } from "../app/location";
import { ask, hear, native } from "../app/native";
import { nearStations } from "../app/rail";
import { here, locState, toast } from "../app/state";
import { big, kept, newId } from "../app/store";
import { townsNear } from "../guide/data";
import { keepAwake } from "./awake";
import { measure, Meter, type Kind, type P } from "./meter";
import { title, type Saved } from "./words";

/** What is being recorded now, for the bar above the tabs. */
export const recording = signal<{ id: string; kind: string; km: number; secs: number; paused: boolean } | null>(null);
/** Goes up whenever the live figures changed. */
export const beat = signal(0);
/** Why it paused by itself, to say on the page. */
export const stoppedAt = signal<number | null>(null);
export const tracks = kept<Saved[]>("tracks", []);
interface Now { id: string; kind: Kind; started: number; pauses: [number, number | null][]; by: "phone" | "page"; seen: number }
const now = kept<Now | null>("rec.now", null), gone = kept<string[]>("tracks.gone", []);
export interface Full { info: Saved; points: P[]; pauses: [number, number | null][] }

const PART = 200, partKey = (id: string, n: number) => `trackpts/${id}/${String(n + shift).padStart(5, "0")}`;
let shift = 0; // set when earlier parts could not be read, so that they are not written over
let points: P[] = [], waiting: P[] | null = now.peek() ? [] : null, warned = false, // waiting: fixes that come in while the earlier points are still being read back
  saving = Promise.resolve<unknown>(undefined);
export let meter = new Meter("walk");
export const paused = () => { const p = now.peek()?.pauses; return !!p?.length && p[p.length - 1][1] === null; };
const show = () => { const n = now.peek(); recording.value = n && { id: n.id, kind: n.kind, km: meter.km, secs: meter.secs, paused: paused() }; beat.value = beat.peek() + 1; };
function keep(from: number) {
  const id = now.peek()?.id; if (!id) return;
  for (let n = Math.floor(from / PART); n * PART < points.length; n++) saving = big.put(partKey(id, n), points.slice(n * PART, (n + 1) * PART)).catch(() => { if (!warned) { warned = true; toast("The phone has no room to save this track. Keep Kinara open until you finish."); } });
}
function take(list: P[]) {
  const n = now.peek(); if (!n) return; if (waiting) { waiting.push(...list); return; } const from = points.length;
  for (const p of list) {
    if (points.length && p[0] <= points[points.length - 1][0]) continue;
    if (n.pauses.some(([a, b]) => p[0] >= a && (b === null || p[0] <= b))) continue;
    points.push(p); meter.add(p);
  }
  if (points.length > from) { keep(from); show(); }
}
// ---- the phone records
let pulling: Promise<void> | null = null, pulled = 0;
const pull = () => (pulling ??= (async () => {
  try {
    for (let i = 0; i < 200; i++) {
      const n = now.peek(); if (!n || n.by !== "phone") return;
      const r = await ask<{ points: P[]; total: number }>("track.points", { id: n.id, from: n.seen });
      if (!r?.points || now.peek()?.id !== n.id) return;
      if (r.total < n.seen) { now.value = { ...now.peek()!, seen: 0 }; continue; } // the phone began a new file: points already here are skipped by their time
      if (!r.points.length) return;
      take(r.points); now.value = { ...now.peek()!, seen: n.seen + r.points.length };
      if (n.seen + r.points.length >= r.total) return;
    }
  } finally { pulling = null; }
})());
hear("loc", () => { if (now.peek()?.by === "phone" && Date.now() - pulled > 1500) { pulled = Date.now(); void pull(); } });
hear("resume", () => void pull());
// ---- the page records
effect(() => { const f = here.value, n = now.peek(); if (f && n?.by === "page" && !paused() && f.t > n.started - 5000) take([[f.t, f.lat, f.lon, f.acc, f.alt, f.speed]]); });
// Location refused before the first point: there is nothing to record, so it ends again and the page says why.
effect(() => { if (locState.value === "denied" && now.value && !waiting && !points.length) void finish(); });
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return; if (now.peek()?.by === "phone") return void pull();
  const last = points[points.length - 1]; if (now.peek() && !paused() && last && Date.now() - last[0] > 45_000) toast(`Nothing was recorded for ${Math.round((Date.now() - last[0]) / 60e3) || 1} min, while the screen was off.`);
});

export async function start(kind: Kind) {
  await restored;
  if (now.peek()) return;
  points = []; meter = new Meter(kind); warned = false; shift = 0; stoppedAt.value = null;
  const n: Now = { id: newId(), kind, started: Date.now(), pauses: [], by: native ? "phone" : "page", seen: 0 };
  now.value = n; show(); void locate(true);
  if (native) { const r = await ask("track.start", { id: n.id, kind }); if (!r?.ok && now.peek()?.id === n.id) { now.value = { ...now.peek()!, by: "page" }; toast("The phone could not record by itself, so keep Kinara open and the screen on."); } }
  if (now.peek()?.by === "page") { keepAwake("rec", true); const f = here.peek(); if (f && Date.now() - f.t < 5000) take([[f.t, f.lat, f.lon, f.acc, f.alt, f.speed]]); }
}
export async function pause() {
  await restored;
  const n = now.peek(); if (!n || paused()) return;
  now.value = { ...n, pauses: [...n.pauses, [Date.now(), null]] }; meter.cut(); show(); keepAwake("rec", false);
  if (n.by === "phone") { await ask("track.pause", { id: n.id }); await pull(); }
}
export async function resume() {
  await restored;
  const n = now.peek(); if (!n || !paused()) return;
  const [from] = n.pauses[n.pauses.length - 1]; stoppedAt.value = null;
  now.value = { ...n, pauses: [...n.pauses.slice(0, -1), [from, Date.now()]] }; meter.cut(); show(); void locate(true);
  if (n.by === "phone") {
    const a = await ask<{ id: string }>("track.active"), r = a?.id === n.id ? await ask("track.resume", { id: n.id }) : await ask("track.start", { id: n.id, kind: n.kind });
    if (!r?.ok && now.peek()?.id === n.id) { now.value = { ...now.peek()!, by: "page" }; toast("The phone could not go on by itself, so keep Kinara open and the screen on."); }
  }
  if (now.peek()?.by === "page") keepAwake("rec", true);
}
/** Nearest guide town or station, to name an end of a track. */
export function placeAt(at: { lat: number; lon: number }): string | null {
  const s = nearStations(at, 1, 1, 5)[0], t = townsNear(at, 8)[0];
  return s && (!t || s.km <= t.km) ? s.station.name : (t?.t.name ?? null);
}
/** Ends the recording. The id of the saved track, or null when there was nothing to save. */
export async function finish(): Promise<string | null> {
  await restored;
  const n = now.peek(); if (!n) return null;
  if (n.by === "phone") { await pull(); await ask("track.stop", { id: n.id }); await pull(); }
  keepAwake("rec", false);
  const cur = now.peek() ?? n, last = cur.pauses[cur.pauses.length - 1], ended = last && last[1] === null ? last[0] : Date.now(), list = points, m = meter;
  const drop = async () => { for (const k of await big.keys(`trackpts/${n.id}/`)) await big.del(k); };
  if (list.length < 2 || !m.line.length) { now.value = null; points = []; show(); void drop().catch(() => {}); return null; }
  const a = m.line[0], b = m.line[m.line.length - 1];
  const info: Saved = { id: n.id, kind: n.kind, name: title(n.kind, n.started, placeAt(a), placeAt(b)), started: n.started, ended, km: m.km, secs: m.secs, climb: m.hasAlt ? Math.round(m.climb) : null };
  tracks.value = [info, ...tracks.peek().filter((t) => t.id !== n.id)];
  const full: Full = { info, points: list, pauses: cur.pauses.map(([x, y]) => [x, y ?? ended]) };
  now.value = null; points = []; show(); await saving;
  try { await big.put(`track/${n.id}`, shift ? { ...full, points: await parts(n.id) } : full); await drop(); }
  catch (e) { // no room: the whole track stays here as long as the app is open, and what was written on the way stays in its parts
    console.warn("track not saved", e);
    if (!shift) unsaved.set(n.id, full);
    toast(n.by === "phone" ? "The phone is full. The track is only in the phone's own file for now. Free some space." : "The phone is full, so the end of this track is not saved. Free some space, or share the track now, before you close Kinara.");
  }
  return n.id;
}
/** Finished tracks the phone had no room for. */
const unsaved = new Map<string, Full>();
async function parts(id: string): Promise<P[]> { const out: P[] = []; for (const k of (await big.keys(`trackpts/${id}/`)).sort()) out.push(...((await big.get<P[]>(k)) ?? [])); return out; }
/** A finished track with its points: from the page's store, else from pieces left by a crash, else from the phone's own file. */
export async function open(id: string): Promise<Full | null> {
  const wait = unsaved.get(id); if (wait) await big.put(`track/${id}`, wait).then(() => unsaved.delete(id), () => {}); // there may be room now
  const full = wait ?? await big.get<Full>(`track/${id}`).catch(() => undefined), info = tracks.peek().find((t) => t.id === id) ?? full?.info;
  if (!info) return null;
  if (full) return { ...full, info };
  let list = await parts(id).catch(() => [] as P[]);
  if (!list.length && native) for (;;) { const r = await ask<{ points: P[]; total: number }>("track.points", { id, from: list.length }); if (!r?.points?.length) break; list = [...list, ...r.points]; if (list.length >= r.total) break; }
  return { info, points: list, pauses: [] };
}
export function rename(id: string, name: string) { tracks.value = tracks.peek().map((t) => (t.id === id ? { ...t, name } : t)); }
export function remove(id: string) {
  const list = tracks.peek(), i = list.findIndex((t) => t.id === id); if (i < 0) return; const it = list[i];
  tracks.value = list.filter((t) => t.id !== id); gone.value = [...gone.peek(), id]; // the points go at the next start, so undo is only a mark
  toast(`${it.name} deleted`, "Undo", () => { gone.value = gone.peek().filter((x) => x !== id); const l = tracks.peek().filter((t) => t.id !== id); tracks.value = [...l, it].sort((a, b) => b.started - a.started); });
}
export const kindNow = () => now.peek()?.kind ?? "walk";
export const byPage = () => now.peek()?.by === "page";

/** After a restart: go on with what was being recorded. */
async function restore() {
  let n = now.peek();
  if (native) {
    const a = await ask<{ id: string; kind: Kind; started: number; paused: boolean }>("track.active");
    if (a?.id && a.id !== n?.id) { n = { id: a.id, kind: a.kind, started: a.started, pauses: a.paused ? [[Date.now(), null]] : [], by: "phone", seen: 0 }; now.value = n; }
    else if (!a?.id && n?.by === "phone") stoppedAt.value = -1;
  }
  if (n) {
    recording.value = { id: n.id, kind: n.kind, km: 0, secs: 0, paused: paused() }; // the bar shows at once
    const had = await parts(n.id).catch(() => { shift = 50_000; return [] as P[]; }), late = waiting ?? []; waiting = null; points = had; meter = measure(n.kind, had, n.pauses); take(late);
    if (n.by === "phone") await pull();
    const last = points[points.length - 1]?.[0] ?? n.started;
    if (!paused() && (stoppedAt.peek() === -1 || (n.by === "page" && Date.now() - last > 15 * 60e3))) { now.value = { ...now.peek()!, pauses: [...n.pauses, [last + 1, null]] }; meter.cut(); stoppedAt.value = last; }
    else { stoppedAt.value = null; if (!paused()) { void locate(true); if (n.by === "page") keepAwake("rec", true); } }
    show();
  }
  if (gone.peek().length) { for (const id of gone.peek()) { await big.del(`track/${id}`); for (const k of await big.keys(`trackpts/${id}/`)) await big.del(k); } gone.value = []; }
  if (!tracks.peek().length) { const back: Saved[] = []; for (const k of await big.keys("track/")) { const f = await big.get<Full>(k); if (f?.info) back.push(f.info); } if (back.length && !tracks.peek().length) tracks.value = back.sort((a, b) => b.started - a.started); }
}
const restored = restore().catch((e) => { waiting = null; console.warn("recorder", e); });
