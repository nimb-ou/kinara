import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { expect, it } from "vitest";
// the list of places as it is on the phone (pipeline/sane.py): nothing that sends a traveller the wrong way
interface List { cats: string[]; areas: string[]; rows: [string, number, number, number, string, string, number, number, string][]; rough: number[]; ok: Record<string, string[]>; base: number; central: string[]; sane: number }
const d: List = JSON.parse(gunzipSync(readFileSync("public/d/places.json.gz")).toString()), all = d.rows.map((r) => ({ name: r[0], cat: d.cats[r[1]], lat: r[2] / 1e5, lon: r[3] / 1e5, phone: r[4] })), of = (c: string) => all.filter((r) => r.cat === c);
const km = (a: { lat: number; lon: number }, lat: number, lon: number) => Math.hypot((a.lat - lat) * 111.2, (a.lon - lon) * 109.5), names = (l: { name: string }[], re: RegExp) => l.filter((r) => re.test(r.name)).map((r) => r.name);
it("holds together after the cleaning", () => {
  expect(d.sane).toBe(1); expect(d.rows.length).toBeGreaterThan(130_000); expect(d.rows.every((r) => d.cats[r[1]] && (!r[6] || d.areas[r[6]] !== undefined))).toBe(true);
  expect(d.rough.every((i) => i < d.rows.length) && Object.keys(d.ok).every((i) => +i < d.rows.length)).toBe(true); expect(Object.keys(d.ok).length).toBe(1260);
});
it("calls a hospital only what is one", () => {
  expect(names(of("hospital"), /dental|homoe|homeo|\beye\b|veterin|ayurved|physio|skin|fertil|blood bank/i)).toEqual([]);
  for (const [t, lat, lon] of [["Alappuzha", 9.498, 76.339], ["Varkala", 8.735, 76.703], ["Kannur", 11.874, 75.37], ["Kochi", 9.965, 76.243], ["Kozhikode", 11.254, 75.772]] as const) expect(of("hospital").filter((h) => km(h, lat, lon) < 4).length, t).toBeGreaterThan(2);
});
it("sends nobody to a clinic for a kayak, to a student hostel for a bed or inland for a beach", () => {
  expect(names(of("kayak"), /kaya ?kalp|clinic|hotel/i)).toEqual([]); expect(names(of("hostel"), /ladies|working wom|student|college|boys|girls/i).length).toBeLessThan(4);
  expect(of("beach").filter((b) => /shan?k?h?umu[kg]h?am/i.test(b.name) && b.lat > 9)).toEqual([]); expect(of("beach").filter((b) => b.lat > 8.6 && b.lat < 12.9 && b.lon > 76.9 && b.lon < 79)).toEqual([]); expect(names(of("beach"), /police|hotel|resort/i)).toEqual([]);
});
it("marks numbers that belong to a chain, and lists no old Oyo houses under them", () => {
  const by = new Map<string, Set<string>>(); for (const r of all) if (r.phone && ["hotel", "homestay", "resort", "hostel", "houseboat", "camp"].includes(r.cat)) (by.get(r.phone) ?? by.set(r.phone, new Set()).get(r.phone)!).add(r.name);
  expect([...by].filter(([p, n]) => n.size > 12 && !d.central.includes(p)).map(([p]) => p)).toEqual([]); expect(names(all, /^oyo \d{3,}/i)).toEqual([]);
});
