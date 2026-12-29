import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
// the app reads its files with fetch; here they come from public/
const ROOT = "http://app/";
vi.stubGlobal("document", { baseURI: ROOT, addEventListener() {}, hidden: false, documentElement: {}, querySelector: () => null });
vi.stubGlobal("location", { hash: "", href: ROOT }); vi.stubGlobal("history", { state: null, replaceState() {}, pushState() {} });
vi.stubGlobal("addEventListener", () => {}); vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {} })); vi.stubGlobal("innerWidth", 393); vi.stubGlobal("innerHeight", 852);
vi.stubGlobal("window", globalThis); vi.stubGlobal("localStorage", { getItem: () => null, setItem() {} });
vi.stubGlobal("fetch", async (u: string) => new Response(readFileSync(`public/${String(u).slice(ROOT.length)}`)));
const at = { lat: 9.601, lon: 76.299 }; // Marari beach
let D: typeof import("../src/places/data"), sun: typeof import("../src/app/sun"), rail: typeof import("../src/app/rail");
beforeAll(async () => { D = await import("../src/places/data"); sun = await import("../src/app/sun"); rail = await import("../src/app/rail"); await Promise.all([rail.loadRail(), D.loadPlaces()]); }, 30_000);

describe("near", () => {
  it("lists stays by distance, inside the circle, of the kinds asked for", async () => {
    const r = await D.near(at, { cats: ["homestay", "hotel"], km: 3, limit: 50 });
    expect(r.length).toBeGreaterThan(15);
    const sure = r.filter((f) => !f.spot.rough);
    expect(r.every((f) => f.km <= 3 && ["homestay", "hotel"].includes(f.spot.cat)) && sure.every((f, i) => !i || f.km >= sure[i - 1].km)).toBe(true);
  });
  it("shows a place once when the guide and the listings both have it, with the guide's text", async () => {
    const r = await D.near(at, { cats: ["homestay", "hotel", "resort"], km: 5, limit: 400 }), told = r.filter((f) => f.spot.text);
    expect(told.length).toBeGreaterThan(3);
    for (const t of told) expect(r.filter((f) => D.plain(f.spot.name) === D.plain(t.spot.name) && Math.abs(f.km - t.km) < 0.3).length).toBe(1);
  });
  it("finds nothing in the open sea", async () => expect(await D.near({ lat: 9.5, lon: 74.5 }, { cats: ["hotel"], km: 10, limit: 5 })).toEqual([]));
});
describe("find", () => {
  const top = async (q: string) => (await D.find(q, at)).slice(0, 4).map((f) => `${f.spot.cat}:${f.spot.name}`);
  it("puts towns and stations first", async () => { expect((await top("varkala"))[0]).toMatch(/^town:Varkala/); expect((await top("mararikulam")).join()).toMatch(/rail:Mararikulam/); });
  it("knows station codes", async () => expect(await top("ALLP")).toContain("rail:Alappuzha"));
  it("understands a pasted position", async () => { const [f] = await D.find("9.6012, 76.2990", at); expect(f.spot).toMatchObject({ cat: "pin", lat: 9.6012, lon: 76.299 }); expect(f.km).toBeLessThan(0.1); });
  it("answers quickly and never with rubbish", async () => { const t = performance.now(); expect(await D.find("zzqqxx", at)).toEqual([]); await D.find("beach resort", at); expect(performance.now() - t).toBeLessThan(900); });
});
it("opens the same place again from its address", async () => {
  for (const f of (await D.near(at, { cats: ["homestay"], km: 3, limit: 12 }))) { const s = await D.lookup(f.spot.lat, f.spot.lon, f.spot.name); expect(s?.name).toBe(f.spot.name); expect(s?.phone).toBe(f.spot.phone); }
});
it("does not put places without an exact position first", async () => { const r = await D.near({ lat: 9.4981, lon: 76.3388 }, { cats: ["hotel", "homestay", "resort"], km: 3, limit: 40 }); expect(r.slice(0, 5).some((f) => f.spot.rough)).toBe(false); expect(r[0].km).toBeLessThan(0.3); });
it("marks places that sit on a town's middle point as approximate", async () => {
  const r = await D.near({ lat: 9.4981, lon: 76.3388 }, { cats: ["restaurant", "cafe", "hotel", "homestay"], km: 1, limit: 300 });
  expect(r.some((f) => f.spot.rough) && r.some((f) => !f.spot.rough)).toBe(true);
});
it("knows when the sun sets", () => {
  const kochi = sun.sun(new Date("2026-12-29T06:00:00Z"), 9.97, 76.24), june = sun.sun(new Date("2026-06-21T20:00:00Z"), 12.97, 77.59);
  expect(sun.clock(kochi.set)).toMatch(/^18:1[2-5]$/); expect(sun.clock(kochi.rise)).toMatch(/^06:(39|4[0-2])$/); expect(sun.clock(june.set)).toMatch(/^18:4[6-9]$/);
});
