import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { render } from "preact";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { El, page } from "./dom";
// following a line, looking around, painted boards and photographs
page(); vi.stubGlobal("CSS", { escape: (s: string) => s }); vi.stubGlobal("requestAnimationFrame", (f: () => void) => setTimeout(f, 0)); vi.stubGlobal("cancelAnimationFrame", (t: number) => clearTimeout(t)); Object.assign(document, { fonts: { load: async () => [] } });
let S: typeof import("../src/app/state"), V: typeof import("../src/places/discover"), D: typeof import("../src/places/data"), P: typeof import("../src/places/photos"), I: typeof import("../src/places/sights"), sign: typeof import("../src/ui/sign");
beforeAll(async () => {
  S = await import("../src/app/state"); V = await import("../src/places/discover"); D = await import("../src/places/data"); P = await import("../src/places/photos"); I = await import("../src/places/sights"); sign = await import("../src/ui/sign");
  const R = await import("../src/app/rail"), G = await import("../src/guide/data"), T = await import("../src/places/things"); await Promise.all([R.loadRail(), G.loadGuide(), I.loadSights(), T.loadThings(), P.loadPhotos(), D.loadPlaces()]);
}, 30_000);
const draw = async (path: string, until: (r: El) => boolean) => { const r = new El("div"); S.go(path); render(<V.DiscoverView />, r as unknown as Element); await vi.waitFor(() => { if (!until(r)) throw new Error(r.text.slice(0, 200)); }, { timeout: 8000, interval: 30 }); return r; };
const cards = (r: El) => r.all("pcard");

