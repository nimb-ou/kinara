import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Town } from "../src/guide/data";
import { answers, onStrip, said, search, strip, wants } from "../src/guide/logic";
import { compare, cuts, keyOf, pickBig, PIECE, type FileList } from "../src/trip/files";
import { byDay, byKind, csv, onDay, press, rupees, total, type Spend } from "../src/trip/money";
import { dropStop, lay, moveTo, nextStop, pathKm, planText, rough, shortest, step, type Plan, type Stop } from "../src/trip/plan";
// @ts-ignore a plain script
import { writeFiles } from "../scripts/files.mjs";

const s = (id: string, lat?: number, lon?: number): Stop => ({ id, name: id.toUpperCase(), lat, lon });
const plan = (...days: Stop[][]): Plan => ({ id: "p", name: "South", at: 0, days: days.map((stops, i) => ({ id: `d${i}`, stops })) });
const ids = (p: Plan) => p.days.map((d) => d.stops.map((x) => x.id).join(""));

describe("plan", () => {
  const p = plan([s("a"), s("b"), s("c")], [s("d")], []);
  it("moves a stop by steps, over the edge of a day, and stops at the ends", () => {
    expect(ids(step(p, "b", -1))).toEqual(["bac", "d", ""]);
    expect(ids(step(p, "b", 1))).toEqual(["acb", "d", ""]);
    expect(ids(step(p, "c", 1))).toEqual(["ab", "cd", ""]);
    expect(ids(step(p, "d", -1))).toEqual(["abcd", "", ""]);
    expect(step(p, "a", -1)).toBe(p);
    expect(step(p, "nobody", 1)).toBe(p);
  });
  it("drops a dragged stop anywhere, counting places without itself", () => {
    expect(ids(moveTo(p, "a", 0, 2))).toEqual(["bca", "d", ""]);
    expect(ids(moveTo(p, "a", 0, 0))).toEqual(["abc", "d", ""]);
    expect(ids(moveTo(p, "a", 2, 9))).toEqual(["bc", "d", "a"]);
    expect(moveTo(p, "a", 7, 0)).toBe(p);
    expect(ids(dropStop(p, "b"))).toEqual(["ac", "d", ""]);
  });
  it("numbers through the days and measures from the last stop that has a position", () => {
    const l = lay(plan([s("a", 9, 76), s("note")], [s("b", 10, 76)]));
    expect(l.map((x) => x.n)).toEqual([1, 2, 3]);
    expect(l[1].km).toBeNull();
    expect(l[2].km).toBeCloseTo(111.2, 0);
  });
  it("finds the shortest order, keeps the start, and keeps notes behind their stop", () => {
    const got = shortest([s("a", 10, 76), s("c", 8, 76), s("n"), s("b", 9, 76), s("d", 7, 76)]);
    expect(got.map((x) => x.id).join("")).toBe("abcnd");
    const two = [s("a", 1, 1), s("b", 2, 2)];
    expect(shortest(two)).toBe(two);
    expect(shortest(got)).toBe(got);
  });
  it("is as good as trying every order, and never makes a long list worse", () => {
    let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let t = 0; t < 12; t++) {
      const st = Array.from({ length: 6 }, (_, i) => s(`x${i}`, 8 + r() * 4, 75 + r() * 2)), all: Stop[][] = [];
      const perm = (a: Stop[], b: Stop[]) => { if (!b.length) all.push(a); b.forEach((x, i) => perm([...a, x], b.filter((_, j) => j !== i))); };
      perm([st[0]], st.slice(1));
      expect(pathKm(shortest(st) as never)).toBeCloseTo(Math.min(...all.map((a) => pathKm(a as never))), 6);
    }
    const long = Array.from({ length: 24 }, (_, i) => s(`y${i}`, 8 + r() * 4, 75 + r() * 2)), out = shortest(long);
    expect(new Set(out.map((x) => x.id)).size).toBe(24);
    expect(out[0].id).toBe("y0");
    expect(pathKm(out as never)).toBeLessThan(pathKm(long as never));
  });
  it("says what is next, past days left out, and writes itself as text", () => {
    const q = plan([{ ...s("a"), done: true }, s("b")], [s("c", 9.5, 76.3)]);
    expect(nextStop(q, "2027-02-01")?.id).toBe("b");
    q.days[0].date = "2027-01-31";
    expect(nextStop(q, "2027-02-01")?.id).toBe("c");
    expect(nextStop(undefined, "2027-02-01")).toBeNull();
    expect(planText(q, (d) => d, (k) => `${k}`)).toBe("South\n\nDay 1, 2027-01-31\n1. A\n2. B\n\nDay 2\n3. C 9.50000, 76.30000");
  });
  it("walks when close and goes by road when not", () => { expect(rough(1).by).toBe("walk"); expect(rough(50).by).toBe("road"); expect(rough(50).mins).toBeGreaterThan(90); });
});

