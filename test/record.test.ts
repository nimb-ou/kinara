import { describe, expect, it } from "vitest";
import { fastestKm, gpx, measure, profile, splits, type Kind, type P } from "../src/record/meter";
import { dur, pace, title, totals, weekStart, type Saved } from "../src/record/words";
// made-up tracks: metres north and east of Alappuzha beach, with the slow wander real GPS has
let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.283 * rnd());
const T0 = Date.UTC(2026, 0, 5, 1), at = (t: number, n: number, e: number, acc = 8, alt: number | null = 5, sp: number | null = null): P => [T0 + t * 1000, 9.49 + n / 111195, 76.32 + e / (111195 * Math.cos((9.49 * Math.PI) / 180)), acc, alt, sp];
function noise(sd = 4, hold = 0.93) { let a = 0, b = 0; return () => { a = hold * a + Math.sqrt(1 - hold * hold) * sd * gauss(); b = hold * b + Math.sqrt(1 - hold * hold) * sd * gauss(); return [a + gauss() * 0.7, b + gauss() * 0.7]; }; }
const walk = (secs: number, v: number, o: { from?: number; n?: number; jit?: () => number[]; alt?: (t: number) => number } = {}) => Array.from({ length: secs }, (_, t) => { const j = o.jit?.() ?? [0, 0]; return at((o.from ?? 0) + t, (o.n ?? 0) + v * t + j[0], j[1], 8, o.alt?.(t) ?? 5); });

describe("distance", () => {
  it("is right for a clean straight walk", () => { const m = measure("walk", walk(1500, 1.3)); expect(m.km).toBeGreaterThan(1.92); expect(m.km).toBeLessThan(1.96); expect(Math.abs(m.secs - 1500)).toBeLessThan(20); });
  it("stays within 4 % with jitter", () => { seed = 7; const m = measure("walk", walk(3600, 1.3, { jit: noise() })); expect(Math.abs(m.km / 4.68 - 1)).toBeLessThan(0.04); expect(m.secs).toBeGreaterThan(3300); });
  it("hardly grows while standing for half an hour", () => { for (const s of [3, 11, 29, 41]) { seed = s; const j = noise(5, 0.97), m = measure("walk", Array.from({ length: 1800 }, (_, t) => { const [a, b] = j(); return at(t, a, b, 10); })); expect(m.km).toBeLessThan(0.12); } });
  it("does not count a stop as moving time", () => {
    seed = 5; const j = noise(2.5), a = walk(600, 1.3, { jit: j }), stop = Array.from({ length: 900 }, (_, t) => { const [p, q] = j(); return at(600 + t, 780 + p, q); }), b = walk(600, 1.3, { from: 1500, n: 780, jit: j });
    const m = measure("walk", [...a, ...stop, ...b]); expect(Math.abs(m.km - 1.56)).toBeLessThan(0.09); expect(m.secs).toBeLessThan(1330); expect(m.secs).toBeGreaterThan(1080);
  });
  it("drops wild and vague fixes", () => { const w = walk(600, 1.3); w.splice(300, 0, at(299.5, 4000, 900)); w.splice(400, 0, at(398.5, 500, 700, 300)); const m = measure("walk", w); expect(m.km).toBeGreaterThan(0.76); expect(m.km).toBeLessThan(0.79); });
  it("starts a new line after a jump nobody could walk", () => { const m = measure("walk", [...walk(300, 1.3), ...walk(300, 1.3, { from: 360, n: 9000 })]); expect(m.km).toBeLessThan(0.8); expect(m.km).toBeGreaterThan(0.74); expect(m.pieces().length).toBe(2); });
  it("joins a short tunnel but not a long silence", () => {
    expect(measure("walk", [...walk(300, 1.3), ...walk(300, 1.3, { from: 420, n: 1.3 * 420 })]).km).toBeCloseTo(0.936, 1);
    const m = measure("walk", [...walk(300, 1.3), ...walk(300, 1.3, { from: 7500, n: 3000 })]); expect(m.km).toBeLessThan(0.8); expect(m.pieces().length).toBe(2);
  });
  it("leaves out what happened during a pause", () => { const all = walk(900, 1.3), m = measure("walk", all, [[T0 + 300e3, T0 + 600e3]]); expect(Math.abs(m.km - 0.78)).toBeLessThan(0.03); expect(m.pieces().length).toBe(2); expect(m.secs).toBeLessThan(610); });
  it("follows a train at 100 km/h", () => { const m = measure("travel", Array.from({ length: 1200 }, (_, t) => at(t * 2, 27.8 * t * 2, 0, 25, 5, 27.8))); expect(Math.abs(m.km / 66.7 - 1)).toBeLessThan(0.01); expect(m.speed * 3.6).toBeGreaterThan(95); });
  it("ignores fixes that come twice or late", () => { const w = walk(300, 1.3); expect(measure("walk", w.flatMap((p) => [p, p])).km).toBeCloseTo(measure("walk", w).km, 6); });
  it("copes with nothing and with one fix", () => { expect(measure("walk", []).km).toBe(0); expect(splits(measure("walk", [at(0, 0, 0)]).line)).toEqual([]); expect(profile([])).toEqual([]); });
});
describe("height", () => {
  it("finds a real hill", () => { seed = 9; const m = measure("walk", walk(1200, 1.2, { alt: (t) => (t < 600 ? t * 0.1 : 60 - (t - 600) * 0.1) + gauss() * 2 })); expect(m.climb).toBeGreaterThan(48); expect(m.climb).toBeLessThan(70); });
  it("does not make hills out of noise on a flat beach", () => { seed = 4; const m = measure("walk", walk(3600, 1.2, { alt: () => 3 + gauss() * 3 })); expect(m.climb).toBeLessThan(10); });
});
describe("splits", () => {
  const two = [...walk(800, 1.25), ...walk(500, 2, { from: 800, n: 1000 }), ...walk(400, 1.25, { from: 1300, n: 2000 })], line = measure("run", two).line;
  it("times each kilometre and the rest", () => { const s = splits(line); expect(s.length).toBe(3); expect(Math.abs(s[0].secs - 800)).toBeLessThan(15); expect(Math.abs(s[1].secs - 500)).toBeLessThan(15); expect(Math.abs(s[2].m - 500)).toBeLessThan(15); });
  it("finds the fastest kilometre", () => { expect(Math.abs(fastestKm(line)! - 500)).toBeLessThan(12); expect(fastestKm(measure("run", walk(300, 2)).line)).toBeNull(); });
  it("draws a speed profile that rises in the middle", () => { const p = profile(line), mid = p.find((x) => x.d > 1500)!, first = p.find((x) => x.d > 500)!; expect(mid.kmh).toBeGreaterThan(6.5); expect(first.kmh).toBeLessThan(5.2); });
});
it("writes GPX another app can read", () => { const g = gpx("Walk & <swim>", "walk", [at(0, 0, 0), at(5, 5, 0, 8, null)]); expect(g).toContain("<name>Walk &amp; &lt;swim&gt;</name>"); expect(g.match(/<trkpt/g)!.length).toBe(2); expect(g.match(/<ele>/g)!.length).toBe(1); expect(g).toContain("2026-01-05T01:00:00.000Z"); });
describe("words", () => {
  const tr = (kind: Kind, started: number, km: number): Saved => ({ id: String(started), kind, name: "", started, ended: started, km, secs: km * 600, climb: null });
  it("starts the week on Monday in India", () => { const mon = Date.UTC(2026, 0, 4, 18, 30); expect(weekStart(mon)).toBe(mon); expect(weekStart(mon - 1)).toBe(mon - 7 * 864e5); expect(weekStart(mon + 6.9 * 864e5)).toBe(mon); });
  it("adds up this week and everything, by kind", () => { const mon = Date.UTC(2026, 0, 4, 18, 30), t = totals([tr("walk", mon + 1000, 3), tr("walk", mon - 1000, 2), tr("travel", mon + 5000, 80)], mon + 2 * 864e5); expect(t.map((x) => x.kind)).toEqual(["walk", "travel"]); expect(t[0].week.km).toBe(3); expect(t[0].all.km).toBe(5); });
  it("says durations and pace", () => { expect(dur(754)).toBe("12:34"); expect(dur(3849)).toBe("1:04:09"); expect(pace(1000 / 390)).toBe("6:30"); expect(pace(0)).toBe(""); });
  it("names a track by where it went, else by the time in India", () => { const t = Date.UTC(2026, 0, 5, 1); expect(title("walk", t, "Alappuzha", "Marari")).toBe("Walk, Alappuzha to Marari"); expect(title("travel", t, "Alappuzha", "Varkala")).toBe("Alappuzha to Varkala"); expect(title("ride", t, "Varkala", "Varkala")).toBe("Ride in Varkala"); expect(title("run", t, null, null)).toBe("Morning run"); });
});

