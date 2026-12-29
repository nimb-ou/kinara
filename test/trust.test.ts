import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
const ROOT = "http://app/";
vi.stubGlobal("document", { baseURI: ROOT, addEventListener() {}, hidden: false, documentElement: {}, querySelector: () => null });
vi.stubGlobal("location", { hash: "", href: ROOT }); vi.stubGlobal("history", { state: null, replaceState() {}, pushState() {} });
vi.stubGlobal("addEventListener", () => {}); vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {} })); vi.stubGlobal("innerWidth", 393); vi.stubGlobal("innerHeight", 852);
vi.stubGlobal("window", globalThis); vi.stubGlobal("localStorage", { getItem: () => null, setItem() {} });
vi.stubGlobal("fetch", async (u: string) => new Response(readFileSync(`public/${String(u).slice(ROOT.length)}`)));
let R: typeof import("../src/app/rail"), N: typeof import("../src/trains/renum"), D: typeof import("../src/places/data");
beforeAll(async () => { R = await import("../src/app/rail"); N = await import("../src/trains/renum"); D = await import("../src/places/data"); await Promise.all([R.loadRail(), D.loadPlaces()]); }, 30_000);
describe("nothing outdated", () => {
  it("every train is from the December 2026 copy", () => { const net = R.rail.value!; expect(net.trains.length).toBeGreaterThan(4000); expect(net.trains.every((t) => t.source.includes("December 2026"))).toBe(true); });
  it("backwater boats carry no times, because the only ones found were years old", () => {
    const m = JSON.parse(readFileSync("public/d/move.json", "utf8")); expect(m.boats.filter((b: any) => b.op === "swtd" && b.times)).toEqual([]); expect(m.boats.filter((b: any) => b.op === "water").every((b: any) => b.times.length > 0)).toBe(true);
  });
});
it("says the new number from its first day, and the old one before", () => {
  const net = R.rail.value!, t = net.trains.find((x) => x.no === "16605")!, r = N.renumOf(net, t)!;
  expect([r.old, r.now, r.day]).toEqual(["16605", "16237", "1 January 2027"]);
  expect(N.renumOf(net, net.trains.find((x) => x.no === "16377")!)).toBeNull();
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
it("says over a list in Kerala, and on a train of the south, that January's times are not all known", async () => {
  const { SOUTH } = await import("../src/trains/change"), net = R.rail.value!, known = new Set(net.stations.map((s) => s.state));
  for (const s of SOUTH) expect(known.has(s)).toBe(true); // the railway's list writes Keralam
  expect(SOUTH.has(net.stations.find((s) => s.code === "ERS")!.state)).toBe(true); expect(SOUTH.has(net.stations.find((s) => s.code === "SBC")!.state)).toBe(false);
});