describe("following a line", () => {
  it("heads each group with the station to get off at, in the order of the ride", async () => {
    const r = await draw("discover/rail/ALLP/QLN", (r) => cards(r).length > 8), at = r.all("stn").map((x) => x.text);
    expect(at[0]).toMatch(/ALAPPUZHA$/); const i = (n: string) => at.findIndex((x) => x.includes(n)); expect(i("AMBALAPPUZHA")).toBeGreaterThan(0); expect(i("KAYAMKULAM")).toBeGreaterThan(i("AMBALAPPUZHA")); expect(i("KOLLAM")).toBeGreaterThan(i("KAYAMKULAM"));
    expect(at[0]).toContain("Before you leave"); // where one gets on
    for (const c of cards(r)) expect(c.text).toMatch(/\d (k?m) from the station|exact spot not known/); // how far from the board above it, not from the start of the line
    expect(r.text).toContain("Further off, by road from"); const next = r.all("d-next"); expect(next.length).toBe(at.length - 1); expect(next.some((x) => /Next train\s+\d\d:\d\d.*from\s+Alappuzha\s*,\s*there\s+\d\d:\d\d/.test(x.text))).toBe(true);
    expect(cards(r).filter((c) => /Aravuk/.test(c.text)).length).toBe(1); // one temple under two spellings
  });
  it("shows the whole line at the top of the list, one stop further down, and the whole line again for another kind", async () => {
    const M = await import("../src/map/map"), T = await import("../src/app/sheet"), on: Record<string, () => void> = {}, box = Object.assign(new El("div"), { querySelectorAll: () => [], addEventListener: (t: string, f: () => void) => { on[t] = f; }, removeEventListener() {}, scrollTop: 0 });
    const q = vi.spyOn(document, "querySelector").mockReturnValue(box as unknown as Element), fit = vi.spyOn(M.map, "fit").mockImplementation(() => {}), last = () => fit.mock.calls.at(-1)?.[0].length ?? 0;
    try {
      await draw("discover/rail/ALLP/QLN", (r) => cards(r).length > 8); T.sheetAt.value = "full"; await vi.waitFor(() => on.scroll(), { timeout: 3000 }); await vi.waitFor(() => expect(last()).toBe(2), { timeout: 3000 });
      T.sheetAt.value = "peek"; S.go("discover/rail/ALLP/QLN?show=drink", true); await vi.waitFor(() => expect(last()).toBeGreaterThan(5), { timeout: 3000 });
    } finally { q.mockRestore(); fit.mockRestore(); T.sheetAt.value = "half"; }
  });
  it("shows only what is asked for, and says so when there is nothing", async () => {
    const r = await draw("discover/rail/ALLP/QLN?show=drink", (r) => cards(r).length > 3); expect(r.text).toContain("For a drink, get off at"); expect(cards(r).every((c) => /BAR|BEVCO|WINES|BEER|CONSUMER|കള്ള്/.test(c.text))).toBe(true);
    const none = await draw("discover/rail/ALLP/XXX", (r) => r.text.includes("Choose another line")); expect(none.text).toContain("No trains run between these two stations");
  });
  it("shows more of one station on request, and opens the place that is tapped", async () => {
    const r = await draw("discover/rail/ALLP/QLN", (r) => cards(r).length > 8), n = cards(r).length; r.tap("more near Alappuzha"); await vi.waitFor(() => expect(cards(r).length).toBeGreaterThan(n + 5));
    cards(r)[0].press(); expect(S.route.value.parts[0]).toBe("place");
  });
  it("lets you choose a line, also along the shore", async () => { const r = await draw("discover/pick", (r) => r.text.includes("Show what lies along it")); r.tap("Shore"); await vi.waitFor(() => expect(r.all("select").length).toBe(2)); });
});
describe("boards", () => {
  it("say what stands on the real ones", () => {
    const w = (s: object) => sign.paintOf(s as never); expect(w({ cat: "toddy" })).toMatchObject({ w: "കള്ള്", ml: true }); expect(w({ cat: "liquor", lic: { list: "bevco" } }).w).toBe("Bevco"); expect(w({ cat: "liquor", lic: { list: "tasmac" } }).w).toBe("Tasmac"); expect(w({ cat: "sight", word: "Palace" }).w).toBe("Palace");
    const places = JSON.parse(gunzipSync(readFileSync("public/d/places.json.gz")).toString()) as { lists: { id: string }[] }; for (const l of places.lists.filter((l) => !l.id.startsWith("toddy") && l.id !== "mahe")) expect(["Bevco", "Consumer fed", "Tasmac", "Beer"], l.id).toContain(w({ cat: "liquor", lic: { list: l.id } }).w);
  });
});
describe("photographs", () => {
  it("come from Wikimedia in a width it serves, each with a name and a licence", () => {
    const l = I.sights.value.map((s) => P.photoOf(s.id)).filter((p) => p !== null); expect(l.length).toBeGreaterThan(1300);
    for (const p of l) { expect(p.list).toMatch(/^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/thumb\/([0-9a-f])\/\1[0-9a-f]\/[^/ ]+\/500px-[^/ ]+$/); expect(p.large).toMatch(/\/(500|960)px-/); expect(p.lic).toMatch(/^(CC BY|CC0|Public domain)/); expect(p.by.length, p.page).toBeGreaterThan(1); expect(p.by).not.toMatch(/uploader was|machine-readable|If you would/); }
  });
  it("shorten very long names as Commons does", () => { const l = I.sights.value.map((s) => P.photoOf(s.id)!).filter((p) => p?.list.includes("px-thumbnail.")); expect(l.length).toBe(1); expect(l[0].list).toMatch(/\/500px-thumbnail\.jpg$/); });
});
describe("one place is one place", () => {
  const list = (n: RegExp) => D.told.value.list.filter((s) => n.test(s.name));
  it("a beach is not the pier, nor the café with its name", () => {
    const b = list(/^Alappuzha Beach$/); expect(b.length).toBe(1); expect(b[0].cat).toBe("beach"); expect(b[0].word).not.toBe("Pier"); expect(list(/^Alappuzha Beach pier$/).length).toBe(1);
    expect(list(/^Marari Beach$/)[0].cat).toBe("beach"); expect(list(/^Marari Beach Hut/)[0].id).toBeUndefined(); expect(list(/^Cherai Beach$/)[0].cat).toBe("beach"); expect(list(/^Mangrove Aquaventures$/)[0].cat).toBe("kayak");
  });
  it("the great temples stand there once, where they are", async () => {
    const all = await D.collect(["temple"], [8, 76, 10, 77.5], () => true), at = (n: RegExp) => all.filter((s) => n.test(s.name)); // guide, sights and the map name them differently
    const p = at(/^(Sree )?Padmanabhaswamy Temple$/).filter((s) => Math.abs(s.lat - 8.4828) < 0.02), o = at(/^Oachira/); expect(p.map((s) => [s.lat, s.lon])).toEqual([[8.48275, 76.94388]]); expect(o.length).toBe(1); expect(o[0].lat).toBeCloseTo(9.1358, 3);
  });
  it("worth a stop is only what somebody wrote about or photographed, or a beach, fort, lighthouse, museum or waterfall", async () => {
    const r = await draw("discover/rail/ALLP/QLN", (r) => cards(r).length > 8), names = cards(r).map((c) => c.text); expect(names.some((t) => /Aryattuparambu|Vyakulamatha/.test(t))).toBe(false); expect(names.some((t) => /Ambalappuzha Sree Krishna Swamy Temple/.test(t))).toBe(true);
    const see = await draw("discover/rail/ALLP/QLN?show=see", (r) => cards(r).length > 8); expect(cards(see).length).toBeGreaterThan(20); // all of them are still under Sights
  });
  it("two names for one temple or beach are joined", () => { expect(list(/^Guruvayur.*Temple$/).length).toBe(1); expect(list(/^Muzhappilangad.*Beach$/i).length).toBe(1); expect(list(/Mahadeva Temple$/i).filter((s) => s.name.startsWith("Mararikulam")).length).toBe(1); expect(list(/^Mattancherry Palace$/)[0].word).not.toBe("Murals"); });
  it("what nobody could confirm says so", () => { const s = list(/^Amphibianz/); expect(s[0].doubt).toBe(true); expect(list(/^Kayak Adventure/)[0].doubt).toBeUndefined(); });
});
