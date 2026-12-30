import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { render } from "preact";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Network } from "../src/core/network";
import type { Spot } from "../src/app/types";
import { El, page } from "./dom";
// faults an outside look found on 30 December 2026, each with the case that showed it
page(); vi.stubGlobal("CSS", { escape: (s: string) => s }); vi.stubGlobal("requestAnimationFrame", (f: () => void) => setTimeout(f, 0)); vi.stubGlobal("cancelAnimationFrame", (t: number) => clearTimeout(t)); Object.assign(document, { fonts: { load: async () => [] } });
// the way by road is worked out in a worker, which a test does not have: here it goes straight
vi.mock("../src/route/ways", async (real) => ({ ...(await real<object>()), findWay: async (a: number[], b: number[]) => ({ points: Array.from({ length: 41 }, (_, k) => [a[0] + ((b[0] - a[0]) * k) / 40, a[1] + ((b[1] - a[1]) * k) / 40]) }) }));
const ist = (s: string) => Date.parse(`${s}:00+05:30`);
let S: typeof import("../src/app/state"), R: typeof import("../src/app/rail"), A: typeof import("../src/places/along"), D: typeof import("../src/places/data"), F: typeof import("../src/places/follow"), X: typeof import("../src/app/data"), M: typeof import("../src/map/map"), Plan: typeof import("../src/trains/plan"), net: Network;
let View: Record<string, () => preact.JSX.Element>;
beforeAll(async () => {
  [S, R, A, D, F, X, M, Plan] = await Promise.all([import("../src/app/state"), import("../src/app/rail"), import("../src/places/along"), import("../src/places/data"), import("../src/places/follow"), import("../src/app/data"), import("../src/map/map"), import("../src/trains/plan")]);
  const [T, V, P, G, B, Q] = await Promise.all([import("../src/trains"), import("../src/places/discover"), import("../src/places"), import("../src/guide"), import("../src/more"), import("../src/trip/planview")]);
  View = { trains: T.TrainsView, train: T.TrainView, riding: T.RidingView, discover: V.DiscoverView, find: P.FindView, place: P.PlaceView, town: G.TownView, boats: B.MovesView, plan: Q.PlanView };
  const [g, i, t, p] = await Promise.all([import("../src/guide/data"), import("../src/places/sights"), import("../src/places/things"), import("../src/places/photos")]); await Promise.all([R.loadRail(), g.loadGuide(), i.loadSights(), t.loadThings(), p.loadPhotos(), D.loadPlaces()]); net = R.rail.value!;
}, 30_000);
afterEach(() => { S.here.value = null; S.now.value = ist("2026-12-30T10:00"); vi.restoreAllMocks(); });
const at = (p: { lat: number; lon: number } | null) => { S.here.value = p && { ...p, t: Date.now(), acc: 8, alt: null, speed: null, course: null }; };
const see = (path: string) => { const r = new El("div"); S.go(path); const V = View[S.route.value.parts[0]]; render(<V />, r as unknown as Element); return r; };
const until = (f: () => boolean, r?: El) => vi.waitFor(() => { if (!f()) throw new Error(r?.text.slice(0, 300) ?? "not yet"); }, { timeout: 6000, interval: 15 });
const st = (c: string) => net.stations.find((s) => s.code === c)!, i = (c: string) => st(c).i, clock = (m: number) => `${String(Math.floor((m % 1440) / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const ALLP = { lat: 9.4847, lon: 76.3222 }, KYJ = { lat: 9.1744, lon: 76.501 }, KANNUR = { lat: 11.8689, lon: 75.3555 };

describe("the last train of the day", () => {
  it("is timed at the station you asked for, not at a later one of the same city", () => {
    const day = 3, go = Plan.lastDirect(net, i("SBC"), i("ERS"), day, true)!, back = Plan.lastDirect(net, i("ERS"), i("SBC"), day, true)!; // Thursday
    expect([go.train.no, net.stations[go.train.st[go.from]].code, clock(go.dep)]).toEqual(["16526", "SBC", "20:10"]); expect([back.train.no, net.stations[back.train.st[back.to]].code, clock(back.arr)]).toEqual(["16316", "SBC", "08:20"]);
  });
  it("never names another station of the city when the train also stops where you are", () => {
    for (const [a, b] of [["SBC", "ERS"], ["SBC", "CAN"], ["SBC", "QLN"], ["ERS", "SBC"], ["ERS", "KTYM"], ["TVC", "ERS"], ["ERN", "SBC"], ["CAN", "SBC"], ["YPR", "CAN"], ["MAS", "ERS"]]) for (let d = 0; d < 7; d++) for (const open of [true, false]) {
      const l = Plan.lastDirect(net, i(a), i(b), d, open); if (!l) continue; const codes = [...l.train.st].map((s) => net.stations[s].code), own = codes.indexOf(a), end = codes.indexOf(b);
      if (own >= 0 && l.train.dep[own] >= 0 && own < l.to) expect(codes[l.from], `${a} ${b} ${l.train.no}`).toBe(a); if (end > l.from && l.train.arr[end] >= 0) expect(codes[l.to], `${a} ${b} ${l.train.no}`).toBe(b);
    }
  });
  it("says the other station beside it when the train does not stop at yours", () => { S.now.value = ist("2026-12-30T11:00"); const l = see("trains/go/SBC/ERS").all("rly-lasts")[0].text; expect(l).toMatch(/^Last direct train 20:10 there at \d\d:\d\d Thu/); expect(l).not.toContain("Krishnarajapuram"); });
});
describe("on the train", () => {
  it("what is coming up survives every halt, and never sends you to a stop you have left", async () => {
    const { Ahead } = await import("../src/places/ahead"), t = net.trains.find((x) => x.no === "16605")!, codes = [...t.st].map((s) => net.stations[s].code), a = codes.indexOf("ALLP"), z = codes.indexOf("QLN"), root = new El("div"), left = (j: number) => new Set(codes.slice(0, j));
    for (let j = a; j <= z; j++) for (const wait of [false, true]) { // at once, and when the new list is there
      expect(() => render(<Ahead net={net} t={t} from={j} at={wait ? 1 : 0} eta={(c) => (codes.indexOf(c) >= j ? { t: "18:00", mins: 9 } : null)} />, root as unknown as Element)).not.toThrow();
      if (j === a) await until(() => root.all("row").length > 0, root); else if (wait) await new Promise((r) => setTimeout(r, 30)); expect(root.text, codes[j]).not.toContain("Nearest stop"); expect(left(j).has("")).toBe(false);
    }
  });
});
describe("Discover", () => {
  const cards = (r: El) => r.all("pcard").map((x) => x.text);
  it("opens around you, wherever Eat or a place left the map", async () => {
    const box = vi.spyOn(M.map, "box", "get").mockReturnValue([9.4842, 76.3216, 9.4852, 76.3228]); M.mapReady.value = true;
    try { at(ALLP); const r = see("discover"); await until(() => cards(r).length > 5, r); expect(cards(r).join()).toContain("Alappuzha Beach"); render(null, r as unknown as Element); } finally { box.mockRestore(); M.mapReady.value = false; }
  });
  it("comes along when you travel, and keeps the list while you look at a place", async () => {
    at(ALLP); const r = see("discover"); await until(() => cards(r).length > 5, r); const was = cards(r)[0]; render(null, r as unknown as Element);
    at({ ...ALLP, lat: ALLP.lat + 0.005 }); const same = see("discover"); expect(cards(same).length).toBeGreaterThan(5); expect(cards(same)[0].slice(0, 14)).toBe(was.slice(0, 14)); render(null, same as unknown as Element);
    at(KANNUR); const far = see("discover"); await until(() => cards(far).length > 5, far); expect(far.text).not.toMatch(/\d{3} km away/); expect(cards(far).join()).toMatch(/Payyambalam|St\. Angelo/i);
    at(ALLP); await until(() => /Alappuzha Beach/.test(cards(far).join()), far); expect(far.text).not.toMatch(/\d{3} km away/); render(null, far as unknown as Element); // while it is open
  });
  it("shows the town it was opened from, with the distances from there when you are far away", async () => {
    at({ lat: 12.9767, lon: 77.5713 }); const { aroundPath } = await import("../src/app/types"), r = see(aroundPath(KANNUR, "Kannur")); await until(() => cards(r).length > 5, r); expect(cards(r)[0]).toMatch(/\d k?m from Kannur$/); expect(r.text).not.toMatch(/\d{3} km away/); render(null, r as unknown as Element);
  });
  it("says that a part is missing when a file did not load, and looks again on request", async () => {
    at(ALLP); X.failed.value = { photos: "503" }; const r = see("discover"); await until(() => cards(r).length > 5 && r.text.includes("A part of the list did not load"), r); r.tap("Try again"); await until(() => cards(r).length > 5 && !r.text.includes("did not load"), r); render(null, r as unknown as Element);
    X.failed.value = { sights: "503" }; const l = see("discover/rail/ALLP/QLN"); await until(() => cards(l).length > 5, l); expect(l.text).toContain("A part of the list did not load"); l.tap("Try again"); await until(() => cards(l).length > 5 && !l.text.includes("did not load"), l); render(null, l as unknown as Element);
  });
  it("does not look for the line for ever when its file failed", async () => {
    X.failed.value = { trains: "503" }; const r = see("discover/rail/TVC/ERS"); await until(() => r.text.includes("This line did not load"), r); r.tap("Try again"); await until(() => cards(r).length > 5, r); X.failed.value = {}; render(null, r as unknown as Element);
  });
  it("moves the keyboard to the first of the new places", async () => { El.focused = null; const r = see("discover/rail/ALLP/QLN"); await until(() => cards(r).length > 5, r); const had = new Set(r.querySelectorAll("").map((c) => c.at["data-k"])); r.tap("more near Alappuzha"); await until(() => El.focused !== null); const k = (El.focused as unknown as El).at["data-k"]; expect(k).toBeTruthy(); expect(had.has(k)).toBe(false); render(null, r as unknown as Element); });
  it("speaks of dry days on a line that only begins outside Kerala", async () => { S.now.value = ist("2026-12-30T10:00"); const r = see("discover/rail/MAQ/CLT?show=drink"); await until(() => cards(r).length > 3, r); expect(r.text).toMatch(/dry day/i); render(null, r as unknown as Element); });
  it("does not call a straight line a road, and sends you to the bigger station when a bus is needed anyway", async () => {
    const r = see("discover/rail/ALLP/QLN?show=beach"); await until(() => cards(r).length > 3, r); const far = cards(r).filter((c) => /in a straight line, more by road/.test(c)); expect(far.length).toBeGreaterThan(0); expect(r.text).not.toMatch(/km from the station, by road/); render(null, r as unknown as Element);
    const n = (name: string, lat: number, halts: number) => ({ name, code: name, lat, lon: 76.6, at: 0, halts }), nodes = [n("HALT", 9, 6), n("TOWN", 9.01, 90)]; expect(A.stopFor(nodes, { lat: 8.92, lon: 76.6 }, { at: 0, off: 1 }).node).toBe(1); expect(A.stopFor(nodes, { lat: 8.98, lon: 76.6 }, { at: 0, off: 1 }).node).toBe(0); // on foot the nearest
  });
});
describe("a road", () => {
  const go = (km: number) => A.stretches([{ lat: 9, lon: 76.6 }, { lat: 9 + km / 111.2, lon: 76.6 }], 3);
  it("is cut into pieces that have a length, and each place lies in its own", () => {
    for (const km of [0.4, 4.4, 14.9, 25.45, 61, 124.4, 201]) { const f = go(km), n = f.nodes.map((x) => x.name.match(/\d+/g)!.map(Number)); for (const [a, b] of n) expect(b, `${km}: ${a} to ${b}`).toBeGreaterThan(a); expect(n.at(-1)![1]).toBeGreaterThanOrEqual(Math.round(km)); for (let k = 0; k < km; k += 0.7) { const [a, b] = n[A.stopFor(f.nodes, f.way.point(k), { at: k, off: 0 }).node]; expect(k >= a && k <= b + 0.6, `${k} in ${a} to ${b}`).toBe(true); } }
  });
  it("speaks of the sea only beside the sea, and tells its start from its end", async () => {
    const words = async (p: string) => { at(null); const r = see(p); await until(() => r.all("pcard").length > 2, r); const t = r.all("pcard").map((c) => c.text); render(null, r as unknown as Element); return t; };
    const lalbagh = await words("discover/road/12.95070,77.58480/Lalbagh?by=walk&from=12.9767,77.5713,Majestic"); expect(lalbagh.join()).not.toMatch(/sea side|land side|inland/); expect(lalbagh.join()).toMatch(/to the (north|south|east|west)/);
    const cherai = await words("discover/road/10.1416,76.1783/Cherai Beach?by=cycle&from=9.97500,76.24210,here"); expect(cherai.join()).toMatch(/\d m from the start/); expect(cherai.filter((c) => c.includes("past the end")).every((c) => !/Fort Kochi|Francis/.test(c))).toBe(true); expect(cherai.join()).toMatch(/on the (sea|land) side/);
  });
});
describe("the law on drinks", () => {
  it("is that of the state one stands in, not of the nearest station", async () => {
    const { stateAt } = await import("../src/places/drinks"), is: [string, number, number, string][] = [["Munnar", 10.0889, 77.0595, "Kerala"], ["Kumily", 9.6036, 77.1652, "Kerala"], ["Adimali", 10.0139, 76.9572, "Kerala"], ["Kattappana", 9.7545, 77.1153, "Kerala"], ["Nedumkandam", 9.8406, 77.1597, "Kerala"], ["Vagamon", 9.6862, 76.9052, "Kerala"], ["Walayar", 10.843, 76.84, "Kerala"], ["Kasaragod", 12.4996, 74.9869, "Kerala"], ["Azhiyur", 11.686, 75.549, "Kerala"], ["Thalassery", 11.748, 75.489, "Kerala"], ["Cherai beach", 10.1416, 76.1783, "Kerala"], ["Kovalam beach", 8.4004, 76.9787, "Kerala"], ["Mahe", 11.7013, 75.5347, "Mahe"], ["Theni", 10.0104, 77.4768, "Tamil Nadu"], ["Kanyakumari", 8.0883, 77.5385, "Tamil Nadu"], ["Coimbatore", 11.0168, 76.9558, "Tamil Nadu"], ["Bengaluru", 12.9716, 77.5946, "Karnataka"], ["Mangaluru", 12.8698, 74.843, "Karnataka"], ["Gokarna beach", 14.5434, 74.3105, "Karnataka"], ["Puducherry", 11.934, 79.83, "Puducherry"]];
    for (const [n, lat, lon, s] of is) expect(stateAt({ lat, lon }), n).toBe(s);
  });
});
describe("a list of places", () => {
  it("around you stays around you while the page is open", async () => {
    at(ALLP); const r = see("find/stay"); await until(() => r.all("row").length > 8, r); at(KYJ); await until(() => !/Railview Residency/.test(r.text) && r.all("row").length > 3, r); expect(r.text).toContain("Around you"); render(null, r as unknown as Element);
  });
  it("of stays has no shops and no banks in it", () => {
    const p = JSON.parse(gunzipSync(readFileSync("public/d/places.json.gz")).toString()) as { rows: [string, number, number, number][]; cats: string[]; rough: number[] }, rough = new Set(p.rough), stay = new Set(["hotel", "homestay", "hostel", "resort", "houseboat"]);
    const names = p.rows.filter((r) => stay.has(p.cats[r[1]])).map((r) => r[0]); expect(names.length).toBeGreaterThan(9000); expect(names.filter((n) => /make ?up|beauty|hypermarket|electricals|sanitary|\bmobiles\b|textiles|sleep company|jewels adimaly|bank of india|idbi bank/i.test(n))).toEqual([]);
    for (const n of ["Dream Shore Beach Resort", "Cliff House", "Sun Rise Beach Resort"]) { const k = p.rows.findIndex((r) => r[0] === n && Math.abs(r[2] / 1e5 - 8.738) < 0.002); expect(k, n).toBeGreaterThan(0); expect(rough.has(k), n).toBe(true); }
  });
  it("puts the stays with your price first, and says of the others that one has to ask", async () => {
    at({ lat: 8.7379, lon: 76.7163 }); const r = see("find/stay"); await until(() => r.all("row").length > 8, r); const s = r.all("select").at(-1)!; (s.on.change ?? s.on.Change).call(s, { currentTarget: { value: "low" } }); await until(() => r.text.includes("Price not known: call and ask"), r);
    expect(r.all("row")[0].text).toMatch(/Hostel|₹/); expect(r.text).toMatch(/\d at this price, \d+ to ask/); expect(r.all("h2").map((h) => h.text).slice(0, 2)).toEqual(["Under ₹1,200", "Price not known: call and ask"]); (s.on.change ?? s.on.Change).call(s, { currentTarget: { value: "" } }); await until(() => !r.text.includes("to ask"), r); render(null, r as unknown as Element);
  });
});
describe("a place", () => {
  it("says what the town page says about its price and its number", async () => {
    const r = see(`place/8.73811,76.70520/${encodeURIComponent("Zebra Hostels")}`); await until(() => /This number is/.test(r.text), r); expect(r.all("pl-kind")[0].text).toMatch(/Under ₹1,200/); expect(r.text).toMatch(/This number is (from open map listings and not confirmed elsewhere|the same on two separate pages|also on its own website)/); render(null, r as unknown as Element);
  });
});
describe("a town", () => {
  it("gives one distance for one place, and that of its station from you", async () => {
    vi.spyOn(document, "querySelector").mockReturnValue(new El("div") as unknown as Element); at(KANNUR); const r = see("town/kannur"); await until(() => r.all("strip").length > 0 || /Worth a look/.test(r.text), r); await until(() => /away/.test(r.text), r); const board = r.all("rly-nb1")[0].text; expect(board).toMatch(/Kannur/i); expect(board).not.toMatch(/ 5 m$/);
    at(null); await until(() => /from the middle of town/.test(r.text), r); expect(r.all("rly-nb1")[0].text).not.toMatch(/ \d+ k?m$/); render(null, r as unknown as Element);
  });
});
describe("the rest", () => {
  it("the vehicle ferry to Vypin is on the page about boats", async () => { at({ lat: 9.9658, lon: 76.2421 }); const r = see("boats"); await until(() => /Ro-Ro/.test(r.text), r); expect(r.text).toMatch(/Fort Kochi to Vypin, and back.*ask for the times/); expect(r.text).toMatch(/Way to the Fort Kochi jetty/); render(null, r as unknown as Element); });
  it("a phone held sideways still shows the points on its map", () => { for (const h of [393, 320, 852, 700]) for (const bottom of [66, 282, 390, 620]) { const p = M.room({ top: 130, bottom, left: 34, right: 64 }, h); expect(h - p.top - p.bottom, `${h} ${bottom}`).toBeGreaterThanOrEqual(60); expect(p.top).toBeGreaterThanOrEqual(12); if (130 + bottom <= h - 90) expect(p.top + p.bottom).toBe(130 + bottom); } });
  it("a festival of next December carries its year", async () => { vi.spyOn(document, "querySelector").mockReturnValue(new El("div") as unknown as Element); const r = see("town/fort-kochi"); await until(() => /Biennale/.test(r.text), r); expect(r.text).toMatch(/12 Dec 2027/); render(null, r as unknown as Element); });
  it("the plan knows the train between two stops", async () => {
    const P = await import("../src/trip/plans"); P.plans.value = [{ id: "p", name: "Coast", days: [{ id: "d", stops: [{ id: "a", name: "Alappuzha", lat: 9.4981, lon: 76.3388 }, { id: "b", name: "Varkala", lat: 8.7379, lon: 76.7163 }] }] }] as never; const r = see("plan"); await until(() => r.all("tp-train").length > 0, r); expect(r.all("tp-train")[0].text).toMatch(/^Alappuzha to Varkala about [1-3] h.*\d unreserved trains a day$/); r.all("tp-train")[0].press(); expect(S.route.value.path).toBe("trains/go/ALLP/VAK"); render(null, r as unknown as Element);
  });
  it("a station without a guide says what is near it", async () => { const r = see("trains/from/HAD"); await until(() => r.all("rly-near").length > 0, r); expect(r.all("rly-near")[0].text).toMatch(/^Near Haripad .*\d k?m/); r.all("rly-near")[0].press(); expect(decodeURIComponent(S.route.value.path)).toMatch(/^discover\?at=9\.\d+,76\.\d+,Haripad$/); render(null, r as unknown as Element); });
  it("a walk through the villages is not a shop that hires out cycles", async () => { at({ lat: 9.601, lon: 76.299 }); const l = await D.near(S.here.value!, { cats: ["cycle", "scooter"], km: 5, limit: 50 }); expect(l.some((f: { spot: Spot }) => /fishing villages/.test(f.spot.name))).toBe(false); });
  void F;
});
