// Being guided along a way. Lives outside the page, so looking at a place or a train does not end it.
import { effect, signal } from "@preact/signals";
import { compass, km, locate } from "../app/location";
import { tick } from "../app/native";
import { sheet } from "../app/sheet";
import { heading, here, toast, type Fix } from "../app/state";
import { follow, map } from "../map/map";
import { keepAwake } from "../record/awake";
import { isOff, progress, track, type Progress, type Track } from "./follow";
import type { Mode, Way } from "./graph";
import { findWay } from "./ways";
export interface Nav { key: string; name: string; lat: number; lon: number; mode: Mode; way: Way; t: Track; p: Progress; /** finding: left the line, working out a new one · lost: none found from here */ phase: "go" | "finding" | "lost" | "arrived" }
export const nav = signal<Nav | null>(null);
let offs = 0, offSince = 0, triedAt = 0, warned = -1;
export function startNav(to: { key: string; name: string; lat: number; lon: number }, mode: Mode, way: Way) {
  const f = here.peek(); if (!f) return;
  const t = track(way); offs = 0; warned = -1;
  nav.value = { ...to, mode, way, t, p: progress(way, t, f.lat, f.lon, 0), phase: "go" };
  void locate(true); void compass(); keepAwake("nav", true); sheet.to("peek");
  map.fly(f.lat, f.lon, mode === "drive" ? 16 : 17);
  setTimeout(() => { if (nav.peek()) follow.value = heading.peek() === null && mode !== "drive" ? "follow" : "turn"; }, 680);
}
export function endNav() { nav.value = null; keepAwake("nav", false); if (follow.peek() === "turn") follow.value = "follow"; }

async function again(f: Fix) {
  const n = nav.peek(); if (!n) return;
  triedAt = f.t; nav.value = { ...n, phase: "finding" };
  const w = await findWay([f.lat, f.lon], [n.lat, n.lon], n.mode), cur = nav.peek();
  if (!cur || cur.key !== n.key || cur.mode !== n.mode) return;
  if (typeof w === "string") { nav.value = { ...cur, phase: "lost" }; return; }
  const t = track(w), at = here.peek() ?? f; offs = 0; warned = -1;
  nav.value = { ...cur, way: w, t, p: progress(w, t, at.lat, at.lon, null), phase: "go" };
  toast("You left the line, so this is a new way.");
}
effect(() => {
  const f = here.value, n = nav.peek();
  if (!f || !n || n.phase === "arrived" || n.phase === "finding") return;
  const p = progress(n.way, n.t, f.lat, f.lon, n.p.along), straight = km(f, n) * 1000;
  if (straight < Math.max(n.mode === "drive" ? 30 : 18, Math.min(f.acc, 35)) || (n.way.gapEnd <= 40 && p.left - n.way.gapEnd < 12 && p.off < 25 && f.acc < 60)) {
    nav.value = { ...n, p, phase: "arrived" }; tick("success"); keepAwake("nav", false); sheet.open("peek"); return;
  }
  // past the end of the mapped path, on the last bit to the place: that is not being lost
  const ending = n.t.total - p.along < 5 && straight < n.way.gapEnd + 60;
  if (!ending && isOff(p.off, f.acc, n.mode)) { if (!offs++) offSince = f.t; } else offs = 0;
  if (offs >= 3 && f.t - offSince >= 5000 && f.t - triedAt > 8000) { void again(f); return; }
  if (p.toNext < (n.mode === "drive" ? 120 : 30) && warned !== p.next) { warned = p.next; tick("warning"); }
  nav.value = { ...n, p, phase: n.phase === "lost" && !offs ? "go" : n.phase };
});
