import { render } from "preact";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Network } from "../src/core/network";
import type { Spot } from "../src/app/types";
import { El, page } from "./dom";
// Take me somewhere: every train in it must really run, in that order, with time to walk between
page();
let net: Network, spots: Spot[], E: typeof import("../src/trains/outing"), P: typeof import("../src/trains/plan"), S: typeof import("../src/app/state"), L: typeof import("../src/trip/plans"), V: typeof import("../src/trains/outings"), T: typeof import("../src/trip/tell"), D: typeof import("../src/core/days");
beforeAll(async () => {
  const rail = await import("../src/app/rail"); await rail.loadRail(); net = rail.rail.value!;
  await Promise.all([(await import("../src/guide/data")).loadGuide(), (await import("../src/places/sights")).loadSights(), (await import("../src/places/things")).loadThings(), (await import("../src/places/photos")).loadPhotos()]);
  const { told } = await import("../src/places/data"), { WORTH } = await import("../src/places/cats"), { worthIt } = await import("../src/places/photos"), w = new Set(WORTH);
  spots = told.value.list.filter((s) => w.has(s.cat) && !s.rough && worthIt(s));
  [E, P, S, L, V, T, D] = await Promise.all([import("../src/trains/outing"), import("../src/trains/plan"), import("../src/app/state"), import("../src/trip/plans"), import("../src/trains/outings"), import("../src/trip/tell"), import("../src/core/days")]);
}, 60_000);
const code = (c: string) => net.stations.findIndex((s) => s.code === c), day = (iso: string) => D.dayNo(Date.parse(`${iso}T12:00:00+05:30`));

