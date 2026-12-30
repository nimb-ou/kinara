import { h, render } from "preact";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Network } from "../src/core/network";
import type { P } from "../src/record/meter";
import type { Saved } from "../src/record/words";
import type { Plan, Ride, Stop } from "../src/trip/plan";
import type { Tag } from "../src/trip/tale";
import { El, page } from "./dom";
page();
const ist = (s: string) => Date.parse(`${s}:00+05:30`);
let T: typeof import("../src/trip/tale"), R: typeof import("../src/trip/ride"), A: typeof import("../src/places/along"), net: Network;
beforeAll(async () => { const rail = await import("../src/app/rail"); await rail.loadRail(); net = rail.rail.value!; [T, R, A] = await Promise.all([import("../src/trip/tale"), import("../src/trip/ride"), import("../src/places/along")]); }, 60_000);
const ride = (no: string, a: string, b: string, iso: string): Stop => { const r = R.rideOf(net, no, a, b, iso); if (typeof r === "string") throw new Error(`${no}: ${r}`); return { id: `${no}${iso}`, name: `Train to ${r.toName}`, ride: r }; };
const plan = (...days: [string | undefined, Stop[]][]): Plan => ({ id: "p", name: "My trip", at: 1, days: days.map(([date, stops], i) => ({ id: `d${i}`, date, stops })) });
const track = (kind: Saved["kind"], from: string, mins: number, km: number, id = from): Saved => ({ id, kind, name: "Walk in Mararikulam", started: ist(from), ended: ist(from) + mins * 60_000, km, secs: mins * 60, climb: null });
const src = (now: string, p?: Plan, tracks: Saved[] = []) => ({ plan: p, tracks, spent: [], notes: [], net, now: ist(now) });
const bed = (nights: number): Stop => ({ id: "b", name: "Aunty’s homestay", cat: "homestay", lat: 9.6021, lon: 76.2982, bed: { nights } });

