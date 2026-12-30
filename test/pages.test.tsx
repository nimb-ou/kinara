import { render } from "preact";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { El, page } from "./dom";
// the train pages as they are drawn, on a set day and time
page();
const ist = (s: string) => Date.parse(`${s}:00+05:30`);
let S: typeof import("../src/app/state"), T: typeof import("../src/trains"), G: typeof import("../src/trains/riding"), R: typeof import("../src/app/rail"), M: typeof import("../src/more");
beforeAll(async () => { S = await import("../src/app/state"); R = await import("../src/app/rail"); T = await import("../src/trains"); G = await import("../src/trains/riding"); M = await import("../src/more"); const g = await import("../src/guide/data"); await Promise.all([R.loadRail(), g.loadGuide()]); }, 30_000);
/** One page at a moment in India. */
function see(path: string, when: string, at?: [number, number]) {
  const root = new El("div"); S.now.value = ist(when); S.here.value = at ? { t: ist(when), lat: at[0], lon: at[1], acc: 10, alt: null, speed: null, course: null } : null;
  S.go(path); const V = { trains: T.TrainsView, train: T.TrainView, riding: T.RidingView, boats: M.MovesView }[S.route.value.parts[0]]!;
  render(<V />, root as unknown as Element);
  return root;
}
const stops = (r: El) => r.all("rly-stop").map((x) => x.text);
const line = (r: El, name: string) => stops(r).find((x) => x.includes(name))!;

