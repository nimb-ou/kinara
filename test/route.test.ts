import { existsSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { isOff, onLine, progress, track } from "../src/route/follow";
import { compassWord, Roads, type LatLon, type Mode, type Way } from "../src/route/graph";
import { lightNote, sun } from "../src/route/sun";

const FILE = "public/d/roads.bin.gz", there = existsSync(FILE);
const load = () => { const b = gunzipSync(readFileSync(FILE)); return new Roads(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer); };
const straight = (a: LatLon, b: LatLon) => Math.hypot(b[0] - a[0], (b[1] - a[1]) * Math.cos((a[0] * Math.PI) / 180)) * 111.195;
const lineKm = (w: Way) => w.points.reduce((s, p, i) => (i ? s + straight(w.points[i - 1], p) : 0), 0);
describe.skipIf(!there)("ways on the real roads", () => {
  const R = there ? load() : null!;
  const way = (a: LatLon, b: LatLon, m: Mode) => { const w = R.find(a, b, m); if (typeof w === "string") throw new Error(w); return w; };
  const ALLP: LatLon = [9.4847, 76.3222], LIGHT: LatLon = [9.4925, 76.3189], FORT: LatLon = [9.9658, 76.2421], CHERAI: LatLon = [10.1416, 76.1783];
  it("walks from Alappuzha station to the lighthouse", () => {
    const w = way(ALLP, LIGHT, "walk");
    expect(w.km).toBeGreaterThan(straight(ALLP, LIGHT)); expect(w.km).toBeLessThan(2.6); expect(w.mins).toBeCloseTo((w.km / 4.7) * 60, 0);
    expect(w.turns[0].text).toMatch(/^Go /); expect(w.turns[w.turns.length - 1].kind).toBe("arrive"); expect(w.turns.some((t) => t.text.includes("Thana West Road"))).toBe(true);
  });
  it("takes the ferry from Fort Kochi to Cherai, with its wait", () => {
    const w = way(FORT, CHERAI, "drive"); expect(w.ferry).toBe(true); expect(w.km).toBeGreaterThan(21); expect(w.km).toBeLessThan(26);
    const f = w.turns.find((t) => t.kind === "ferry")!; expect(f.secs).toBeGreaterThan(12 * 60); expect(f.m).toBeLessThan(1500); expect(w.turns.filter((t) => t.kind === "ferry").length).toBe(1);
  });
  it("draws a line as long as it says, from start to end", () => {
    for (const [a, b] of [[ALLP, LIGHT], [FORT, CHERAI], [[8.4004, 76.9787], [8.7379, 76.7163]]] as [LatLon, LatLon][]) for (const m of ["walk", "cycle", "drive"] as Mode[]) {
      const w = way(a, b, m), gaps = [w.gapStart, w.gapEnd].filter((g) => g > 15).reduce((s, g) => s + g, 0) / 1000;
      expect(Math.abs(lineKm(w) + gaps - w.km)).toBeLessThan(w.km * 0.012 + 0.02); expect(straight(w.points[0], a)).toBeLessThan(0.15); expect(straight(w.points[w.points.length - 1], b)).toBeLessThan(0.15);
      expect(w.turns.reduce((s, t) => s + t.m, 0) / 1000 + gaps).toBeCloseTo(w.km, 1); w.turns.forEach((t, i) => { if (i) expect(t.i).toBeGreaterThanOrEqual(w.turns[i - 1].i); });
    }
  });
  it("never drives against a one-way street, but may walk it", () => {
    const g = R as any; let tried = 0, longer = 0;
    for (let e = 200_000; e < R.edges && tried < 40; e += 9973) {
      let k = e; while (k < R.edges && !(g.rev[k] & 2 && !(g.kind[k] & 16) && g.len[k] > 120 && g.len[k] < 400)) k++; // the next street that is one-way against us
      if (k >= R.edges) break; e = k; tried++;
      const u = g.fromOf(k), v = g.to[k], a: LatLon = [g.ll[2 * u] / 1e6, g.ll[2 * u + 1] / 1e6], b: LatLon = [g.ll[2 * v] / 1e6, g.ll[2 * v + 1] / 1e6];
      const real = g.describe.bind(R); let used: number[] = []; g.describe = (p: number[], ...r: unknown[]) => { used = p; return real(p, ...r); };
      const d = R.find(a, b, "drive"), used1 = used, w = R.find(a, b, "walk"); delete g.describe;
      expect(used1.some((x) => g.rev[x] & 2 || g.kind[x] & 64)).toBe(false);
      if (typeof d !== "string" && typeof w !== "string" && d.km > w.km * 1.3) longer++;
    }
    expect(tried).toBe(40); expect(longer).toBeGreaterThan(8);
  });
  it("keeps walkers off trunk roads when a small road is about as short", () => { const w = way([9.4981, 76.3388], [9.5916, 76.3180], "walk"), d = way([9.4981, 76.3388], [9.5916, 76.3180], "drive"); expect(w.km).toBeLessThan(d.km * 1.35); });
  it("is as good as looking everywhere", () => {
    const g = R as any, pairs: [LatLon, LatLon][] = [[ALLP, FORT], [[8.8932, 76.6141], [8.7379, 76.7163]], [[11.2480, 75.7804], [11.7491, 75.4890]]], usual = g.weights.bind(R);
    for (const [a, b] of pairs) for (const m of ["walk", "cycle", "drive"] as Mode[]) { const quick = way(a, b, m); g.weights = (q: Mode) => ({ ...usual(q), floor: 0 }); const full = way(a, b, m); delete g.weights; expect(quick.mins).toBeCloseTo(full.mins, 2); }
  });
  it("is quick", () => { way(ALLP, LIGHT, "walk"); let t = performance.now(); way(ALLP, [9.4981, 76.3700], "walk"); expect(performance.now() - t).toBeLessThan(100); t = performance.now(); way(ALLP, FORT, "drive"); expect(performance.now() - t).toBeLessThan(500); });
  it("says when a place is outside the area, or cannot be reached", () => { expect(R.find(ALLP, [28.6139, 77.209], "drive")).toBe("outside"); expect(R.find([9.5, 75.0], LIGHT, "walk")).toBe("outside"); });
  it("copes with start and end on one spot and on one street", () => { const w = way(ALLP, ALLP, "walk"); expect(w.km).toBeLessThan(0.12); const n = way([9.4900, 76.32250], [9.4903, 76.32245], "walk"); expect(n.km).toBeLessThan(0.4); expect(n.turns.length).toBeGreaterThanOrEqual(2); });
});
describe("following", () => {
  const T = (i: number, m: number, kind: "go" | "turn" | "arrive" = "turn") => ({ kind, text: "", name: "", angle: 90, m, secs: m, i });
  const d = 1 / 1111.95, w: Way = { km: 0.3, mins: 5, points: [[9, 76], [9 + d, 76], [9 + d, 76 + d / Math.cos(9 * Math.PI / 180)], [9 + 2 * d, 76 + d / Math.cos(9 * Math.PI / 180)]], turns: [T(0, 100, "go"), T(1, 100), T(2, 100), T(3, 0, "arrive")], gapStart: 0, gapEnd: 0, ferry: false }, t = track(w);
  it("counts down to the next turn and to the end", () => { const p = progress(w, t, 9 + d * 0.6, 76.00002, 50); expect(p.next).toBe(1); expect(p.toNext).toBeCloseTo(40, 0); expect(p.left).toBeCloseTo(240, 0); expect(p.secsLeft).toBeCloseTo(240, 0); expect(progress(w, t, 9 + d, 76 + d * 0.5, 100).next).toBe(2); });
  it("stays on the right leg where a line comes back beside itself", () => { const back = track({ ...w, points: [[9, 76], [9 + 9 * d, 76], [9 + 9 * d, 76.0001], [9, 76.0001]], turns: [] }); expect(onLine(back, 9 + 2 * d, 76.00006, 200).along).toBeLessThan(260); expect(onLine(back, 9 + 2 * d, 76.00004, 1600).along).toBeGreaterThan(1500); });
  it("tells leaving the line from a bad fix", () => { expect(isOff(20, 8, "walk")).toBe(false); expect(isOff(45, 10, "walk")).toBe(true); expect(isOff(60, 60, "walk")).toBe(false); expect(isOff(400, 300, "walk")).toBe(false); });
});
describe("sunset", () => {
  const ist = (ms: number) => { const m = Math.round((ms + 5.5 * 3600e3) / 60e3) % 1440; return m; }, say = (ms: number) => `${Math.floor(ist(ms) / 60)}:${String(ist(ms) % 60).padStart(2, "0")}`, KOCHI = [9.97, 76.28] as const;
  it("agrees with the sun itself: on the equinox day and night are about equal, and noon follows the longitude", () => { const s = sun(...KOCHI, Date.UTC(2026, 2, 20, 6)); expect(Math.abs((s.set - s.rise) / 3600e3 - 12.12)).toBeLessThan(0.06); expect(Math.abs((s.set + s.rise) / 2 - (Date.UTC(2026, 2, 20, 12) - (76.28 / 15) * 3600e3 + 7.4 * 60e3))).toBeLessThan(90e3); });
  it("is later in June than in December, on the same Indian day it was asked for", () => { const j = sun(...KOCHI, Date.UTC(2026, 5, 21, 6)), d = sun(...KOCHI, Date.UTC(2026, 11, 21, 6)); expect(ist(j.set)).toBeGreaterThan(18 * 60 + 40); expect(ist(d.set)).toBeLessThan(18 * 60 + 15); const early = Date.UTC(2026, 0, 9, 19, 30); expect(sun(...KOCHI, early).rise).toBeGreaterThan(early); });
  it("warns only when some of the way is dark", () => {
    const s = sun(...KOCHI, Date.UTC(2026, 0, 10, 6)), h = 3600e3, at = (a: number, b: number) => lightNote(...KOCHI, a, b, say);
    expect(at(s.set - 3 * h, s.set - h)).toBe(""); expect(at(s.set - h, s.set + h)).toMatch(/after sunset/); expect(at(s.set + h, s.set + 2 * h)).toMatch(/dark now/); expect(at(s.rise - h, s.rise + h)).toMatch(/start in the dark/); expect(at(s.rise - 2 * h, s.rise - h)).toMatch(/All of this/);
  });
});
it("names directions", () => { expect([0, 44, 90, 200, 337, 359, -90].map(compassWord)).toEqual(["north", "north-east", "east", "south", "north-west", "north", "west"]); });