describe("what has happened", () => {
  const p = () => plan(["2026-12-31", [ride("66313", "ERS", "MAKM", "2026-12-31"), bed(2)]]);
  it("a train on the way is no memory yet, one that has arrived is, and so is one you ticked off", () => {
    expect(T.tell(src("2026-12-31T16:30", p()))).toEqual([]);
    const [d] = T.tell(src("2026-12-31T16:54", p())), r = d.rides[0]; expect([d.iso, r.from!.name, r.to!.name, r.km, r.halts.at(-1), r.open]).toEqual(["2026-12-31", "Ernakulam", "Mararikulam", 44, "MAKM", true]); expect(r.line.length).toBeGreaterThan(5);
    const q = p(); q.days[0].stops[0].done = true; expect(T.tell(src("2026-12-31T16:30", q))[0].rides).toHaveLength(1);
  });
  it("a night counts when it is over, and the bed you still sleep in keeps its name to itself", () => {
    const at = (now: string) => T.tell(src(now, p())).map((d) => [d.iso, d.slept?.still]);
    expect(at("2026-12-31T23:30")).toEqual([["2026-12-31", undefined]]); expect(at("2027-01-01T09:00")).toEqual([["2026-12-31", true]]); expect(at("2027-01-02T15:00")).toEqual([["2026-12-31", false], ["2027-01-01", false]]);
  });
  it("a place counts only when ticked, also on a day without a date", () => { const s = (done: boolean): Stop => ({ id: "x", name: "Marari Beach", lat: 9.6, lon: 76.3, done }); expect(T.tell(src("2027-01-05T10:00", plan(["2027-01-01", [s(false)]])))).toEqual([]); expect(T.tell(src("2027-01-05T10:00", plan([undefined, [s(true)]])))[0]).toMatchObject({ iso: "", places: [{ name: "Marari Beach" }] }); });
  it("tracks of the days of the plan belong to it, older ones do not; a train recorded while riding it is not counted twice", () => {
    const l = [track("walk", "2026-12-20T10:00", 30, 2), track("travel", "2026-12-31T16:05", 60, 43), track("walk", "2026-12-31T17:30", 40, 2.04), track("travel", "2026-12-31T19:00", 20, 9)], d = T.tell(src("2026-12-31T22:00", p(), l));
    expect(d.map((x) => [x.iso, x.tracks.map((t) => t.km)])).toEqual([["2026-12-31", [2.04, 9]]]); expect(T.numbers(d, 0).map((b) => `${b.n} ${b.u.join(" ")}`)).toEqual(["44 km by train", "2 km on foot", "9 km travelled", "9 stations on the way"]);
  });
  it("without a plan: the last days with a track, a gap of a day belongs to it", () => { const l = ["2026-12-01", "2026-12-26", "2026-12-28", "2026-12-29"].map((d) => track("walk", `${d}T08:00`, 30, 1)); expect(T.tell(src("2026-12-30T10:00", undefined, l)).map((d) => d.iso)).toEqual(["2026-12-26", "2026-12-28", "2026-12-29"]); });
  it("a night on the train", () => { const d = T.tell(src("2026-12-27T12:00", plan(["2026-12-26", [ride("16526", "SBC", "PGT", "2026-12-26")]])))[0]; expect([d.iso, d.onTrain, d.rides[0].from!.name]).toEqual(["2026-12-26", true, "Bengaluru"]); expect(T.numbers([d], 0).some((b) => b.u[0] === "night")).toBe(true); });
  it("a ticket typed by hand takes its kilometres from a train that goes that way, and has none when no train does", () => {
    const own = (to: string): Stop => ({ id: "o", name: "", ride: { no: "99999", name: "", from: "ERS", to, fromName: "Ernakulam Junction", toName: "X", dep: ist("2026-12-31T16:00"), arr: ist("2026-12-31T17:00"), a: { lat: 9.97, lon: 76.29 }, b: { lat: 9.6, lon: 76.31 }, own: true } as Ride });
    const [a, b] = ["MAKM", "NOPE"].map((to) => T.wentBy(net, own(to))); expect(a.km).toBeGreaterThan(40); expect(a.km).toBeLessThan(46); expect(b.km).toBeNull(); expect(b.line).toHaveLength(2); expect(T.numbers([{ iso: "x", rides: [b], tracks: [], places: [], slept: null, onTrain: false, rs: 0, notes: [] }], 0)[0]).toEqual({ n: "1", u: ["train", "taken"] });
  });
  it("its name: from where to where, and back", () => { const day = (...s: Stop[]) => T.tell(src("2027-01-05T10:00", plan(["2026-12-31", s]))); expect(T.heading(day(ride("66313", "ERS", "MAKM", "2026-12-31")), () => null)).toBe("Ernakulam to Mararikulam"); expect(T.heading([], () => null)).toBe("My journey"); });
});
describe("a sunset at the sea", () => {
  const stand = (from: string, lat: number, lon: number): P[] => Array.from({ length: 120 }, (_, i) => [ist(from) + i * 10_000, lat, lon, 8, null, 0]);
  it("only with a recording at that minute and at the shore", async () => {
    const shore = await A.loadShore(), on = shore.reduce((a, b) => (Math.abs(b.lat - 8.73) < Math.abs(a.lat - 8.73) ? b : a)), s = T.sunsetOn(stand("2026-12-29T18:05", on.lat, on.lon + 0.002), shore)!;
    expect(new Date(s.t + 19_800_000).toISOString().slice(11, 14)).toBe("18:"); expect(T.sunsetOn(stand("2026-12-29T16:00", on.lat, on.lon), shore)).toBeNull(); expect(T.sunsetOn(stand("2026-12-29T18:05", on.lat, on.lon + 0.03), shore)).toBeNull(); expect(T.sunsetOn([], shore)).toBeNull();
    expect(T.sunsetOn(stand("2026-12-30T18:05", 9.613, 76.2962), shore)).not.toBeNull(); // the shore near Mararikulam is one straight piece of 14 km
  });
});
describe("boards on the picture", () => {
  const room = { x: 0, y: 0, w: 880, h: 800 }, hit = (a: any, b: any) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  it.each([3, 9, 14])("%i stops close together: none on another, all inside", (n) => {
    const tags: Tag[] = Array.from({ length: n }, (_, i) => ({ x: 400 + Math.sin(i) * 60, y: 300 + (i * 380) / n, w: 150 + (i % 3) * 60, h: i % 2 ? 42 : 82, top: i })), put = T.settle(tags, room, []), on = put.filter((b) => b !== null);
    for (const [i, a] of on.entries()) { expect(a.x >= 0 && a.y >= 0 && a.x + a.w <= 880 && a.y + a.h <= 800).toBe(true); for (const b of on.slice(i + 1)) expect(hit(a, b)).toBe(false); }
    expect(on.length).toBeGreaterThanOrEqual(Math.min(n, 8)); expect(put.at(-1)).not.toBeNull();
  });
  it("a board wider than the window is left out", () => expect(T.settle([{ x: 10, y: 10, w: 2000, h: 40, top: 1 }], room, [])).toEqual([null]));
});
describe("the page", () => {
  it("says what will be here, and shows the days once something happened", async () => {
    vi.useFakeTimers(); vi.setSystemTime(ist("2026-12-31T12:00")); const S = await import("../src/app/state"), L = await import("../src/trip/plans"), { StoryView } = await import("../src/trip/story"); S.now.value = Date.now();
    const draw = () => { const r = new El("div"); render(h(StoryView, {}), r as unknown as Element); return r; }; expect(draw().text).toContain("Nothing to tell yet"); expect(draw().text).toContain("Add a train");
    L.plans.value = [plan(["2026-12-31", [ride("66313", "ERS", "MAKM", "2026-12-31"), bed(1)]])]; expect(draw().text).toContain("Your first train arrives on Thu 31 Dec at 16:53");
    vi.setSystemTime(ist("2027-01-01T13:00")); S.now.value = Date.now(); const t = draw().text; expect(t).toContain("16:00 train from Ernakulam Junction to Mararikulam, 44 km in 53 min"); expect(t).toContain("Slept at Aunty’s homestay"); expect(t).not.toContain("With money"); vi.useRealTimers();
  });
});
