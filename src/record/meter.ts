// Turns raw GPS fixes into an honest distance: smooths, ignores the wander of standing still, finds stops, and does not
// draw a line across a gap that nobody could have travelled. The same code runs while recording and when a track is opened.
export type P = [t: number, lat: number, lon: number, acc: number, alt: number | null, speed: number | null];
export type Kind = "walk" | "run" | "ride" | "paddle" | "travel";
/** acc: worst fix used, m · step: least move that counts, m · slow, top: speeds that are possible, m/s · q: how fast the true position can change, for smoothing · gap: longest silence, s, still joined by a straight line */
const RULES: Record<Kind, { acc: number; step: number; slow: number; top: number; q: number; gap: number }> = {
  walk: { acc: 40, step: 5, slow: 0.35, top: 5, q: 1.6, gap: 600 }, run: { acc: 40, step: 6, slow: 0.6, top: 9, q: 3.5, gap: 300 },
  ride: { acc: 45, step: 8, slow: 0.8, top: 25, q: 8, gap: 300 }, paddle: { acc: 40, step: 6, slow: 0.25, top: 7, q: 1.8, gap: 600 }, travel: { acc: 70, step: 15, slow: 1, top: 60, q: 25, gap: 3600 },
};
/** A point on the finished line: metres and moving seconds so far. */
export interface V { t: number; lat: number; lon: number; d: number; s: number; alt: number | null; /** starts a new piece of line */ cut?: boolean }
const RAD = Math.PI / 180;
export const metres = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => Math.hypot(b.lat - a.lat, (b.lon - a.lon) * Math.cos(((a.lat + b.lat) / 2) * RAD)) * 111195;

