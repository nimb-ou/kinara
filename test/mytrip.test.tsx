import { render } from "preact";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Network } from "../src/core/network";
import type { Plan, Ride, Stop } from "../src/trip/plan";
import { El, page } from "./dom";
// the iPhone app, as far as the trip needs it: what it was asked to ring
page();
const told = vi.hoisted(() => ({ bells: new Map<string, { at: number; title: string; body: string }>(), alarms: new Map<string, Record<string, number | string>>(), kept: 0 }));
vi.mock("../src/app/native", async (real) => ({ ...(await real<object>()), native: true, ask: async (cmd: string, a: any) => { if (cmd === "remind.set") { told.bells.set(a.id, a); return { ok: true }; } if (cmd === "remind.clear") { told.bells.delete(a.id); return { ok: true }; } if (cmd === "alarm.set") { told.alarms.set(a.id, a); return { ok: true, sound: "alarm" }; } if (cmd === "alarm.clear") { told.alarms.delete(a.id); return { ok: true }; } return null; } }));
vi.mock("../src/route/ways", () => ({ findWay: async (a: number[], b: number[], by: string) => ({ km: 1.2 * Math.hypot((a[0] - b[0]) * 111, (a[1] - b[1]) * 109), mins: 1.2 * Math.hypot((a[0] - b[0]) * 111, (a[1] - b[1]) * 109) * (by === "walk" ? 13 : 2.5), points: [], turns: [] }), roadsPart: { value: null }, path: async () => null }));
const ist = (s: string) => Date.parse(`${s}:00+05:30`), hm = (ms: number) => new Date(ms + 19_800_000).toISOString().slice(5, 16).replace("T", " ");
let P: typeof import("../src/trip/plan"), R: typeof import("../src/trip/ride"), M: typeof import("../src/trip/remind"), L: typeof import("../src/trip/plans"), S: typeof import("../src/app/state"), G: typeof import("../src/trains/riding"), A: typeof import("../src/trip/addto"), T: typeof import("../src/trip"), V: typeof import("../src/trains"), B: typeof import("../src/trip/backup"), net: Network;
beforeAll(async () => {
  const rail = await import("../src/app/rail"); await rail.loadRail(); net = rail.rail.value!;
  [P, R, M, L, S, G, A, T, V, B] = await Promise.all([import("../src/trip/plan"), import("../src/trip/ride"), import("../src/trip/remind"), import("../src/trip/plans"), import("../src/app/state"), import("../src/trains/riding"), import("../src/trip/addto"), import("../src/trip"), import("../src/trains"), import("../src/trip/backup")]); await (await import("../src/guide/data")).loadGuide(); M.startTrip();
}, 60_000);
const clock = async (when: string, ms = 1500) => { vi.setSystemTime(ist(when)); S.now.value = ist(when); await vi.advanceTimersByTimeAsync(ms); };
beforeEach(async () => { vi.useFakeTimers({ shouldAdvanceTime: false }); L.plans.value = []; G.riding.value = null; S.here.value = null; await clock("2026-12-30T21:00"); told.bells.clear(); told.alarms.clear(); });
afterEach(async () => { L.plans.value = []; G.riding.value = null; await vi.advanceTimersByTimeAsync(1500); vi.useRealTimers(); });
const at = (p: Plan) => ({ ...p }), home: Stop = { id: "home1", name: "Aunty", cat: "homestay", lat: 9.6021, lon: 76.2982, bed: { nights: 2 } };
const ride = (no: string, a: string, b: string, iso: string) => { const r = R.rideOf(net, no, a, b, iso); if (typeof r === "string") throw new Error(`${no}: ${r}`); return r; };
const plan = (...days: Plan["days"]): Plan => ({ id: "p", name: "T", at: 1, days });
const draw = (path: string, View: any) => { const r = new El("div"); S.go(path); render(<View />, r as unknown as Element); return r; };

