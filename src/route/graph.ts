// Finds the way over every road and path of the area, on the phone. The file is written by pipeline/graph.py, which documents
// its layout; everything here reads the bytes where they lie. No page code in this file: it runs in a worker and in tests.
export type Mode = "walk" | "cycle" | "drive";
export type LatLon = [lat: number, lon: number];
export type Why = "outside" | "noway";
/** One direction to follow. `i` is where on the line it starts, `m` how long it lasts. */
export interface Turn { kind: "go" | "turn" | "ferry" | "arrive"; text: string; name: string; /** degrees to the right of straight on */ angle: number; m: number; secs: number; i: number }
export interface Way { km: number; mins: number; points: LatLon[]; turns: Turn[]; /** metres with no mapped path at each end */ gapStart: number; gapEnd: number; ferry: boolean }

const FERRY = 13, RAD = Math.PI / 180, M6 = 6371008.8 * RAD * 1e-6; // metres in a millionth of a degree of latitude
//              motorway trunk primary secondary tertiary unclassified residential service track path footway cycleway steps ferry
const SPEED: Record<Mode, number[]> = { // km/h, as it goes in Indian traffic
  walk: [4.7, 4.7, 4.7, 4.7, 4.7, 4.7, 4.7, 4.7, 4.5, 4.4, 4.7, 4.7, 2.6, 9],
  cycle: [14, 15, 15, 15, 15, 14.5, 13.5, 12, 10, 8, 5, 14, 3, 9],
  drive: [46, 38, 31, 26, 22, 19, 16, 12, 10, 8, 8, 8, 3, 9], // stops, crossings and queues included
};
const DISLIKE: Record<Mode, number[]> = { // 1.3 = goes up to 30 % further to avoid it
  walk: [4, 1.45, 1.3, 1.15, 1.06, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  cycle: [4, 1.4, 1.18, 1.05, 1, 1, 1, 1.05, 1.1, 1.15, 1.1, 1, 1, 1],
  drive: [1.5, 1, 1, 1, 1, 1, 1, 1.15, 1.3, 1, 1, 1, 1, 1],
};
const BLOCK: Record<Mode, number> = { walk: 16, cycle: 32, drive: 64 };
const FERRY_WAIT = 12 * 60;
const GAP = (1.5 * 3.6) / 4.7; // seconds for a metre with no mapped path, with some reluctance
const PLAIN = ["the expressway", "the highway", "the main road", "the main road", "the road", "the road", "the street", "the lane", "the track", "the path", "the footpath", "the cycle path", "the steps", "the ferry"];
const COMPASS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
export const compassWord = (deg: number) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
const up4 = (n: number) => n + (-n & 3);
const turnBy = (from: number, to: number) => ((to - from + 540) % 360) - 180;

interface Snap { e: number; from: number; at: number; gap: number; lat: number; lon: number }

export class Roads {
  readonly nodes: number; readonly edges: number;
  private ll: Int32Array; private first: Uint32Array; private to: Uint32Array; private shape: Uint32Array; private name: Uint32Array;
  private len: Uint16Array; private kind: Uint8Array; private rev: Uint8Array; private shapes: Uint8Array; private names: Uint8Array;
  // squares of a fiftieth of a degree, as the file is sorted: first and last node in each
  private row0 = 0; private col0 = 0; private rows = 0; private cols = 0; private lo: Uint32Array; private hi: Uint32Array;
  private long: number[] = []; // edges over a kilometre, whose ends may be far from a point beside them
  private g: Float32Array; private via: Uint32Array; private seen: Uint16Array; private round = 0;
  private hk = new Float32Array(1 << 16); private hn = new Uint32Array(1 << 16); private hs = 0;

  constructor(buf: ArrayBuffer) {
    if (new TextDecoder().decode(new Uint8Array(buf, 0, 4)) !== "KRG2") throw new Error("not a road file");
    const [N, E, S, T] = new Uint32Array(buf, 4, 4);
    this.nodes = N; this.edges = E;
    let o = 20;
    const words = (n: number) => { const a = new Uint32Array(buf, o, n); o += 4 * n; return a; }, small = (n: number) => { const a = new Uint8Array(buf, o, n); o += up4(n); return a; };
    this.ll = new Int32Array(buf, o, 2 * N); o += 8 * N;
    this.first = words(N + 1); this.to = words(E); this.shape = words(E); this.name = words(E);
    this.len = new Uint16Array(buf, o, E); o += up4(2 * E);
    this.kind = small(E); this.rev = small(E); this.shapes = small(S); this.names = new Uint8Array(buf, o, T);
    this.g = new Float32Array(N); this.via = new Uint32Array(N); this.seen = new Uint16Array(N);
    let r1 = -1e9, c1 = -1e9, r0 = 1e9, c0 = 1e9;
    for (let i = 0; i < N; i++) { const r = (this.ll[2 * i] / 20000) | 0, c = (this.ll[2 * i + 1] / 20000) | 0; if (r < r0) r0 = r; if (r > r1) r1 = r; if (c < c0) c0 = c; if (c > c1) c1 = c; }
    this.row0 = r0; this.col0 = c0; this.rows = r1 - r0 + 1; this.cols = c1 - c0 + 1;
    this.lo = new Uint32Array(this.rows * this.cols).fill(0xffffffff); this.hi = new Uint32Array(this.rows * this.cols);
    for (let i = 0; i < N; i++) { const q = (((this.ll[2 * i] / 20000) | 0) - r0) * this.cols + ((this.ll[2 * i + 1] / 20000) | 0) - c0; if (this.lo[q] === 0xffffffff) this.lo[q] = i; this.hi[q] = i + 1; }
    for (let e = 0; e < E; e++) if (this.len[e] > 1000) this.long.push(e);
  }

  private fromOf(e: number) { let a = 0, b = this.nodes; while (b - a > 1) { const m = (a + b) >> 1; if (this.first[m] <= e) a = m; else b = m; } return a; }
  /** The same road the other way. */
  private twin(e: number, u: number) {
    const v = this.to[e], { first, to, len, shape, rev } = this;
    for (let k = first[v]; k < first[v + 1]; k++) if (k !== e && to[k] === u && len[k] === len[e] && shape[k] === shape[e] && ((rev[k] ^ rev[e]) & 1)) return k;
    return -1;
  }
  private usable(e: number, mode: Mode) {
    const k = this.kind[e];
    if (k & BLOCK[mode]) return false;
    if (mode === "drive" && this.rev[e] & 2) return false; // against a one-way
    return !((k & 15) === FERRY && this.len[e] > 40000); // ships to the islands, not a way to cross a river
  }
  private secs(e: number, mode: Mode) { const s = SPEED[mode][this.kind[e] & 15]; return (this.len[e] * 3.6) / (mode === "cycle" && this.rev[e] & 2 ? 4.7 : s); }
  /** What a metre feels like. Never below `floor`, or the search would miss better ways. */
  private weights(mode: Mode) {
    const w = SPEED[mode].map((s, i) => (3.6 / (i === FERRY ? SPEED[mode][6] : s)) * DISLIKE[mode][i]);
    return { w: Float64Array.from(w), floor: Math.min(...w) };
  }
  private nameOf(e: number) {
    let a = this.name[e]; if (!a) return "";
    const s = a; while (this.names[a]) a++;
    const full = new TextDecoder().decode(this.names.subarray(s, a)).split(";")[0].trim();
    return full.replace(/^(NH|SH|MDR)[ -]?(\d+\w*)$/, "$1 $2");
  }
  /** The points of an edge in millionths of a degree, from its own start: [lat, lon, lat, lon, …] */
  private line(e: number, u = this.fromOf(e)): number[] {
    const { ll, shapes } = this, v = this.to[e], at = this.shape[e], out = [ll[2 * u], ll[2 * u + 1]];
    if (at) {
      const back = this.rev[e] & 1, a = back ? v : u; let p = at;
      const next = () => { let r = 0, s = 0, b; do { b = shapes[p++]; r |= (b & 127) << s; s += 7; } while (b & 128); return (r >>> 1) ^ -(r & 1); };
      let n = next(), la = Math.round(ll[2 * a] / 10), lo = Math.round(ll[2 * a + 1] / 10); const mid: number[] = [];
      while (n-- > 0) { la += next(); lo += next(); mid.push(la * 10, lo * 10); }
      if (back) for (let i = mid.length - 2; i >= 0; i -= 2) out.push(mid[i], mid[i + 1]); else for (const x of mid) out.push(x);
    }
    out.push(ll[2 * v], ll[2 * v + 1]);
    return out;
  }

  /** Nearest places on roads the mode may use, nearest first. All that lie within the first distance tried that has any. */
  private near(lat: number, lon: number, mode: Mode): Snap[] {
    const y = lat * 1e6, x = lon * 1e6, kx = M6 * Math.cos(lat * RAD), done = new Set<number>();
    const { ll, first, len } = this;
    const look = (e: number, u: number, r: number, out: Snap[]) => {
      if (done.has(e)) return; done.add(e);
      const t = this.twin(e, u); if (t >= 0) done.add(t);
      if (!this.usable(e, mode) && !(t >= 0 && this.usable(t, mode))) return;
      if ((this.kind[e] & 15) === FERRY) return; // nobody starts in the middle of the water
      const p = this.line(e, u); let best = Infinity, by = 0, bx = 0, off = 0, sum = 0;
      for (let i = 2; i < p.length; i += 2) {
        const ay = (p[i - 2] - y) * M6, ax = (p[i - 1] - x) * kx, dy = (p[i] - p[i - 2]) * M6, dx = (p[i + 1] - p[i - 1]) * kx, L2 = dx * dx + dy * dy, L = Math.sqrt(L2);
        const f = L2 ? Math.max(0, Math.min(1, -(ay * dy + ax * dx) / L2)) : 0, d = Math.hypot(ay + f * dy, ax + f * dx);
        if (d < best) { best = d; off = sum + f * L; by = p[i - 2] + f * (p[i] - p[i - 2]); bx = p[i - 1] + f * (p[i + 1] - p[i - 1]); }
        sum += L;
      }
      if (best > r) return;
      const at = sum ? (off / sum) * len[e] : 0, s = { gap: best, lat: by / 1e6, lon: bx / 1e6 };
      if (this.usable(e, mode)) out.push({ ...s, e, from: u, at });
      if (t >= 0 && this.usable(t, mode)) out.push({ ...s, e: t, from: this.to[e], at: len[e] - at });
    };
    for (const r of [60, 250, 900, 2500]) {
      const out: Snap[] = [], R = r + 500; done.clear();
      const dr = R / (20000 * M6), dc = R / (20000 * kx), cy = y / 20000, cx = x / 20000;
      for (let a = Math.max(0, Math.floor(cy - dr) - this.row0); a <= Math.min(this.rows - 1, Math.floor(cy + dr) - this.row0); a++)
        for (let b = Math.max(0, Math.floor(cx - dc) - this.col0); b <= Math.min(this.cols - 1, Math.floor(cx + dc) - this.col0); b++) {
          const q = a * this.cols + b; if (this.lo[q] === 0xffffffff) continue;
          for (let u = this.lo[q]; u < this.hi[q]; u++) {
            if (Math.abs(ll[2 * u] - y) * M6 > R || Math.abs(ll[2 * u + 1] - x) * kx > R) continue;
            for (let e = first[u]; e < first[u + 1]; e++) if (len[e] <= 1000) look(e, u, r, out);
          }
        }
      for (const e of this.long) { const v = this.to[e], R2 = r + len[e] / 2; if (Math.abs(ll[2 * v] - y) * M6 <= R2 && Math.abs(ll[2 * v + 1] - x) * kx <= R2) look(e, this.fromOf(e), r, out); }
      if (out.length) return out.sort((a, b) => a.gap - b.gap);
    }
    return [];
  }
  /** Is this bit of road joined to the rest, for this mode? Looks at a few hundred junctions at most. */
  private joined(s: Snap, mode: Mode, leaving: boolean) {
    const start = leaving ? this.to[s.e] : s.from, had = new Set([start]), todo = [start];
    while (todo.length) {
      const u = todo.pop()!;
      for (let e = this.first[u]; e < this.first[u + 1]; e++) {
        const v = this.to[e]; if (had.has(v)) continue;
        if (leaving ? !this.usable(e, mode) : (() => { const t = this.twin(e, u); return t < 0 || !this.usable(t, mode); })()) continue;
        had.add(v); todo.push(v);
        if (had.size > 400) return true;
      }
    }
    return false;
  }
  /** The nearest usable road, both ways along it, and any other within a few metres. Not just anything close by: the next road may be across a canal. */
  private snap(p: LatLon, mode: Mode, leaving: boolean): Snap[] {
    const all = this.near(p[0], p[1], mode); let limit = -1; const out: Snap[] = [];
    let tries = 0;
    for (const s of all) {
      if (limit >= 0 && s.gap > limit) break;
      if (limit < 0 && ++tries > 60) break;
      if (!this.joined(s, mode, leaving)) continue;
      if (limit < 0) limit = s.gap + 4;
      out.push(s);
    }
    return out.length ? out : all.slice(0, 4);
  }

  private push(k: number, n: number) {
    if (this.hs === this.hk.length) { const a = new Float32Array(this.hs * 2), b = new Uint32Array(this.hs * 2); a.set(this.hk); b.set(this.hn); this.hk = a; this.hn = b; }
    const { hk, hn } = this; let i = this.hs++;
    while (i > 0) { const p = (i - 1) >> 1; if (hk[p] <= k) break; hk[i] = hk[p]; hn[i] = hn[p]; i = p; }
    hk[i] = k; hn[i] = n;
  }
  private pop() {
    const { hk, hn } = this, top = hn[0], n = --this.hs, k = hk[n], v = hn[n]; let i = 0;
    for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && hk[c + 1] < hk[c]) c++; if (hk[c] >= k) break; hk[i] = hk[c]; hn[i] = hn[c]; i = c; }
    hk[i] = k; hn[i] = v;
    return top;
  }

  find(from: LatLon, to: LatLon, mode: Mode): Way | Why {
    const A = this.snap(from, mode, true), B = this.snap(to, mode, false);
    if (!A.length || !B.length) return "outside";
    const { ll, first, to: head, len, kind, rev, g, via, seen } = this, { w, floor } = this.weights(mode);
    if (++this.round === 65536) { seen.fill(0); this.round = 1; }
    const now = this.round, NONE = 0xffffffff, block = BLOCK[mode], drive = mode === "drive", cycle = mode === "cycle";
    const cost = (e: number, m: number) => m * w[kind[e] & 15] * (cycle && rev[e] & 2 ? 3 : 1);
    this.hs = 0;
    // straight on along one road
    let best = Infinity, endAt: Snap | null = null, startAt: Snap | null = null, direct = false;
    for (const a of A) for (const b of B) if (a.e === b.e && a.at <= b.at) { const c = cost(a.e, b.at - a.at) + (a.gap + b.gap) * GAP; if (c < best) { best = c; startAt = a; endAt = b; direct = true; } }
    const ends = new Map<number, Snap[]>(); let slack = 0;
    for (const b of B) { ends.set(b.from, [...(ends.get(b.from) ?? []), b]); slack = Math.max(slack, b.gap); }
    // never more than the true cost still to come
    const ty = to[0] * 1e6, tx = to[1] * 1e6, kx = M6 * Math.cos(Math.max(Math.abs(from[0]), Math.abs(to[0]), 0) * RAD) * 0.997, ky = M6 * 0.997;
    const ahead = (n: number) => { const y = (ll[2 * n] - ty) * ky, x = (ll[2 * n + 1] - tx) * kx; return Math.max(0, Math.sqrt(x * x + y * y) - slack) * floor; };
    const starts = new Map<number, Snap>();
    for (const a of A) { const n = head[a.e], c = cost(a.e, len[a.e] - a.at) + a.gap * GAP; if (seen[n] !== now || c < g[n]) { seen[n] = now; g[n] = c; via[n] = NONE; starts.set(n, a); this.push(c + ahead(n), n); } }
    while (this.hs) {
      const k = this.hk[0]; if (k >= best) break;
      const u = this.pop(), gu = g[u]; if (k > gu + ahead(u) + 0.5 + gu * 1e-6) continue; // an older, dearer entry
      const last = ends.get(u); if (last) for (const b of last) { const c = gu + cost(b.e, b.at) + b.gap * GAP; if (c < best) { best = c; endAt = b; direct = false; } }
      const wet = via[u] !== NONE && (kind[via[u]] & 15) === FERRY;
      for (let e = first[u], E = first[u + 1]; e < E; e++) {
        const q = kind[e]; if (q & block || (drive && rev[e] & 2)) continue;
        const c15 = q & 15; let c = gu + len[e] * w[c15];
        if (c15 === FERRY) { if (len[e] > 40000) continue; if (!wet) c += FERRY_WAIT; }
        if (cycle && rev[e] & 2) c += 2 * len[e] * w[c15]; // get off and push
        const v = head[e];
        if (seen[v] !== now || c < g[v]) { seen[v] = now; g[v] = c; via[v] = e; this.push(c + ahead(v), v); }
      }
    }
    if (!endAt) return "noway";
    const path: number[] = [];
    if (!direct) {
      let n = endAt.from;
      while (via[n] !== NONE) { path.push(via[n]); n = this.fromOf(via[n]); if (path.length > 200_000) return "noway"; }
      startAt = starts.get(n)!; path.push(startAt.e); path.reverse();
      path.push(endAt.e);
    } else path.push(startAt!.e);
    return this.describe(path, startAt!, endAt, mode, direct);
  }

  private describe(path: number[], a: Snap, b: Snap, mode: Mode, direct: boolean): Way {
    const points: LatLon[] = [[a.lat, a.lon]], legs: { e: number; u: number; i: number; m: number; secs: number }[] = [];
    let ferry = false, wet = false;
    path.forEach((e, n) => {
      const firstOne = n === 0, lastOne = n === path.length - 1, u = firstOne ? a.from : lastOne ? b.from : this.fromOf(e), L = this.len[e];
      const s = firstOne ? a.at : 0, t = lastOne ? b.at : L, m = Math.max(0, t - s), p = this.line(e, u), i = points.length - 1;
      let total = 0; const cum = [0];
      for (let j = 2; j < p.length; j += 2) cum.push((total += Math.hypot((p[j] - p[j - 2]) * M6, (p[j + 1] - p[j - 1]) * M6 * Math.cos((p[j] / 1e6) * RAD))));
      const k = total ? L / total : 1;
      for (let j = 0; j < cum.length; j++) { const d = cum[j] * k; if (d > s + 0.5 && d < t - 0.5) points.push([p[2 * j] / 1e6, p[2 * j + 1] / 1e6]); }
      points.push(lastOne ? [b.lat, b.lon] : [this.ll[2 * this.to[e]] / 1e6, this.ll[2 * this.to[e] + 1] / 1e6]);
      const isFerry = (this.kind[e] & 15) === FERRY;
      let secs = L ? (this.secs(e, mode) * m) / L : 0; if (isFerry) { ferry = true; if (!wet) secs += FERRY_WAIT; } wet = isFerry;
      if (direct || m > 0 || path.length === 1) legs.push({ e, u, i, m, secs });
    });
    if (!legs.length) legs.push({ e: a.e, u: a.from, i: 0, m: 0, secs: 0 });
    // turns
    const cos = Math.cos(a.lat * RAD), gapOf = (i: number, j: number) => Math.hypot(points[j][0] - points[i][0], (points[j][1] - points[i][1]) * cos) * 111195;
    const dir = (i: number, step: 1 | -1) => { // the way the line runs just after (1) or before (-1) point i, over 18 m
      let j = i, d = 0; while (j + step >= 0 && j + step < points.length && d < 18) { d += gapOf(j, j + step); j += step; }
      const [p, q] = step === 1 ? [points[i], points[j]] : [points[j], points[i]];
      return ((Math.atan2((q[1] - p[1]) * cos, q[0] - p[0]) / RAD) + 360) % 360;
    };
    const plain = (e: number) => PLAIN[this.kind[e] & 15], start = legs[0], startName = this.nameOf(start.e);
    const turns: Turn[] = [{ kind: "go", text: `${(this.kind[start.e] & 15) === FERRY ? "Ferry" : `Go ${compassWord(dir(0, 1))}`} ${startName ? `on ${startName}` : `on ${plain(start.e)}`}`, name: startName, angle: 0, m: start.m, secs: start.secs, i: 0 }];
    let cur = start.e;
    for (let n = 1; n < legs.length; n++) {
      const L = legs[n], T = turns[turns.length - 1], isF = (this.kind[L.e] & 15) === FERRY, wasF = (this.kind[cur] & 15) === FERRY;
      const add = (t: Pick<Turn, "kind" | "text" | "name" | "angle">) => { turns.push({ ...t, m: L.m, secs: L.secs, i: L.i }); };
      const name = this.nameOf(L.e), at = dir(L.i, -1), out = dir(L.i, 1), angle = turnBy(at, out);
      if (isF !== wasF) { add(isF ? { kind: "ferry", text: name && !/ferry|jetty|boat/i.test(name) ? `Ferry, ${name}` : "Take the ferry", name, angle: 0 } : { kind: "go", text: `Off the ferry, go ${compassWord(out)}${name ? ` on ${name}` : ""}`, name, angle: 0 }); cur = L.e; continue; }
      if (isF) { T.m += L.m; T.secs += L.secs; cur = L.e; continue; }
      // is there anything else to take here, and is it straighter than our way?
      let choices = 0, straighter = false;
      for (let e = this.first[L.u]; e < this.first[L.u + 1]; e++) {
        if (e === L.e || this.to[e] === legs[n - 1].u || this.kind[e] & BLOCK[mode] || (mode === "drive" && this.rev[e] & 2)) continue;
        choices++;
        const p = this.line(e, L.u), d = ((Math.atan2((p[3] - p[1]) * cos, p[2] - p[0]) / RAD) + 360) % 360;
        if (Math.abs(turnBy(at, d)) < Math.abs(angle) - 8) straighter = true;
      }
      const bend = Math.abs(angle), same = name === T.name, onto = name ? `onto ${name}` : `onto ${plain(L.e)}`;
      const isTurn = choices > 0 && (bend >= 48 || (bend >= 25 && straighter) || (bend >= 25 && !same && choices > 1));
      if (isTurn) {
        const word = bend < 45 ? (angle > 0 ? "Keep right" : "Keep left") : bend < 135 ? (angle > 0 ? "Right" : "Left") : bend < 168 ? (angle > 0 ? "Sharp right" : "Sharp left") : "Turn back";
        if (T.kind === "turn" && T.m < 22) { // two quick ones, a crossing or a small roundabout: say it once
          const both = turnBy(dir(T.i, -1), out), ab = Math.abs(both);
          T.angle = both; T.name = name; T.m += L.m; T.secs += L.secs;
          T.text = `${ab < 25 ? "Straight on" : ab < 45 ? (both > 0 ? "Keep right" : "Keep left") : ab < 135 ? (both > 0 ? "Right" : "Left") : ab < 168 ? (both > 0 ? "Sharp right" : "Sharp left") : "Turn back"} ${onto}`;
        } else if (turns.length === 1 && T.m < 22) { // a few steps to the first corner
          T.text = `Go ${compassWord(out)} ${name ? `on ${name}` : `on ${plain(L.e)}`}`; T.name = name; T.m += L.m; T.secs += L.secs;
        } else add({ kind: "turn", text: `${word} ${same && name ? `to stay on ${name}` : onto}`, name, angle });
      } else if (!same && name) {
        // the road changes its name: worth a line only when it goes on for a while
        let run = 0; for (let k = n; k < legs.length && this.nameOf(legs[k].e) === name && run < 400; k++) run += legs[k].m;
        if (run >= 400 && T.m > 60) add({ kind: "turn", text: `Straight on, now ${name}`, name, angle: 0 });
        else { T.m += L.m; T.secs += L.secs; if (!T.name) T.name = name; }
      } else { T.m += L.m; T.secs += L.secs; }
      cur = L.e;
    }
    const metres = legs.reduce((s, l) => s + l.m, 0), secs = legs.reduce((s, l) => s + l.secs, 0);
    turns.push({ kind: "arrive", text: "Arrive", name: "", angle: 0, m: 0, secs: 0, i: points.length - 1 });
    const gaps = (a.gap > 15 ? a.gap : 0) + (b.gap > 15 ? b.gap : 0);
    return { km: (metres + gaps) / 1000, mins: (secs + (gaps * 3.6) / 4.7) / 60, points, turns, gapStart: a.gap, gapEnd: b.gap, ferry };
  }
}
