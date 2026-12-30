import { describe, expect, it } from "vitest";
import { cut, thin, Way, type P } from "../src/core/along";
const line: P[] = [{ lat: 9.5, lon: 76.3 }, { lat: 9.4, lon: 76.34 }, { lat: 9.2, lon: 76.46 }, { lat: 9.0, lon: 76.54 }, { lat: 8.9, lon: 76.59 }];
const dist = (a: P, b: P) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((9.2 * Math.PI) / 180)) * 111.2;
describe("what lies along a line", () => {
  it("knows how far along, how far off and on which hand", () => {
    const w = new Way(line, 6), sea = w.find({ lat: 9.4, lon: 76.3 })!, land = w.find({ lat: 9.4, lon: 76.38 })!;
    expect(w.len).toBeGreaterThan(70); expect(w.len).toBeLessThan(80);
    expect(sea.off).toBeGreaterThan(3.5); expect(sea.off).toBeLessThan(4.5); expect(sea.side).toBe(1); expect(land.side).toBe(-1); // going south the sea is on the right
    expect(w.find(line[2])).toMatchObject({ off: 0, side: 0 }); expect(w.find(line[2])!.at).toBeCloseTo(w.cum[2], 5);
    expect(w.find({ lat: 9.4, lon: 76.0 })).toBeNull();
  });
  it("finds the same as measuring every metre of the line", () => {
    const w = new Way(line, 5); let n = 0, seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 1500; i++) {
      const p = { lat: 8.8 + rnd() * 0.8, lon: 76.2 + rnd() * 0.5 }; let best = Infinity; for (let k = 0; k <= 1200; k++) best = Math.min(best, dist(p, w.point((k / 1200) * w.len)));
      const f = w.find(p); if (best < 4.9) { n++; expect(f, `${p.lat} ${p.lon}`).not.toBeNull(); expect(Math.abs(f!.off - best)).toBeLessThan(0.08); } else if (best > 5.1) expect(f).toBeNull();
    }
    expect(n).toBeGreaterThan(200);
  });
  it("cuts a piece out of the shore, both ways", () => {
    const south = cut(line, { lat: 9.41, lon: 76.3 }, { lat: 9.01, lon: 76.5 }); expect(south).toEqual(line.slice(1, 4)); expect(cut(line, { lat: 9.01, lon: 76.5 }, { lat: 9.41, lon: 76.3 })).toEqual([...south].reverse());
  });
  it("keeps the best of every stretch, in order", () => {
    const l = [{ at: 1, g: 1 }, { at: 2, g: 9 }, { at: 3, g: 5 }, { at: 31, g: 0 }, { at: 12, g: 3 }]; expect(thin(l, (x) => x.g, 10, 2).map((x) => x.at)).toEqual([2, 3, 12, 31]);
  });
});
