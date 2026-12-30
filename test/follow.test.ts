import { beforeAll, describe, expect, it } from "vitest";
import { page } from "./dom";
page();
let R: typeof import("../src/app/rail"), F: typeof import("../src/places/follow"), A: typeof import("../src/places/along"), C: typeof import("../src/places/cats"), D: typeof import("../src/places/data");
beforeAll(async () => { R = await import("../src/app/rail"); F = await import("../src/places/follow"); A = await import("../src/places/along"); C = await import("../src/places/cats"); D = await import("../src/places/data"); const g = await import("../src/guide/data"), s = await import("../src/places/sights"); await Promise.all([R.loadRail(), g.loadGuide(), s.loadSights(), D.loadPlaces()]); }, 60_000);
const SEE = () => C.WORTH;
describe("following a line", () => {
  it("the guides' beaches lie at the shore, not in the town behind it", async () => {
    const { Way } = await import("../src/core/along"), { towns } = await import("../src/guide/data"), w = new Way(await A.loadShore(), 0.5); let n = 0;
    for (const t of towns.value) for (const b of t.beaches ?? []) if (b.lat && b.lon) { n++; expect(`${t.id} ${b.name} ${w.find({ lat: b.lat, lon: b.lon }) ? "at the shore" : "inland"}`).toBe(`${t.id} ${b.name} at the shore`); } expect(n).toBeGreaterThan(12);
  });
  it("the railway from Alappuzha to Kollam, in order, with the station to get off at", async () => {
    const l = F.railLine(R.rail.value!, "ALLP", "QLN")!; expect(l.f.way.len).toBeGreaterThan(75); expect(l.f.way.len).toBeLessThan(95);
    expect(l.f.nodes.map((n) => n.code)).toEqual(expect.arrayContaining(["ALLP", "AMPA", "HAD", "KYJ", "KPY", "QLN"])); expect(l.f.nodes[0].code).toBe("ALLP"); expect(l.f.nodes.at(-1)!.code).toBe("QLN");
    const s = await A.alongLine(l.f, SEE()), by = (n: RegExp) => s.find((x) => n.test(x.spot.name))!; expect(s.length).toBeGreaterThan(40);
    expect(s.every((x, i) => !i || s[i - 1].at <= x.at)).toBe(true); expect(s.every((x) => x.off <= F.REACH.rail)).toBe(true);
    const light = by(/^Alappuzha Lighthouse/); expect(light.spot.cat).toBe("lighthouse"); expect(by(/Valiyazheekkal/).side).toBe(1); expect(by(/Krishnapuram Palace/).side).toBe(-1); expect(light.out).toBe(true); expect(l.f.nodes[light.node].code).toBe("ALLP"); expect(l.f.nodes[by(/Krishnapuram Palace/).node].code).toMatch(/KYJ|OCR/);
    expect(s.filter((x) => /Alappuzha Lighthouse/.test(x.spot.name)).length).toBe(1);
    const g = A.byStop(s, l.f.nodes, 3); expect(g[0].node.code).toBe("ALLP"); for (const x of g) { expect(x.best[0].good).toBe(Math.max(...s.filter((y) => y.node === x.i).map((y) => y.good))); if (x.best.length === 3 && x.more > 20) expect(new Set(x.best.map((y) => y.spot.cat)).size).toBeGreaterThan(1); } // at a station the best comes first, and not three of a kind
    const palace = g.find((x) => x.best.some((b) => b.spot.name.startsWith("Krishnapuram Palace")))!; expect(palace.node.name).toMatch(/Ochira/i); expect(palace.best[0].spot.name).toMatch(/^Krishnapuram Palace/); expect(Math.max(...g.map((x) => x.best.length))).toBeLessThanOrEqual(4); expect(g.reduce((n, x) => n + x.best.length + x.more, 0)).toBe(s.length);
    const back = F.railLine(R.rail.value!, "QLN", "ALLP")!, sb = await A.alongLine(back.f, ["lighthouse"]); expect(sb.find((x) => /Valiyazheekkal/.test(x.spot.name))!.side).toBe(-1); // the sea is on the left going north
  });
  it("the shore between two towns, also northwards", async () => {
    const t = await F.shoreTowns(); expect(t[0].lat).toBeGreaterThan(t.at(-1)!.lat); expect(t.map((x) => x.id)).not.toContain("palakkad"); expect(t.length).toBeGreaterThan(24);
    const a = (await F.coastLine("varkala", "kannur"))!; expect(a.from).toBe("Varkala"); expect(a.f.way.len).toBeGreaterThan(330); expect(a.f.nodes[0].town).toBe("varkala"); expect(a.f.nodes.at(-1)!.town).toBe("kannur");
    const s = await A.alongLine(a.f, ["beach"]); expect(s.length).toBeGreaterThan(60); expect(s.every((x) => x.off < 9)).toBe(true);
  });
});
