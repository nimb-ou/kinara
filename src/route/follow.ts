// Where you are on the line, how far to the next turn, and whether you have left it. Plain functions, tested.
import type { LatLon, Way } from "./graph";
const RAD = Math.PI / 180, DEG = 111195;
export interface Track { points: LatLon[]; cum: number[]; total: number; /** metres along the line where each direction starts */ at: number[] }
export function track(w: Way): Track {
  const cum = [0]; for (let i = 1; i < w.points.length; i++) { const [a, b] = [w.points[i - 1], w.points[i]]; cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], (b[1] - a[1]) * Math.cos(a[0] * RAD)) * DEG); }
  return { points: w.points, cum, total: cum[cum.length - 1], at: w.turns.map((t) => cum[t.i]) };
}
/** Nearest point on the line. Prefers staying near `from` metres along, so a line that comes back on itself does not confuse it. */
export function onLine(t: Track, lat: number, lon: number, from: number | null) {
  const k = Math.cos(lat * RAD); let best = Infinity, off = Infinity, along = 0;
  for (let i = 1; i < t.points.length; i++) {
    const [a, b] = [t.points[i - 1], t.points[i]], ay = (a[0] - lat) * DEG, ax = (a[1] - lon) * DEG * k, dy = (b[0] - a[0]) * DEG, dx = (b[1] - a[1]) * DEG * k, L2 = dx * dx + dy * dy;
    const f = L2 ? Math.max(0, Math.min(1, -(ay * dy + ax * dx) / L2)) : 0, d = Math.hypot(ay + f * dy, ax + f * dx), s = t.cum[i - 1] + f * (t.cum[i] - t.cum[i - 1]);
    const jump = from === null ? 0 : Math.max(0, Math.abs(s - from) - 80), score = d + Math.min(60, jump * 0.05);
    if (score < best) { best = score; off = d; along = s; }
  }
  return { off, along };
}
export interface Progress { along: number; off: number; /** the direction coming next */ next: number; toNext: number; left: number; secsLeft: number }
export function progress(w: Way, t: Track, lat: number, lon: number, from: number | null): Progress {
  const { off, along } = onLine(t, lat, lon, from);
  let next = t.at.length - 1; for (let i = 1; i < t.at.length; i++) if (t.at[i] > along + 4) { next = i; break; }
  let secsLeft = 0;
  for (let i = next; i < w.turns.length; i++) secsLeft += w.turns[i].secs;
  const cur = w.turns[next - 1], len = t.at[next] - t.at[next - 1], toNext = Math.max(0, t.at[next] - along);
  if (cur && len > 0) secsLeft += cur.secs * Math.min(1, toNext / len);
  const gap = w.gapEnd > 15 ? w.gapEnd : 0;
  return { along, off, next, toNext, left: Math.max(0, t.total - along) + gap, secsLeft: secsLeft + (gap * 3.6) / 4.7 };
}
/** Off the line for real, not a bad fix: farther than the doubt in the position, several times running. */
export const isOff = (off: number, acc: number, mode: "walk" | "cycle" | "drive") => acc < 80 && off > Math.max(mode === "walk" ? 30 : 45, acc * 1.4);
