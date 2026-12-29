// Asking for a way: the page's side of the worker.
import { signal } from "@preact/signals";
import { sayKm } from "../app/location";
import { urlOf } from "../app/data";
import type { LatLon, Mode, Way, Why } from "./graph";
import type { Answer, Ask } from "./worker";
/** How much of the road map is in memory, 0 to 1. Null before anyone asked. */
export const roadsPart = signal<number | null>(null);
let worker: Worker | null = null, next = 1;
const waiting = new Map<number, (w: Way | Why | "missing") => void>();
const kept = new Map<string, Promise<Way | Why | "missing">>();
function start() {
  const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  w.onmessage = ({ data }: MessageEvent<Answer>) => {
    if ("part" in data) { roadsPart.value = data.part; return; }
    if (data.error) { console.warn(data.error); roadsPart.value = null; }
    waiting.get(data.id)?.(data.way); waiting.delete(data.id);
  };
  w.onerror = (e) => { console.warn("road worker", e.message); w.terminate(); worker = null; roadsPart.value = null; for (const f of waiting.values()) f("missing"); waiting.clear(); };
  return w;
}
/** The way, or why there is none: outside the mapped area, no way for this mode, or the road file is missing. */
export function findWay(from: LatLon, to: LatLon, mode: Mode): Promise<Way | Why | "missing"> {
  const key = `${from.map((x) => x.toFixed(5))}>${to.map((x) => x.toFixed(5))}${mode}`, had = kept.get(key);
  if (had) return had;
  const p = new Promise<Way | Why | "missing">((ok) => {
    const id = next++; waiting.set(id, ok); if (roadsPart.peek() === null) roadsPart.value = 0;
    try { worker ??= start(); worker.postMessage({ id, url: urlOf("roads.bin.gz"), from, to, mode } satisfies Ask); } catch (e) { console.warn(e); waiting.delete(id); roadsPart.value = null; ok("missing"); }
  });
  kept.set(key, p); void p.then((w) => { if (w === "missing") kept.delete(key); });
  if (kept.size > 40) kept.delete(kept.keys().next().value!);
  return p;
}
type At = LatLon | { lat: number; lon: number };
const pair = (a: At): LatLon => (Array.isArray(a) ? a : [a.lat, a.lon]);
/** The way between two points with plain directions, or null when it is outside the area, there is no way, or the road file is missing. */
export async function path(from: At, to: At, mode: Mode): Promise<{ km: number; mins: number; points: LatLon[]; steps: string[] } | null> {
  const w = await findWay(pair(from), pair(to), mode);
  return typeof w === "string" ? null : { km: w.km, mins: w.mins, points: w.points, steps: w.turns.map((t) => (t.kind === "arrive" ? t.text : `${t.text}, ${sayKm(t.m / 1000)}`)) };
}