describe("a train's page", () => {
  it("puts the right weekday beside stops after midnight", () => {
    const r = see("train/16347?from=TVC&on=2026-12-30", "2026-12-30T10:00"); // a Wednesday
    expect(r.all("rly-run")[0].text).toContain("20:55 11:20 Thu");
    expect(line(r, "Kottayam")).toContain("00:01 Thu"); expect(stops(r).at(-1)).toContain("11:20 Thu"); expect(r.text).not.toContain(" Tue ");
    const w = see("train/16347?from=TVC&on=2026-12-30&wake=1", "2026-12-30T10:00"); expect(line(w, "Kottayam")).toContain("00:01 Thu");
    // two nights, and boarding after midnight
    const g = stops(see("train/12512?from=ALLP&on=2026-12-30", "2026-12-30T08:00")).join(" | "); expect(g).toMatch(/\d Thu .*\d Fri /); expect(g).not.toMatch(/ (Mon|Tue|Wed) /);
  });
  it("goes by the times in force where you stand, not where the train began", () => {
    // 31 December, at Ernakulam Town, 16649 still comes at 13:55 to the old times
    const r = see("train/16649", "2026-12-31T08:00", [9.9921, 76.2882]); expect(r.all("rly-run")[0].text).toMatch(/13:55 .*Today, in 5 h 55/); expect(r.text).toContain("16649");
    const n = see("train/16603", "2026-12-31T23:30", [9.4847, 76.3225]); expect(n.all("rly-run")[0].text).toMatch(/02:58 .*Tomorrow/);
  });
  it("shows the new times when asked for them, also on a night train", () => {
    const r = see("train/16603?from=ALLP", "2026-12-30T10:00"); expect(r.text).toContain("These times hold until 31 December 2026 .");
    r.tap("See the new times"); const n = see(S.route.value.path, "2026-12-30T10:00"); expect(n.text).toContain("16233"); expect(n.text).toContain("new time"); expect(n.text).not.toContain("See the new times");
    n.tap("Wake me up"); expect(S.route.value.path).toContain("new=1"); expect(S.route.value.path).toContain("wake=1");
  });
  it("says which town a stop is for when the town is far from it", () => { const r = see("train/12512?from=ALLP&on=2026-12-30", "2026-12-30T08:00"); expect(line(r, "Aluva")).toMatch(/Cherai, \d+ km away: Long sandy beach/); expect(line(r, "Thrissur")).not.toContain("festival"); });
  it("keeps the day when you choose where to be woken", () => { const r = see("train/16316?from=KPN&on=2027-01-02", "2026-12-30T10:00"); expect(line(r, "Bengaluru Cantonment")).toContain("07:38"); r.tap("Wake me up"); expect(line(see(S.route.value.path, "2026-12-30T10:00"), "Bengaluru Cantonment")).toContain("07:38"); });
  it("does not start a journey at the last stop", () => { const r = see("train/56301?from=QLN", "2026-12-30T10:00"); expect(r.all("rly-run")[0].text).toContain("Alappuzha to Kollam"); });
});
describe("trains from a station", () => {
  const rows = (r: El) => r.all("rly-leave").map((x) => x.text);
  it("opened from a stop after midnight are those of that night", async () => {
    const open = async (r: El) => { r.all("rly-stop").find((x) => x.text.includes("Kozhikode"))!.press(); await new Promise((f) => setTimeout(f, 20)); r.tap("Trains from here"); return S.route.value.path; };
    const r = see("train/16604?from=ERS&on=2026-12-30", "2026-12-30T21:00"); expect(await open(r)).toMatch(/^trains\/from\/CLT\?at=03:\d\d&day=3$/); // Thursday
    G.riding.value = { no: "16604", start: ist("2026-12-30T00:00"), from: -1, to: -1, since: ist("2026-12-30T22:00"), alarm: null, last: null };
    expect(await open(see("riding", "2026-12-30T22:00"))).toMatch(/^trains\/from\/CLT\?at=03:\d\d&day=3$/); G.riding.value = null;
    expect(rows(see("trains/from/CLT?at=03:25&day=3", "2026-12-30T22:00")).join()).not.toContain("was due");
  });
  it("a time that is over for today becomes now, and no train that has gone is offered as a way to go", () => {
    const r = see("trains/from/SBC?at=05:00", "2026-12-30T05:27"); expect(r.all("rly-time")[0].text).toBe("Now"); expect(rows(r)[0]).not.toContain("05:0"); expect(rows(r).join()).not.toContain("was due");
    expect(r.text).toContain("due in the last hour, may still come");
    const f = see("trains/from/SBC?at=05:00&v=far", "2026-12-30T05:27").all("rly-via").map((x) => /leaves (\d\d:\d\d)/.exec(x.text)?.[1]).filter(Boolean) as string[]; expect(f.length).toBeGreaterThan(5); expect(f.every((x) => x >= "05:27")).toBe(true);
  });
  it("looking for later trains never jumps back to today", () => {
    const r = see("trains/go/ALLP/ERS?day=1&at=23:30", "2026-12-30T10:00"); expect(r.text).not.toContain("Look for later trains"); // the last day of the row
    const q = see("trains/go/ALLP/ERS?day=4&at=06:00", "2026-12-30T10:00"); q.tap("Look for later trains"); expect(S.route.value.path).toMatch(/day=4&at=06:/);
  });
  it("names the station when a train leaves from the city's other one", () => {
    const r = see("trains/go/ERS/KTYM?at=07:00&day=4", "2026-12-31T06:00").all("rly-way").map((x) => x.text), at = (t: string) => r.find((x) => x.startsWith(t))!;
    expect(at("08:00")).toMatch(/From Ernakulam Town, 2\.\d km away/); expect(r.filter((x) => !x.includes("Ernakulam Town")).length).toBeGreaterThan(0);
    const far = see("trains/from/ERS?v=far&at=07:00&day=4", "2026-12-31T06:00").all("rly-farr").map((x) => x.text); expect(far.filter((x) => x.includes("from Ernakulam Town")).length).toBeGreaterThan(3); expect(far.some((x) => !x.includes(" from "))).toBe(true);
    // the same train stops at Thiruvananthapuram Central too: its time there counts
    const t = see("trains/from/TVC?v=far&at=06:00&day=3", "2026-12-30T10:00").all("rly-farr").map((x) => x.text).find((x) => x.startsWith("Kanniyakumari") || x.includes("Nagercoil"))!; expect(t).toContain("06:50"); expect(t).not.toContain("from Thiruvananthapuram North");
  });
  it("says when a time is only estimated, and that the others may be December's, wherever such trains stop", () => {
    const v = see("trains/from/VAK?at=07:00&day=4", "2026-12-31T20:20").all("rly-leave").map((x) => x.text).find((x) => x.includes("20630"))!; expect(v).toContain("estimated time");
    // a notice where most are like that, else beside each one; and the ones the railway has published stay clean
    for (const [p, w] of [["trains/from/ALLP?at=07:00&day=4", "2026-12-31T07:50"], ["trains/from/MAQ?at=07:00&day=4", "2026-12-31T07:50"], ["trains/go/MAQ/CLT", "2027-01-01T09:00"], ["trains/from/SBC", "2027-01-01T09:00"], ["trains/from/NDLS?all=1", "2027-01-01T09:00"]]) {
      const r = see(p, w), notice = r.text.includes("December’s times"), rows = [...r.all("rly-leave"), ...r.all("rly-way")].map((x) => x.text); expect(rows.length, p).toBeGreaterThan(2);
      for (const no of ["16243", "16511", "22609"]) { const x = rows.find((y) => y.includes(` ${no} `)); if (x) expect(notice || x.includes("December’s time"), `${p} ${no}`).toBe(true); }
      for (const x of rows) if (x.includes("new time")) expect(x).not.toContain("December’s time");
      if (p.includes("ALLP")) expect(notice).toBe(true); if (p.includes("NDLS")) expect(notice).toBe(false);
    }
    expect(see("trains/from/ALLP", "2026-12-30T09:00").text).not.toMatch(/December’s time/);
  });
  it("opens no list for today from a stop more than a week ahead", async () => {
    const r = see("train/16316?from=KPN&on=2027-01-12", "2026-12-30T10:00"); r.all("rly-stop").find((x) => x.text.includes("Bengaluru Cantonment"))!.press(); await new Promise((f) => setTimeout(f, 20)); r.tap("Trains from here"); expect(S.route.value.path).not.toContain("day=");
  });
  it("calls a train superfast when its new number says so", () => { const r = see("train/20616", "2027-01-04T08:00"); expect(r.text).toContain("20616 · Superfast"); expect(see("train/16351", "2026-12-28T08:00").text).toContain("16351 · Express"); });
  it("offers no special train as a local one, and no train under a number it no longer has", () => {
    const net = R.rail.value!; for (const no of ["06013", "06014", "06596", "05223", "16505", "16506", "17381"]) expect(net.trains.some((t) => t.no === no)).toBe(false);
    expect(net.trains.filter((t) => ["MEMU", "DEMU", "Pass"].includes(t.type) && t.no[0] === "0" && t.km[t.st.length - 1] > 340)).toEqual([]);
    expect(see("train/16506", "2026-12-30T10:00").text).toContain("20686"); expect(see("train/22838", "2026-12-30T10:00").text).toContain("Reserved only");
  });
  it("a Garib Rath gets its other times with its new number, on that day", () => {
    const kottayam = (on: string) => line(see(`train/12201?from=KTYM&on=${on}`, "2026-12-30T10:00"), "Kottayam"); expect(kottayam("2027-01-02")).toContain("16:22"); expect(kottayam("2027-01-05")).toContain("16:07");
  });
});
describe("what a list does not have", () => {
  it("says where local trains are missing, and only there", () => {
    const foot = (p: string) => see(p, "2026-12-30T09:00").all("rly-foot").map((x) => x.text).join(" | ");
    expect(foot("trains/from/NDLS?at=09:30&day=4")).toContain("Few local trains are listed outside Kerala"); expect(foot("trains/from/MAS?at=09:30&day=4")).toContain("Chennai’s suburban");
    expect(foot("trains/from/ALLP?at=09:30&day=4")).not.toMatch(/Few local|suburban/); expect(foot("trains/go/ERS/NDLS?at=09:30&day=4")).toContain("Ask at New Delhi");
  });
});