describe("a train of the timetable", () => {
  it("66313 on 31 December, Ernakulam to Mararikulam", () => { const r = ride("66313", "ERS", "MAKM", "2026-12-31"); expect([hm(r.dep), hm(r.arr), r.fromName, r.toName]).toEqual(["12-31 16:00", "12-31 16:53", "Ernakulam Junction", "Mararikulam"]); });
  it("says why there is none", () => { expect(R.rideOf(net, "99999", "ERS", "MAKM", "2026-12-31")).toBe("train"); expect(R.rideOf(net, "66313", "MAKM", "ERS", "2026-12-31")).toBe("stops"); });
  it("a train that does not run every day has days on which it does not run", () => { const t = net.trains.find((x) => x.days && x.days !== 127 && x.dep[0] < 1440 && net.stations[x.st[0]].code !== net.stations[x.st[1]].code)!, [a, b] = [t.st[0], t.st[1]].map((s) => net.stations[s].code), l = Array.from({ length: 7 }, (_, i) => R.rideOf(net, t.no, a, b, R.isoOf(ist("2027-01-04T12:00") + i * 86_400_000))); expect(l).toContain("day"); expect(l.some((x) => typeof x === "object")).toBe(true); });
  it("over midnight: the date is the day you get on", () => { const t = net.trains.find((x) => x.days === 127 && [...x.dep].some((d, j) => j > 0 && j < x.st.length - 1 && d > 1500))!, j = [...t.dep].findIndex((d, i) => i > 0 && d > 1500), r = R.rideOf(net, t.no, net.stations[t.st[j]].code, net.stations[t.st[j + 1]].code, "2027-01-05") as Ride; expect(R.isoOf(r.dep)).toBe("2027-01-05"); });
});
describe("a booking message", () => {
  const code = (c: string) => net.stations.some((s) => s.code === c);
  it("the railway's own", () => expect(R.readTicket("PNR:4512345678,TRN:16341,DOJ:02-01-27,2S,ERS-QLN,DP:15:25,Passenger+0,D1 45,Fare:95", code)).toEqual({ pnr: "4512345678", no: "16341", iso: "2027-01-02", from: "ERS", to: "QLN", coach: "D1", seat: "45" }));
  it("words, and the day of booking beside the day of travel", () => expect(R.readTicket("Booked on 28 Dec 2026. Train 16606 / Ernad Express, 2 Jan 2027, CAN to ERS. PNR 451-2345678", code)).toMatchObject({ no: "16606", iso: "2027-01-02", from: "CAN", to: "ERS", pnr: "4512345678" }));
  it("nothing in an ordinary sentence", () => expect(R.readTicket("See you at the beach at 5, call 9847012345", code)).toEqual({}));
});
describe("a pasted position", () => {
  const near = { lat: 9.6, lon: 76.31 };
  it.each([["https://www.google.com/maps/place/X/@9.5,76.2,17z/data=!3m1!4b1!4m6!3m5!8m2!3d9.6021!4d76.2982", 9.6021, 76.2982], ["https://maps.google.com/?q=9.6021,76.2982", 9.6021, 76.2982], ["9.6021, 76.2982", 9.6021, 76.2982], ["https://www.google.com/maps/@9.6021,76.2982,17z", 9.6021, 76.2982], ["geo:9.6021,76.2982", 9.6021, 76.2982]])("%s", (x, lat, lon) => { const p = R.readPlace(x, null) as { lat: number; lon: number }; expect(p.lat).toBeCloseTo(lat, 4); expect(p.lon).toBeCloseTo(lon, 4); });
  it("plus codes: the whole one, and the short one near the station", () => { const full = R.readPlace("7FG49Q00+", null); expect(full).toBeNull(); const p = R.readPlace("7FG49QCJ+2V", null) as typeof near; expect(p.lat).toBeCloseTo(20.3701, 3); expect(p.lon).toBeCloseTo(2.7822, 3); const s = R.readPlace("9QCJ+2V Somewhere", { lat: 20.6, lon: 2.6 }) as typeof near; expect(s.lat).toBeCloseTo(20.3701, 3); expect(s.lon).toBeCloseTo(2.7822, 3); });
  it("a short link holds none, and says so", () => { expect(R.readPlace("https://maps.app.goo.gl/AbCd123", near)).toBe("short"); expect(R.readPlace("the blue gate", near)).toBeNull(); });
});
describe("the days put themselves in order", () => {
  const train = (): Stop => ({ id: "t1", name: "Train to Mararikulam", ride: ride("66313", "ERS", "MAKM", "2026-12-31") });
  it("a train makes its day, and goes before the stay it leads to", () => { let p = plan({ id: "d", stops: [] }); p = R.put(p, "2026-12-31", home, "x"); p = R.put(p, "2026-12-31", train(), "y"); expect(p.days.map((d) => [d.date, d.stops.map((s) => s.id)])).toEqual([["2026-12-31", ["t1", "home1"]]]); });
  it("days stand by date, times by the clock", () => { let p = R.put(plan({ id: "d", date: "2027-01-02", stops: [] }), "2026-12-31", train(), "a"); p = R.put(p, "2027-01-01", { id: "k", name: "Kayak", at: "07:00" }, "b"); p = R.put(p, "2027-01-01", { id: "e", name: "Early", at: "06:00" }, "c"); expect(p.days.map((d) => d.date)).toEqual(["2026-12-31", "2027-01-01", "2027-01-02"]); expect(p.days[1].stops.map((s) => s.id)).toEqual(["e", "k"]); });
  it("a day begins where you slept, and the way to the stay begins at the station", () => { let p = R.put(plan({ id: "d", stops: [] }), "2026-12-31", train(), "a"); p = R.put(p, "2026-12-31", home, "b"); p = R.put(p, "2027-01-01", { id: "k", name: "Kayak", lat: 9.65, lon: 76.33 }, "c"); const l = P.lay(p); expect(l.map((r) => r.was?.name ?? null)).toEqual([null, "Mararikulam", "Aunty"]); expect(P.bedFor(p, P.isoNo("2027-01-01"))?.id).toBe("home1"); expect(P.bedFor(p, P.isoNo("2027-01-02"))).toBeNull(); });
  it("a train keeps its date when its day gets another one", () => { let p = R.put(plan({ id: "d", stops: [] }), "2026-12-31", train(), "a"); p = R.put(p, "2026-12-31", home, "b"); p = R.keepDates({ ...p, days: p.days.map((d) => ({ ...d, date: "2027-01-01" })) }, () => "n"); expect(p.days.map((d) => [d.date, d.stops.map((s) => s.id)])).toEqual([["2026-12-31", ["t1"]], ["2027-01-01", ["home1"]]]); expect(R.keepDates(p, () => "m")).toBe(p); });
  it("says what cannot work", () => { let p = R.put(plan({ id: "d", stops: [] }), "2026-12-31", train(), "a"); p = R.put(p, "2026-12-31", { id: "x", name: "Boat", at: "16:30", lat: 9.6, lon: 76.3 }, "b"); p = R.put(p, "2026-12-31", { id: "y", name: "Dinner", at: "17:00", lat: 9.7, lon: 76.35 }, "b"); const c = R.clash(p, () => ({ mins: 30 })); expect(c.x).toBe("Begins before the train to Mararikulam is over"); expect(c.y).toContain("Too tight"); expect(c.t1).toBeUndefined(); });
});
describe("on the iPhone everything sets itself", () => {
  const add = async () => { draw("train/66313?from=ERS&to=MAKM&on=2026-12-31", V.TrainView).tap("Add to my trip"); await vi.advanceTimersByTimeAsync(2000); };
  it("one tap: the day, the reminders, the alarm before the station", async () => {
    await add(); expect(L.thePlan()!.days.map((d) => d.date)).toEqual(["2026-12-31"]);
    expect([...told.bells.values()].map((b) => hm(b.at))).toEqual(["12-31 15:00"]); // the evening before is past; the alarm stands in for "soon there"
    expect(told.alarms.get("station")).toMatchObject({ lat: expect.closeTo(9.6, 1), meters: 6000, starts: ist("2026-12-31T16:00") });
    const p = draw("train/66313?from=ERS&to=MAKM&on=2026-12-31", V.TrainView); expect(p.text).toMatch(/In your trip ?, tomorrow/); expect(p.text).toContain("Alarm 6 km before Mararikulam"); expect(p.text).not.toContain("Show where this train is");
  });
  it("added two days before: the evening before, and the alarm only on the last day", async () => {
    await clock("2026-12-29T10:00"); await add(); expect([...told.bells.values()].map((b) => hm(b.at)).sort()).toEqual(["12-30 20:00", "12-31 15:00", "12-31 16:43"]); expect(told.alarms.size).toBe(0);
    await clock("2026-12-30T12:00"); expect(told.alarms.size).toBe(1); expect([...told.bells.keys()].some((k) => k.endsWith("-soon"))).toBe(false);
  });
  it("time to set off is worked out from where you sleep, and the stay gets its way from the station", async () => {
    L.putOn("2026-12-30", { id: "kochi", name: "Fort hostel", lat: 9.985, lon: 76.29, bed: { nights: 1 } }); await add(); L.putOn("2026-12-31", home); await vi.advanceTimersByTimeAsync(2000);
    const l = [...told.bells.values()].sort((a, b) => a.at - b.at); expect(l[0].title).toMatch(/^Time to set off: Ernakulam Junction, \d+ min on foot/); expect(l[0].at).toBeLessThan(ist("2026-12-31T15:40")); expect(l[1].title).toBe("Next: Aunty"); expect(l[1].body).toMatch(/min on foot from Mararikulam/);
  });
  it("out of the trip: reminders and alarm are gone, and Undo brings them back", async () => {
    await add(); const s = A.takenRide("66313", "2026-12-31")!; A.remove(s); await vi.advanceTimersByTimeAsync(2000); expect(told.bells.size + told.alarms.size).toBe(0); expect(G.riding.value).toBeNull();
    S.toastMsg.value!.run!(); await vi.advanceTimersByTimeAsync(2000); expect([told.bells.size, told.alarms.size]).toEqual([1, 1]);
  });
  it("an alarm taken off by hand stays off", async () => { await add(); G.leave(); await clock("2026-12-31T09:00"); expect(told.alarms.size).toBe(0); expect(A.takenRide("66313", "2026-12-31")!.ride.wake).toBe(false); expect([...told.bells.keys()].some((k) => k.endsWith("-soon"))).toBe(false); });
  it("another train you are on is left alone, and yours follows it", async () => { const t = net.trains.filter((x) => x.no === "66313"); G.ride(t, 0, 5, ist("2026-12-31T00:00")); await vi.advanceTimersByTimeAsync(500); L.putOn("2027-01-01", { id: "n1", name: "Train", ride: ride("66313", "ERS", "MAKM", "2027-01-01") }); await clock("2026-12-31T12:00"); expect(G.riding.value!.start).toBe(ist("2026-12-31T00:00")); await clock("2026-12-31T21:00"); await vi.advanceTimersByTimeAsync(1000); expect(G.riding.value?.start).toBe(ist("2027-01-01T00:00")); });
  it("nothing rings for what is done or switched off", async () => { await add(); const s = A.takenRide("66313", "2026-12-31")!; M.patchStop(s.id, (x) => ({ ...x, remind: false })); await vi.advanceTimersByTimeAsync(2000); expect(told.bells.size).toBe(0); expect(told.alarms.size).toBe(1); });
});
describe("the pages", () => {
  it("a pasted ticket fills itself in and is saved", async () => {
    const p = draw("ticket", T.TicketView), box = p.all("textarea")[0]; (box.on.input ?? box.on.Input).call(box, { currentTarget: { value: "PNR:4512345678,TRN:66313,DOJ:31-12-26,ERS-MAKM,D1 45" } }); await vi.advanceTimersByTimeAsync(100);
    expect(p.text).toContain("Read from it: train, date, stations, seat, PNR"); expect(p.text).toMatch(/16:00\s*16:53/); p.tap("Add to my trip"); await vi.advanceTimersByTimeAsync(2000);
    expect(A.takenRide("66313", "2026-12-31")!.ride).toMatchObject({ coach: "D1", seat: "45", pnr: "4512345678" }); expect(S.route.value.parts[0]).toBe("trip"); expect(told.alarms.size).toBe(1);
    const trip = draw("trip", T.TripView).text; expect(trip).toContain("Tomorrow"); expect(trip).toContain("seat D1 45"); expect(trip).toContain("Next: tomorrow 15:00");
  });
  it("the plan shows the way, the missing bed and the ticket", async () => { L.putOn("2026-12-31", { id: "t1", name: "Train to Mararikulam", ride: ride("66313", "ERS", "MAKM", "2026-12-31") }); await vi.advanceTimersByTimeAsync(1000); expect(draw("plan", T.PlanView).text).toContain("No bed for this night yet"); L.putOn("2026-12-31", home); await vi.advanceTimersByTimeAsync(1000); const x = draw("plan", T.PlanView).text; expect(x).not.toContain("No bed"); expect(x).toMatch(/km ?, \d+ min on foot/); expect(x).toContain("66313 from Ernakulam Junction , arrives 16:53"); });
  it("a time of the old timetable says so on a day of the new one, on the page and in the reminder", async () => {
    L.putOn("2027-01-02", { id: "n1", name: "Train to Mararikulam", ride: ride("66313", "ERS", "MAKM", "2027-01-02") }); await clock("2026-12-30T21:01"); expect(M.unsure(ride("66313", "ERS", "MAKM", "2027-01-02"))).toBe(true); expect(M.unsure(ride("66313", "ERS", "MAKM", "2026-12-31"))).toBe(false);
    expect(draw("trip", T.TripView).text).toMatch(/December’s time.*139/); expect(draw("plan", T.PlanView).text).toMatch(/December’s time, it may have moved/); expect([...told.bells.values()].filter((b) => /December’s time/.test(b.body)).length).toBe(2);
    const sure = net.trains.find((t) => t.told?.[0] === 1 && t.days === 127 && t.dep[0] < 1200)!; expect(M.unsure(ride(sure.no, net.stations[sure.st[0]].code, net.stations[sure.st[1]].code, "2027-01-02")), sure.no).toBe(false);
  });
  it("an empty trip says what to do", () => expect(draw("trip", T.TripView).text).toContain("Put a train, a ticket or your stay in here"));
  it("reminders are listed as they will ring", async () => { L.putOn("2027-01-02", { id: "t9", name: "Train", ride: ride("66313", "ERS", "MAKM", "2027-01-02") }); await vi.advanceTimersByTimeAsync(1000); const x = draw("reminders", T.RemindersView).text; expect(x).toContain("20:00"); expect(x).toContain("Tomorrow 16:00: train to Mararikulam"); });
  it("a copy brings all of it back, and drops what is broken", () => {
    const p = at(plan({ id: "day1", date: "2026-12-31", stops: [{ id: "ride1", name: "T", remind: false, ride: { ...ride("66313", "ERS", "MAKM", "2026-12-31"), seat: "45", pnr: "4512345678" } }, { ...home, note: "gate", at: "18:00" }, { id: "bad1", name: "B", ride: { no: 5 } as never, bed: { nights: -1 } }] })); p.id = "plan1";
    const c = B.readCopy(JSON.stringify({ app: "kinara", v: 1, made: 1, things: { plans: [p] }, points: {} }))!, s = c.things.plans[0].days[0].stops; expect(s[0]).toEqual(p.days[0].stops[0]); expect(s[1]).toEqual({ ...home, note: "gate", at: "18:00" }); expect(s[2]).toEqual({ id: "bad1", name: "B" });
  });
});