describe("rough GPS", () => {
  // what a phone reports between houses: a position that drifts slowly by a good part of its stated accuracy
  let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, g = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.283 * rnd());
  const go = (v: number, secs: number, acc: number, s = 3): { p: P[]; m: number } => {
    seed = s; let n = 0, e = 0, h = 0, a = 0, b = 0, since = 0; const p: P[] = [];
    for (let i = 1; i <= secs; i++) { since += v; if (since > 80) { since = 0; h += (rnd() - 0.5) * 1.6; } n += v * Math.cos(h); e += v * Math.sin(h); a = 0.98 * a + 0.2 * acc * 0.4 * g(); b = 0.98 * b + 0.2 * acc * 0.4 * g(); p.push([1.8e12 + i * 1000, 9.49 + (n + a) / 111195, 76.32 + (e + b) / 109670, acc, null, v]); }
    return { p, m: v * secs };
  };
  it("loses no distance at any speed the kind allows", () => {
    for (const [kind, v] of [["walk", 1.3], ["walk", 1.8], ["walk", 3.3], ["run", 5], ["ride", 14], ["ride", 18], ["paddle", 2.5]] as [Kind, number][]) for (const acc of [10, 20, 30, 38]) {
      const x = go(v, 1800, acc), m = measure(kind, x.p); expect(Math.abs((m.km * 1000) / x.m - 1), `${kind} ${v} m/s, ${acc} m: ${m.km}`).toBeLessThan(0.1); expect(m.pieces().length, `${kind} ${v} ${acc}`).toBe(1);
    }
  });
  it("still counts next to nothing while you stand", () => { for (const acc of [10, 20, 30, 38]) expect(measure("walk", go(0, 3600, acc).p).km, `${acc} m`).toBeLessThan(0.12); });
  it("still drops a single wild fix", () => { const x = go(1.3, 1200, 10); x.p[600] = [x.p[600][0], x.p[600][1] + 0.05, x.p[600][2], 10, null, 1.3]; expect(Math.abs((measure("walk", x.p).km * 1000) / x.m - 1)).toBeLessThan(0.05); });
});