describe("money", () => {
  const e = (id: string, day: string, rs: number, kind: Spend["kind"], at = 0, note?: string): Spend => ({ id, day, rs, kind, at, note });
  const all = [e("1", "2027-02-01", 120, "food", 1), e("2", "2027-02-02", 800, "stay", 2), e("3", "2027-02-01", 30, "travel", 3, 'bus, "fast"'), e("4", "2027-02-01", 80, "food", 4)];
  it("adds up by day and kind", () => {
    expect(total(all)).toBe(1030);
    expect(onDay(all, "2027-02-01")).toBe(230);
    expect(byDay(all).map((d) => [d.day, d.rs, d.items.map((x) => x.id).join("")])).toEqual([["2027-02-02", 800, "2"], ["2027-02-01", 230, "431"]]);
    expect(byKind(all)).toEqual([{ kind: "stay", rs: 800 }, { kind: "food", rs: 200 }, { kind: "travel", rs: 30 }]);
    expect(byDay([])).toEqual([]);
  });
  it("types amounts", () => { expect(["0", "4", "5", "00", "back"].reduce(press, "")).toBe("450"); expect(press("", "00")).toBe(""); expect(press("1234567", "8")).toBe("1234567"); expect(rupees(123456)).toBe("₹1,23,456"); });
  it("writes a table other apps can read", () => expect(csv(all)).toBe('Date,Rupees,For,Note\r\n2027-02-01,120,Food,\r\n2027-02-01,30,Travel,"bus, ""fast"""\r\n2027-02-01,80,Food,\r\n2027-02-02,800,Stay,\r\n'));
});

describe("offline files", () => {
  const l = (version: string, f: Record<string, [string, number]>): FileList => ({ version, files: Object.fromEntries(Object.entries(f).map(([p, [h, n]]) => [p, { h, n }])) });
  const a = l("1", { "d/map/coast.00": ["aa", 10], "d/map/parts.json": ["bb", 1] }), b = l("2", { "d/map/coast.00": ["cc", 12], "d/map/parts.json": ["bb", 1] });
  const kept = (x: FileList, ...p: string[]) => new Set(p.map((q) => keyOf(q, x.files[q].h)));
  it("knows what is missing", () => {
    expect(compare(a, null, new Set())).toMatchObject({ state: "none", have: 0, total: 11, use: a });
    expect(compare(a, a, kept(a, "d/map/coast.00"))).toMatchObject({ state: "part", have: 10, missing: ["d/map/parts.json"] });
    expect(compare(a, a, kept(a, "d/map/coast.00", "d/map/parts.json")).state).toBe("done");
  });
  it("keeps reading a complete old set until the new one is whole, but never an incomplete one", () => {
    expect(compare(b, a, kept(a, "d/map/coast.00", "d/map/parts.json"))).toMatchObject({ state: "old", use: a, missing: ["d/map/coast.00"], have: 1 });
    expect(compare(b, a, kept(a, "d/map/parts.json"))).toMatchObject({ state: "part", use: b });
  });
  it("a missing photograph never takes the map away", () => {
    const p1 = l("1", { "d/map/coast.00": ["aa", 10], "p/x.avif": ["xx", 3] }), p2 = l("2", { "d/map/coast.00": ["cc", 12], "p/x.avif": ["xx", 3] });
    expect(compare(p1, a, kept(p1, "d/map/coast.00"))).toMatchObject({ state: "pics", use: p1, missing: ["p/x.avif"] });
    expect(compare(p2, p1, kept(p1, "d/map/coast.00"))).toMatchObject({ state: "old", use: p1 });
    expect(compare(p2, p1, kept(p1, "p/x.avif"))).toMatchObject({ state: "part", use: p2 });
  });
  it("cuts large files and picks the big ones", () => {
    expect(cuts(5)).toEqual([[0, 5]]);
    expect(cuts(PIECE)).toHaveLength(1);
    expect(cuts(PIECE * 2 + 3).at(-1)).toEqual([PIECE * 2, PIECE * 2 + 3]);
    expect(Object.keys(pickBig(l("1", { "index.html": ["x", 1], "d/roads.bin.gz": ["y", 2], "d/map/a": ["z", 3], "d/guide.json": ["w", 4] })).files)).toEqual(["d/roads.bin.gz", "d/map/a"]);
  });
  it("files.json lists every file with its hash and size, and the same build gives the same version", () => {
    const dir = mkdtempSync(join(tmpdir(), "kinara-"));
    mkdirSync(join(dir, "d/map"), { recursive: true });
    writeFileSync(join(dir, "index.html"), "hello"); writeFileSync(join(dir, "d/map/coast.00"), "map"); writeFileSync(join(dir, ".DS_Store"), "x");
    writeFileSync(join(dir, "sw.js"), readFileSync("public/sw.js"));
    const one = writeFiles(dir), two = writeFiles(dir), disk = JSON.parse(readFileSync(join(dir, "files.json"), "utf8"));
    expect(disk).toEqual(two); expect(two).toEqual(one);
    expect(Object.keys(one.files).sort()).toEqual(["d/map/coast.00", "index.html", "sw.js"]);
    expect(one.files["index.html"]).toEqual({ h: createHash("sha256").update("hello").digest("hex"), n: 5 });
    const sw = readFileSync(join(dir, "sw.js"));
    expect(sw.toString()).toContain(`const VERSION = "${one.version}";`);
    expect(one.files["sw.js"].h).toBe(createHash("sha256").update(sw).digest("hex"));
    writeFileSync(join(dir, "index.html"), "other");
    expect(writeFiles(dir).version).not.toBe(one.version);
    rmSync(dir, { recursive: true });
  });
});