describe("outings", () => {
  it("there and back on one day, by trains that run, with time for the ways between", () => {
    for (const [from, iso] of [["ERS", "2026-12-31"], ["ALLP", "2026-12-31"], ["CAN", "2027-01-03"], ["TVC", "2027-01-04"], ["SBC", "2027-01-02"], ["MAQ", "2026-12-31"]] as const) for (const mode of ["few", "day"] as const) {
      const d = day(iso), l = E.outings(net, spots, { from: [code(from)], at: d * 1440 + 420, mode, today: false }); expect(l.length, `${from} ${mode}`).toBeGreaterThan(4);
      for (const o of l) {
        const b = o.back!, say = `${from} ${o.spot.name} ${o.go.train.no}`;
        for (const x of [o.go, b, ...(o.last ? [o.last] : [])]) { expect(P.runsOn(x.train, P.startOf(x.train, x.j, x.dep)), say).toBe(true); expect(x.dep % 1440, say).toBe(x.train.dep[x.j] % 1440); expect(x.arr - x.dep, say).toBe(x.train.arr[x.k] - x.train.dep[x.j]); }
        expect(net.stations[o.go.train.st[o.go.j]].code, say).toBe(from); expect(o.go.train.st[o.go.k], say).toBe(o.to); expect(b.train.st[b.j], say).toBe(o.to); expect(net.stations[b.train.st[b.k]].code, say).toBe(from);
        expect(o.here, say).toBe(o.go.arr + o.way.mins); expect(o.leave + o.way.mins, say).toBeLessThanOrEqual(b.dep - 5); expect(o.leave - o.here, say).toBeGreaterThanOrEqual(mode === "few" ? 90 : 210);
        expect(Math.floor(o.go.dep / 1440), say).toBe(d); expect(b.arr, say).toBeLessThanOrEqual(d * 1440 + 1440 + 45); if (o.last) expect(o.last.dep, say).toBeGreaterThan(b.dep);
      }
      expect(new Set(l.map((o) => o.spot)).size).toBe(l.length);
    }
  });
  it("today it starts from now, and a night away has no train back", () => {
    const d = day("2026-12-31"), at = d * 1440 + 13 * 60; for (const o of E.outings(net, spots, { from: [code("ERS")], at, mode: "few", today: true })) { expect(o.go.dep).toBeGreaterThanOrEqual(at); expect(o.go.dep).toBeLessThan(at + 240); }
    const n = E.outings(net, spots, { from: [code("ALLP")], at, mode: "night", today: true }); expect(n.length).toBeGreaterThan(4); for (const o of n) { expect(o.back).toBeUndefined(); expect(o.here).toBeLessThanOrEqual(d * 1440 + 21 * 60); }
  });
  it("the first ones are not all of one kind", () => { const l = E.outings(net, spots, { from: [code("ERS")], at: day("2026-12-31") * 1440 + 420, mode: "few", today: false }).slice(0, 5); expect(new Set(l.map((o) => o.spot.cat)).size).toBeGreaterThan(1); expect(l.some((o) => o.spot.cat === "beach" && o.sunset)).toBe(true); });
});
describe("its page", () => {
  beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }); vi.setSystemTime(Date.parse("2026-12-31T10:00:00+05:30")); S.now.value = Date.now(); L.plans.value = []; });
  afterEach(() => { L.plans.value = []; vi.useRealTimers(); });
  const open = async (path: string) => { const r = new El("div"); S.go(path); render(<V.OutingsView />, r as unknown as Element); for (let i = 0; i < 40 && !/there|Nothing/.test(r.text); i++) await vi.advanceTimersByTimeAsync(50); return r; };
  it("one tap puts train, place and train into the trip, and Undo takes them out", async () => {
    const r = await open("go?from=ERS"); expect(r.text).toContain("From Ernakulam Junction"); r.tap("Add all of it to my trip"); await vi.advanceTimersByTimeAsync(300);
    const s = L.plans.value.flatMap((p) => p.days).flatMap((d) => d.stops); expect(s.map((x) => !!x.ride)).toEqual([true, false, true]); expect(s[0].ride!.from).toBe("ERS"); expect(s[2].ride!.to).toBe("ERS"); expect(s[1].at).toMatch(/^\d\d:\d\d$/); expect(s[2].ride!.dep).toBeGreaterThan(s[0].ride!.arr);
    expect(r.text).toContain("It is in your trip"); S.toastMsg.value!.run!(); expect(L.plans.value).toEqual([]); render(null, r as unknown as Element);
  });
  it("late in the evening it shows tomorrow and says so", async () => { vi.setSystemTime(Date.parse("2026-12-30T22:30:00+05:30")); S.now.value = Date.now(); const r = await open("go?from=ERS"); expect(r.text).toContain("Too late for today. These are for tomorrow."); render(null, r as unknown as Element); });
  it("on a day of the new timetable it warns", async () => { const r = await open("go?from=ERS&day=5"); expect(r.text).toMatch(/From 1 January some trains run at new times/); expect(r.text).toMatch(/December’s times\. They may have moved/); render(null, r as unknown as Element); });
  it("no position and no station: it asks", async () => { const r = new El("div"); S.go("go"); render(<V.OutingsView />, r as unknown as Element); expect(r.text).toContain("From where?"); render(null, r as unknown as Element); });
});
describe("the first screen", () => {
  it("finds the app's own pages by what one wants to do", async () => { const { ownFor } = await import("../src/places"); const f = (q: string) => ownFor(q).map((x) => x[0]); expect(f("expenses")).toEqual(["money"]); expect(f("pnr")).toEqual(["ticket"]); expect(f("sos")).toEqual(["help"]); expect(f("day trip")).toEqual(["go"]); expect(f("ma")).toEqual([]); expect(f("marari beach")).toEqual([]); });
});
describe("tell someone", () => {
  const at = Date.parse("2026-12-31T16:20:00+05:30"), fix = { lat: 9.7, lon: 76.31, acc: 12, t: at - 5000 } as never;
  it("on the way: how late, when there, and where", () => expect(T.tellNow({ no: "66313", to: "Mararikulam", eta: Date.parse("2026-12-31T16:58:00+05:30"), late: 5, next: "Cherthala", seen: true }, fix, at)).toBe("I’m on train 66313, 5 min late. The next stop is Cherthala. I should be at Mararikulam around 16:58. I am here: https://maps.google.com/?q=9.70000,76.31000"));
  it("without GPS it does not claim to know", () => expect(T.tellNow({ no: "66313", to: "Mararikulam", eta: Date.parse("2026-12-31T16:53:00+05:30"), late: 0, next: "Mararikulam", seen: false }, null, at)).toBe("I’m on train 66313. I should be at Mararikulam around 16:53, by the timetable."));
});
