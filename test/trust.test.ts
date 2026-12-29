import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
const ROOT = "http://app/";
vi.stubGlobal("document", { baseURI: ROOT, addEventListener() {}, hidden: false, documentElement: {}, querySelector: () => null });
vi.stubGlobal("location", { hash: "", href: ROOT }); vi.stubGlobal("history", { state: null, replaceState() {}, pushState() {} });
vi.stubGlobal("addEventListener", () => {}); vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {} })); vi.stubGlobal("innerWidth", 393); vi.stubGlobal("innerHeight", 852);
vi.stubGlobal("window", globalThis); vi.stubGlobal("localStorage", { getItem: () => null, setItem() {} });
vi.stubGlobal("fetch", async (u: string) => new Response(readFileSync(`public/${String(u).slice(ROOT.length)}`)));
let R: typeof import("../src/app/rail"), P: typeof import("../src/trains/plan"), N: typeof import("../src/trains/renum"), D: typeof import("../src/places/data");
beforeAll(async () => { R = await import("../src/app/rail"); P = await import("../src/trains/plan"); N = await import("../src/trains/renum"); D = await import("../src/places/data"); await Promise.all([R.loadRail(), D.loadPlaces()]); }, 30_000);
const st = (c: string) => R.rail.value!.stations.find((s) => s.code === c)!.i;
describe("nothing outdated", () => {
  it("no board or journey uses a train known only from 2017", () => {
    const net = R.rail.value!; let n = 0;
    for (const c of ["SBC", "ERS", "NDLS", "LKO", "HWH", "ALLP"]) for (const l of P.board(net, st(c), 9 * 60, false)) { n++; expect(l.train.source).not.toMatch(/2017/); }
    for (const [a, b] of [["SBC", "ALLP"], ["CAN", "VAK"], ["NDLS", "ERS"], ["LKO", "HWH"]]) for (const j of P.plan(net, { from: st(a), at: 5 * 60, unreserved: false }, st(b))) for (const r of j.rides) { n++; expect(r.train.source).not.toMatch(/2017/); }
    expect(n).toBeGreaterThan(100);
  });
  it("backwater boats carry no times, because the only ones found were years old", () => {
    const m = JSON.parse(readFileSync("public/d/move.json", "utf8")); expect(m.boats.filter((b: any) => b.op === "swtd" && b.times)).toEqual([]); expect(m.boats.filter((b: any) => b.op === "water").every((b: any) => b.times.length > 0)).toBe(true);
  });
});
it("says the new number from its first day, and the old one before", () => {
  const net = R.rail.value!, t = net.trains.find((x) => x.no === "16605")!, r = N.renumOf(net, t)!;
  expect([r.old, r.now, r.day]).toEqual(["16605", "16237", "1 January 2027"]);
  expect(N.noAt(net, t, Date.parse("2026-12-31T23:59:00+05:30"))).toBe("16605"); expect(N.noAt(net, t, Date.parse("2027-01-01T00:00:00+05:30"))).toBe("16237");
  expect(N.renumOf(net, net.trains.find((x) => x.no === "16377")!)).toBeNull();
});
it("compares the times with a second source", async () => {
  const s = JSON.parse(readFileSync("public/d/rail/second.json", "utf8")); expect(s["16377"][0]).toBeGreaterThan(5); expect(s["16377"][1]).toEqual({}); expect(Object.keys(s["16604"][1]).length).toBeGreaterThan(3);
});
describe("stays on Kerala Tourism's list", () => {
  it("have a number, a class and a date that has not passed when the list was made", async () => {
    const r = await D.near({ lat: 9.4981, lon: 76.3388 }, { cats: ["homestay", "hotel", "resort"], km: 15, limit: 500, ok: true });
    expect(r.length).toBeGreaterThan(60);
    for (const { spot: s } of r) { expect(s.phone).toMatch(/^[6-9]\d{9}$/); expect(s.ok![1] >= "2026-12-29").toBe(true); expect(s.lat > 9.3 && s.lat < 9.7).toBe(true); }
  });
  it("carry the number printed on that list", () => {
    const list = JSON.parse(readFileSync("content/approved.json", "utf8")).list as { p: string[] }[], known = new Set(list.flatMap((x) => x.p));
    return D.loadPlaces().then((x) => { for (const i of Object.keys(x.raw.ok)) expect(known.has(x.raw.rows[+i][4])).toBe(true); });
  });
});
