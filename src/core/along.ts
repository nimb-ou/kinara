// A line to follow (a railway, a road, the shore) and what lies along it, in order.
export interface P { lat: number; lon: number }
export interface Beside { /** kilometres from the start, along the line */ at: number; /** kilometres off the line */ off: number; /** on which hand when you go this way: -1 left, 1 right; 0: on the line, or behind its start or past its end */ side: -1 | 0 | 1; /** behind the start or past the end */ out?: true }
const KM = 111.2, D = Math.PI / 180;
/** A line with everything within `reach` kilometres of it found quickly. */
export class Way {
  readonly cum: number[] = [0]; readonly len: number;
  private size: number; private cells = new Map<string, number[]>();
  constructor(readonly pts: P[], readonly reach: number) {
    for (let i = 1; i < pts.length; i++) this.cum.push(this.cum[i - 1] + gap(pts[i - 1], pts[i]));
    this.len = this.cum[this.cum.length - 1] ?? 0; this.size = reach * 1.3;
    for (let i = 0; i + 1 < pts.length; i++) {
      const n = Math.max(1, Math.ceil((this.cum[i + 1] - this.cum[i]) / (reach / 2)));
      for (let k = 0; k <= n; k++) { const [a, b] = this.cell(mix(pts[i], pts[i + 1], k / n)); for (let x = a - 1; x <= a + 1; x++) for (let y = b - 1; y <= b + 1; y++) { const c = this.cells.get(`${x},${y}`); if (!c) this.cells.set(`${x},${y}`, [i]); else if (c[c.length - 1] !== i) c.push(i); } }
    }
  }
  private cell(p: P): [number, number] { return [Math.floor((p.lat * KM) / this.size), Math.floor((p.lon * KM * Math.cos(12 * D)) / this.size)]; }
  /** Where a place lies along the line; null when it is further off than `reach`. */
  find(p: P): Beside | null {
    let best: Beside | null = null; const [a, b] = this.cell(p), cos = Math.cos(p.lat * D);
    for (const i of this.cells.get(`${a},${b}`) ?? []) {
      const u = this.pts[i], v = this.pts[i + 1], x = (v.lon - u.lon) * cos, y = v.lat - u.lat, px = (p.lon - u.lon) * cos, py = p.lat - u.lat, l = x * x + y * y, t = l ? Math.max(0, Math.min(1, (px * x + py * y) / l)) : 0;
      const off = Math.hypot(px - t * x, py - t * y) * KM;
      if (off <= this.reach && (!best || off < best.off)) { const cross = x * py - y * px; const out = (i === 0 && px * x + py * y < 0) || (i === this.pts.length - 2 && px * x + py * y > l); best = { at: this.cum[i] + t * (this.cum[i + 1] - this.cum[i]), off, side: off < 0.03 || out ? 0 : cross > 0 ? -1 : 1, ...(out && { out }) }; }
    }
    return best;
  }
  /** The point at a distance from the start. */
  point(at: number): P {
    if (at <= 0) return this.pts[0]; if (at >= this.len) return this.pts[this.pts.length - 1];
    let lo = 0, hi = this.cum.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.cum[m] <= at) lo = m; else hi = m; }
    return mix(this.pts[lo], this.pts[hi], (at - this.cum[lo]) / (this.cum[hi] - this.cum[lo] || 1));
  }
}
const gap = (a: P, b: P) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos(((a.lat + b.lat) / 2) * D)) * KM;
const mix = (a: P, b: P, t: number): P => ({ lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t });
/** A piece of a long line between the points nearest to two places, in the order you go. */
export function cut(pts: P[], from: P, to: P): P[] {
  const near = (p: P) => pts.reduce((m, q, i) => { const d = gap(p, q); return d < m[1] ? [i, d] : m; }, [0, Infinity])[0], a = near(from), b = near(to);
  return a <= b ? pts.slice(a, b + 1) : pts.slice(b, a + 1).reverse();
}
/** The best few of every stretch, so that a crowded town does not push out the lighthouse after it: at most `per` in each `step` kilometres, still in order. */
export function thin<T extends { at: number }>(list: T[], good: (x: T) => number, step: number, per: number): T[] {
  const box = new Map<number, T[]>(); for (const x of list) { const k = Math.floor(x.at / step), l = box.get(k); if (l) l.push(x); else box.set(k, [x]); }
  return [...box.values()].flatMap((l) => l.sort((a, b) => good(b) - good(a)).slice(0, per)).sort((a, b) => a.at - b.at);
}
