import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const read = (f: string) => JSON.parse(gunzipSync(readFileSync(`public/d/${f}`)).toString());
const d = read("places.json.gz"), t = read("toddy.json.gz"), cat = (r: any[]) => d.cats[r[1]], at = (r: any[]) => [r[2] / 1e5, r[3] / 1e5];
describe("government shops and licensed toddy shops", () => {
  const rows = Object.entries(d.lic as Record<string, [number, string, string]>).map(([i, l]) => ({ r: d.rows[+i], l, i: +i }));
  it("each entry belongs to a shop of its kind", () => { for (const { r, l } of rows) { const list = d.lists[l[0]].id; if (list === "mahe") { expect(["liquor", "bar"], r[0]).toContain(cat(r)); expect(at(r)[0]).toBeCloseTo(11.7, 1); } else expect(cat(r), r[0]).toBe(list.startsWith("toddy") ? "toddy" : list === "ktdc" ? "bar" : "liquor"); } expect(rows.length).toBeGreaterThan(1200); });
  it("in Kerala no liquor shop is left that is on no list", () => {
    // the coast of Kerala between Kasaragod and Thiruvananthapuram, away from Mahe and the borders
    const stray = d.rows.filter((r: any[], i: number) => cat(r) === "liquor" && !d.lic[i] && at(r)[0] > 8.6 && at(r)[0] < 11.6 && at(r)[1] < 76.45 && at(r)[1] > 75.3); expect(stray.map((r: any[]) => r[0])).toEqual([]);
  });
  it("two government shops are not the same one", () => { const g = rows.filter((x) => cat(x.r) === "liquor"); for (const a of g) for (const b of g) if (a.i < b.i) expect(a.l[1] !== b.l[1] || a.l[0] !== b.l[0] || !a.l[1], `${a.r[0]} ${b.r[0]}`).toBe(true); });
  it("the toddy shops without a place are there by name", () => { const n = Object.values(t.names).flatMap((x: any) => Object.values(x).flat()); expect(n.length).toBeGreaterThan(3000); expect(t.rules.length).toBeGreaterThan(8); for (const r of t.rules) expect(r.src).toMatch(/^https:/); });
});
