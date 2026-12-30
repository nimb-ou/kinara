// Which state a point is in: the rules on drinks end at its border, and the nearest station may be on the other side of it.
import raw from "./states.json";
type P = { lat: number; lon: number };
export type State = "Kerala" | "Karnataka" | "Tamil Nadu" | "Mahe" | "Puducherry";
interface Ring { p: number[]; s: number; w: number; n: number; e: number }
const open = (steps: number[]): Ring => { const p: number[] = []; let a = 0, b = 0, s = 90, w = 180, n = -90, e = -180; for (let i = 0; i < steps.length; i += 2) { a += steps[i]; b += steps[i + 1]; const x = a / 1e4, y = b / 1e4; p.push(x, y); s = Math.min(s, x); n = Math.max(n, x); w = Math.min(w, y); e = Math.max(e, y); } return { p, s, w, n, e }; };
const STATES = (Object.entries(raw) as [State, number[][]][]).map(([name, l]) => ({ name, rings: l.map(open) })); // Mahe and Puducherry first: they lie inside the outlines of the others
const inside = ({ p, s, w, n, e }: Ring, { lat, lon }: P) => {
  if (lat < s || lat > n || lon < w || lon > e) return false; let hit = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i] > lat !== p[j] > lat && lon < ((p[j + 1] - p[i + 1]) * (lat - p[i])) / (p[j] - p[i]) + p[i + 1]) hit = !hit;
  return hit;
};
const at = (p: P) => STATES.find((s) => s.rings.some((r) => inside(r, p)))?.name;
/** The state, or null outside the four whose borders are here. The borders end at the high tide: a beach belongs to the land behind it. */
export function stateOf(p: P): State | null { for (const d of [0, 0.006, -0.006, 0.015, -0.015, 0.03, -0.03]) { const s = at({ lat: p.lat, lon: p.lon + d }); if (s) return s; } return null; }
