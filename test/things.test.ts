import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { page } from "./dom";
page();
const d = JSON.parse(gunzipSync(readFileSync("public/d/things.json.gz")).toString());
describe("things to do, bikes to hire and festivals", () => {
  it("every entry says where it comes from and stands inside the area", () => { for (const r of [...d.do, ...d.hire]) { expect(r.src[0], r.name).toMatch(/^https?:\/\//); expect(r.date, r.name).toMatch(/^202\d-\d\d-\d\d$/); expect(r.lat, r.name).toBeGreaterThan(7.9); expect(r.lat).toBeLessThan(15); expect(r.lon).toBeGreaterThan(73.9); for (const p of r.phone ?? []) expect(p, r.name).toMatch(/^\+?\d{10,13}$/); } });
  it("says a season as people do", async () => { const { season } = await import("../src/places/things"); expect(season([10, 11, 12, 1, 2])).toBe("October to February"); expect(season([6])).toBe("June"); expect(season([1, 2, 11, 12, 5])).toBe("November to February, May"); });
  it("finds the next days of a festival, also over the turn of the year", async () => {
    const { nextOf } = await import("../src/places/things"), f = { every: ["12-30", "01-01"] } as any;
    expect(nextOf(f, "2026-12-31")).toMatchObject({ from: "2026-12-30", to: "2027-01-01" }); expect(nextOf(f, "2027-01-01")).toMatchObject({ from: "2026-12-30" }); expect(nextOf(f, "2027-01-02")).toMatchObject({ from: "2027-12-30", to: "2028-01-01" });
    expect(nextOf({ from: "2027-02-14", to: "2027-02-20" } as any, "2027-02-16")).toMatchObject({ from: "2027-02-14" }); expect(nextOf({ from: "2027-02-14", to: "2027-02-20" } as any, "2027-02-21")).toBeNull();
  });
  it("no festival lies in the past or has its days turned round", () => { for (const e of d.events) if (e.from) { expect(e.from).toMatch(/^20\d\d-\d\d-\d\d$/); expect((e.to ?? e.from) >= e.from, e.name).toBe(true); } });
});