export class Meter {
  line: V[] = []; km = 0; secs = 0; climb = 0; hasAlt = false; last: P | null = null; moving = false;
  private r; private x: { lat: number; lon: number; v: number; t: number } | null = null; // the smoothed position and its doubt
  private near = { t: 0, d: 0 }; private odd: P[] = []; private broken = false;
  private alts: number[] = []; private peak: number | null = null; private up = false; // the last top while going up, the last bottom while going down
  private win: { t: number; lat: number; lon: number }[] = []; private stopped = false; // the last 40 s, to tell walking from wandering
  constructor(kind: Kind) { this.r = RULES[kind]; }
  /** Pause, or any known break: the next fix starts a new piece of line. */
  cut() { this.x = null; this.odd = []; this.broken = true; this.moving = false; this.alts = []; this.peak = null; this.up = false; this.win = []; this.stopped = false; }
  add(p: P) {
    const r = this.r; let [t, lat, lon, acc] = p;
    if (this.last && t <= this.last[0]) return;
    if (!(acc > 0) || acc > r.acc) return;
    const dt = this.last ? (t - this.last[0]) / 1000 : 0;
    if (this.x && dt > r.gap) this.cut();
    if (this.x && this.last) {
      // from the last fix, not from the smoothed place: that trails behind the faster you go
      const far = metres({ lat: this.last[1], lon: this.last[2] }, { lat, lon }), limit = r.top * Math.max(1, dt) + acc + 10;
      if (far > limit) { // a jump: a bad fix, unless the next ones agree with it
        this.odd.push(p);
        if (this.odd.length < 5) return;
        const again = this.odd; this.cut(); this.last = null; for (const q of again.slice(-2)) this.add(q); return;
      }
      this.odd = [];
      const v = this.x.v + Math.min(120, dt) * r.q * r.q, k = v / (v + acc * acc);
      this.x = { lat: this.x.lat + k * (lat - this.x.lat), lon: this.x.lon + k * (lon - this.x.lon), v: (1 - k) * v, t };
    } else this.x = { lat, lon, v: acc * acc, t };
    this.last = p; ({ lat, lon } = this.x);
    this.height(p[4], acc); this.standing(t, p[1], p[2], acc, dt);
    const alt = this.alts.length ? this.mid() : null, a = this.line[this.line.length - 1];
    if (!a || this.broken) { this.line.push({ t, lat, lon, d: this.km * 1000, s: this.secs, alt, cut: this.broken && !!a }); this.broken = false; this.near = { t, d: 0 }; return; }
    const d = metres(a, { lat, lon }), need = Math.max(r.step, Math.min(25, acc * 0.75));
    if (this.stopped) { if (d < need || d < this.near.d) this.near = { t, d }; this.moving = false; return; } // counted in one go when you set off
    if (d < need) { if (d < need * 0.5 || d < this.near.d) this.near = { t, d }; if (t - a.t > 12_000 && t - this.near.t < 6000) this.moving = false; return; }
    // from the last moment spent close to the old point, to here: that is the time the move took
    const took = (t - this.near.t) / 1000, went = d - this.near.d, all = (t - a.t) / 1000;
    let speed = took > 0 && went > 0 ? went / took : d / Math.max(1, all);
    if (dt > 45) speed = d / all; // after a silence only the whole of it is known
    const still = p[5] !== null && p[5] >= 0 && p[5] < 0.2 && dt < 10 && speed < r.slow * 2.5; // the chip itself says it is not moving
    if (speed < r.slow || still) { this.line[this.line.length - 1] = { ...a, lat, lon, t, alt }; this.near = { t, d: 0 }; this.moving = false; return; } // wander: the point moves, the distance does not
    const secs = Math.min(all, d / speed);
    this.km += d / 1000; this.secs += secs; this.moving = true;
    this.line.push({ t, lat, lon, d: this.km * 1000, s: this.secs, alt }); this.near = { t, d: 0 };
  }
  private mid() { const s = [...this.alts].sort((a, b) => a - b); return s[s.length >> 1]; }
  /** Height from GPS swings by several metres on its own: the middle of the last minute, and only a rise clearly larger than the doubt counts. */
  private height(a: number | null, acc: number) {
    if (a === null || !Number.isFinite(a)) return;
    this.hasAlt = true; this.alts.push(a); if (this.alts.length > 61) this.alts.shift();
    if (this.alts.length < 15) return;
    const m = this.mid(), need = Math.max(8, acc * 1.6);
    if (this.peak === null) this.peak = m;
    else if (this.up) { if (m > this.peak) { this.climb += m - this.peak; this.peak = m; } else if (m < this.peak - need) { this.up = false; this.peak = m; } }
    else if (m < this.peak) this.peak = m;
    else if (m > this.peak + need) { this.up = true; this.climb += m - this.peak; this.peak = m; }
  }
  /** Compares where you were on average in the older and the newer half of the last 40 s. A walk moves that middle; wandering GPS does not. */
  private standing(t: number, lat: number, lon: number, acc: number, dt: number) {
    if (dt > 20) { this.win = []; this.stopped = false; }
    const w = this.win; w.push({ t, lat, lon }); while (w[0].t < t - 40_000) w.shift();
    if (t - w[0].t < 24_000 || w.length < 4) return;
    const mid = (t + w[0].t) / 2, half = (a: typeof w) => ({ t: a.reduce((s, x) => s + x.t, 0) / a.length, lat: a.reduce((s, x) => s + x.lat, 0) / a.length, lon: a.reduce((s, x) => s + x.lon, 0) / a.length });
    const a = half(w.filter((x) => x.t < mid)), b = half(w.filter((x) => x.t >= mid)), secs = (b.t - a.t) / 1000; if (!(secs > 5)) return;
    const v = metres(a, b) / secs, need = Math.max(this.r.slow, Math.min(1, (acc * 0.85) / secs)); // at most 1 m/s: rough GPS must not swallow a real walk
    this.stopped = v < (this.stopped ? need * 1.5 : need);
  }
  /** Metres a second over about the last half minute; 0 when standing. */
  get speed() {
    const n = this.line.length; if (!this.moving || n < 2) return 0;
    const b = this.line[n - 1]; let i = n - 1; while (i > 0 && !this.line[i].cut && b.s - this.line[i].s < 30) i--;
    const a = this.line[i]; return b.s > a.s ? (b.d - a.d) / (b.s - a.s) : 0;
  }
  /** The line in pieces, for the map. */
  pieces(): [number, number][][] { const out: [number, number][][] = []; for (const v of this.line) { if (v.cut || !out.length) out.push([]); out[out.length - 1].push([v.lat, v.lon]); } return out; }
}
/** pauses: [from, to] in ms; `to` null while paused. */
export function measure(kind: Kind, points: P[], pauses: [number, number | null][] = []) {
  const m = new Meter(kind); let k = 0;
  for (const p of points) {
    while (k < pauses.length && pauses[k][1] !== null && p[0] > pauses[k][1]!) { m.cut(); k++; }
    if (k < pauses.length && p[0] >= pauses[k][0]) continue;
    m.add(p);
  }
  return m;
}
const secsAt = (line: V[], d: number, from = 1) => { let i = from; while (i < line.length - 1 && line[i].d < d) i++; const a = line[i - 1], b = line[i], f = b.d > a.d ? Math.max(0, Math.min(1, (d - a.d) / (b.d - a.d))) : 1; return { s: a.s + f * (b.s - a.s), i }; };
/** Moving seconds for each whole kilometre, and the rest when it is over 100 m. */
export function splits(line: V[]): { m: number; secs: number }[] {
  if (line.length < 2) return [];
  const total = line[line.length - 1].d, out: { m: number; secs: number }[] = []; let i = 1, was = 0;
  for (let k = 1; k * 1000 <= total + 0.01; k++) { const r = secsAt(line, k * 1000, i); out.push({ m: 1000, secs: r.s - was }); was = r.s; i = r.i; }
  const rest = total - out.length * 1000; if (rest > 100) out.push({ m: rest, secs: line[line.length - 1].s - was });
  return out;
}
/** The quickest 1000 m in a row, wherever it starts. Null for less than a kilometre. */
export function fastestKm(line: V[]): number | null {
  if (line.length < 2 || line[line.length - 1].d < 1000) return null;
  let best = Infinity, i = 1;
  for (let j = 0; j < line.length; j++) { // starting on a point
    if (line[j].d + 1000 > line[line.length - 1].d) break;
    const r = secsAt(line, line[j].d + 1000, i); i = r.i; best = Math.min(best, r.s - line[j].s);
  }
  i = 1;
  for (let j = 1; j < line.length; j++) { if (line[j].d < 1000) continue; const r = secsAt(line, line[j].d - 1000, i); i = r.i; best = Math.min(best, line[j].s - r.s); } // or ending on one
  return best;
}
/** About `n` even steps along the distance: km/h and height. */
export function profile(line: V[], n = 60): { d: number; kmh: number; alt: number | null }[] {
  if (line.length < 3) return [];
  const total = line[line.length - 1].d, w = Math.max(total / n, 40), out: { d: number; kmh: number; alt: number | null }[] = []; let i = 1, j = 1;
  for (let d = 0; d + w / 2 <= total; d += Math.max(total / n, 20)) {
    const a = secsAt(line, d, i), b = secsAt(line, Math.min(total, d + w), j); i = a.i; j = b.i;
    if (b.s > a.s) out.push({ d: Math.min(total, d + w / 2), kmh: ((Math.min(total, d + w) - d) / (b.s - a.s)) * 3.6, alt: line[a.i].alt });
  }
  return out;
}
export function gpx(name: string, kind: string, points: P[], pieces: P[][] = [points]) {
  const x = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
  const seg = (ps: P[]) => `<trkseg>\n${ps.map((p) => `<trkpt lat="${p[1].toFixed(6)}" lon="${p[2].toFixed(6)}">${p[4] === null ? "" : `<ele>${p[4].toFixed(1)}</ele>`}<time>${new Date(p[0]).toISOString()}</time></trkpt>`).join("\n")}\n</trkseg>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Kinara" xmlns="http://www.topografix.com/GPX/1/1">\n<trk><name>${x(name)}</name><type>${x(kind)}</type>\n${pieces.filter((p) => p.length).map(seg).join("\n")}\n</trk>\n</gpx>\n`;
}