describe("what you need now comes first", () => {
  it("says until when you can go and come back the same day", () => {
    const l = see("trains/go/ALLP/ERS", "2026-12-30T10:00").all("rly-lasts")[0].text; expect(l).toMatch(/^Last direct train \d\d:\d\d there at \d\d:\d\d Last one back \d\d:\d\d( Thu)? back at \d\d:\d\d$/);
    expect(see("trains/go/ALLP/ERS", "2026-12-30T23:50").all("rly-lasts")[0].text).toContain("has left");
  });
  it("shows the stops before the button for people already aboard, until it is about to leave", () => {
    const early = see("train/16603?from=ALLP&on=2026-12-31", "2026-12-30T10:00").text, late = see("train/16603?from=ALLP&on=2026-12-31", "2026-12-31T02:50").text;
    expect(early).toContain("I’m on it"); expect(early).not.toContain("I’m on this train"); expect(late).toContain("I’m on this train"); expect(late).not.toContain("I’m on it");
  });
});
describe("stays you rang", () => {
  it("are remembered with their answer until ten the next morning, by number and not by name", async () => {
    const C = await import("../src/trip/calls"), house = { name: "Sea View", cat: "homestay", lat: 9.6, lon: 76.3, phone: "9876543210" }, same = { ...house, name: "Seaview Homestay" };
    const t = ist("2026-12-30T18:20"); expect([C.until(t), C.until(ist("2026-12-31T02:00")), C.until(ist("2026-12-31T11:00"))]).toEqual([ist("2026-12-31T10:00"), ist("2026-12-31T10:00"), ist("2027-01-01T10:00")]);
    C.ring(house); const c = C.calledTo(same, Date.now())!; C.note(c, { said: "full" }); expect(C.calledTo(same, Date.now())!.said).toBe("full"); expect(C.calledTo(same, C.until(c.t))).toBeUndefined();
    C.ring({ ...house, cat: "restaurant", phone: "9876500000" }); expect(C.calls.value.length).toBe(1);
    C.ring({ ...house, central: true }); expect(C.calledTo({ ...same, central: true }, Date.now())).toBeUndefined();
    C.ring(house); expect(C.calledTo(house, Date.now())!.said).toBeUndefined();
  });
});
describe("a ride through an update", () => {
  it("keeps its stations when the train has other stops than before", () => {
    const net = R.rail.value!, t = net.trains.find((x) => x.no === "16603")!, j = (c: string) => [...t.st].findIndex((s) => net.stations[s].code === c), k = net.stations.find((s) => s.code === "KYJ")!;
    const old = { no: "16603", start: 0, from: 3, to: 26, since: 0, last: null, alarm: { j: 26, name: k.name, lat: k.lat!, lon: k.lon!, meters: 6000 } };
    const a = G.settle(old, t, net.stations); expect(a.alarm!.j).toBe(j("KYJ")); expect(a.to).toBe(j("KYJ")); expect(a.from).toBe(-1); expect(G.settle(a, t, net.stations)).toBe(a);
    const b = G.settle({ ...old, at: ["ERS", "KYJ"] }, t, net.stations); expect([b.from, b.to]).toEqual([j("ERS"), j("KYJ")]);
    expect(G.settle({ ...old, alarm: null, at: ["XXX", ""], to: -1 }, t, net.stations).from).toBe(-1);
  });
});
describe("a recording without location", () => {
  it("ends again before the first point and says why, instead of counting nothing", async () => {
    let no = (_: object) => {}; vi.stubGlobal("navigator", { userAgent: "iPhone", geolocation: { watchPosition: (_: unknown, b: typeof no) => ((no = b), 5), clearWatch() {} } });
    const rec = await import("../src/record/rec"), { RecordView } = await import("../src/record"), soon = () => new Promise((r) => setTimeout(r, 20));
    S.here.value = null; void rec.start("walk"); await soon(); expect(rec.recording.value?.kind).toBe("walk");
    no({ code: 1 }); await soon(); expect(rec.recording.value).toBeNull();
    const root = new El("div"); render(<RecordView />, root as unknown as Element);
    expect(root.text).toContain("Without it nothing can be recorded"); expect(root.all("recstart")[0].text).toBe("Use GPS");
  });
});

describe("boats, metro and buses", () => {
  it("says when the metro runs, and a change of one day only on that day", async () => {
    const m = async (p: string, w: string) => { see(p, w); await vi.waitFor(() => { if (/Opening/.test(see(p, w).text)) throw new Error("not yet"); }); return see(p, w).text; };
    expect(await m("boats?show=metro", "2027-01-05T10:00")).toMatch(/Running now, every 7 to 9 minutes/); expect(await m("boats?show=metro", "2027-01-05T10:00")).not.toMatch(/Tomorrow|Today ?:/);
    expect(await m("boats?show=metro", "2027-01-03T06:30")).toContain("First train today at 07:30"); // a Sunday
    expect(await m("boats?show=metro", "2026-12-31T12:00")).toMatch(/Today ?: .*01:45/); expect(await m("boats?show=metro", "2027-01-01T01:00")).toMatch(/Tonight ?: /); expect(await m("boats?show=metro", "2027-01-01T09:00")).not.toMatch(/Tonight/);
    expect(await m("boats?show=stands", "2027-01-05T10:00")).toMatch(/No bus times here.*1800 ?599 ?4011/);
  });
});