describe("guide", () => {
  const t = (id: string, lat: number, lon: number, more: Partial<Town> = {}): Town => ({ id, name: id, state: "Kerala", lat, lon, stations: [], tagline: "", about: "", known_for: [], arrive: [], around: [], do: [], eat: [], stay: [], tips: [], src: [], ...more });
  const towns = [t("Varkala", 8.74, 76.72, { do: [{ name: "Soul School", kind: "surf" }] }), t("Kannur", 11.87, 75.37), t("Tirur", 10.77, 75.93), t("Palakkad", 10.79, 76.65), t("Thrissur", 10.53, 76.21, { stay: [{ name: "Café Rooms", band: "low" }] })];
  it("runs north to south and hangs a far inland town at the side", () => {
    const st = strip(towns);
    expect(st.map((x) => x.t.id)).toEqual(["Kannur", "Tirur", "Thrissur", "Palakkad", "Varkala"]);
    expect(st.find((x) => x.t.id === "Palakkad")).toMatchObject({ km: null }); expect(st[3].aside).toBeGreaterThan(40);
    expect(st[0].km).toBeNull();
  });
  it("finds you on the line, or not at all", () => {
    const st = strip(towns);
    expect(onStrip(st, { lat: 10.6, lon: 76.1 })).toMatchObject({ after: 1 });
    expect(onStrip(st, { lat: 8.7, lon: 76.73 })).toMatchObject({ after: 4 });
    expect(onStrip(st, { lat: 11.9, lon: 75.36 })).toMatchObject({ after: -1 });
    expect(onStrip(st, { lat: 28.6, lon: 77.2 })).toBeNull();
    expect(onStrip([], { lat: 1, lon: 1 })).toBeNull();
  });
  it("offers only wishes some town answers, and searches names before texts", () => {
    expect(wants(towns).map((w) => w.id)).toEqual(["surf", "low"]);
    expect(answers(towns[0], "surf")).toEqual(["Soul School"]);
    expect(search(towns, "surf var")[0].item?.name).toBe("Soul School");
    expect(search(towns, "cafe")[0].item?.name).toBe("Café Rooms");
    expect(search(towns, "  ")).toEqual([]);
    expect(said("about INR 2,200 a night")).toBe("about ₹2,200 a night");
  });
});
