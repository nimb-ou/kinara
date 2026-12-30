import { render } from "preact";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Network } from "../src/core/network";
import { El, page } from "./dom";
// an alarm set the evening before, minute by minute until the train is there
page();
const ist = (s: string) => Date.parse(`${s}:00+05:30`), hm = (ms: number) => new Date(ms + 19_800_000).toISOString().slice(5, 16);
let S: typeof import("../src/app/state"), T: typeof import("../src/trains"), G: typeof import("../src/trains/riding"), net: Network;
beforeAll(async () => { S = await import("../src/app/state"); const R = await import("../src/app/rail"); T = await import("../src/trains"); G = await import("../src/trains/riding"); await Promise.all([R.loadRail(), (await import("../src/guide/data")).loadGuide()]); net = R.rail.value!; });
beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: false }); });
afterEach(() => { G.stopRinging(); vi.advanceTimersByTime(200);  G.riding.value = null; S.here.value = null; vi.useRealTimers(); });
type P = { lat: number; lon: number };
const st = (c: string) => net.stations.find((s) => s.code === c) as unknown as P & { i: number };
const to = (when: string | number, p: P | null = null, speed: number | null = null) => { const t = typeof when === "string" ? ist(when) : when; vi.setSystemTime(t); if (p) S.here.value = { ...p, t, acc: 12, alt: null, speed, course: null }; S.now.value = t; };
const draw = (path: string) => { const r = new El("div"); S.go(path); const V = { train: T.TrainView, riding: T.RidingView, trains: T.TrainsView }[S.route.value.parts[0]]!; render(<V />, r as unknown as Element); return r; };
/** Set the alarm as a person does: on the page of the train, from a tap. */
const set = (path: string, stop: string) => { draw(path).tap("Wake me up"); draw(S.route.value.path).all("rly-stop").find((x) => x.text.includes(stop))!.press(); };
const near = (p: P, km: number): P => ({ lat: p.lat + km / 111.2, lon: p.lon });
/** Every half minute from now until `until`; where the phone is, or null without GPS. Answers when it rang. */
const live = (until: string, where: (t: number) => { p: P; speed?: number } | null) => { for (let t = Date.now(); t <= ist(until); t += 30_000) { const w = where(t); to(t, w?.p ?? null, w?.speed ?? null); const a = G.riding.value?.alarm; if (!G.riding.value) return "left"; if (a?.rang) return hm(a.rang); } return "silent"; };
/** Aboard a run of a train: where its timetable has it, `late` minutes behind. */
const aboard = (no: string, day: string, from: string, late = 0) => {
  const t = net.trains.find((x) => x.no === no)!, start = ist(`${day}T00:00`), a = [...t.st].indexOf(st(from).i);
  return (ms: number) => {
    const m = (ms - start) / 60_000 - late; let j = a; while (j + 1 < t.st.length && t.arr[j + 1] <= m) j++;
    const A = net.stations[t.st[j]] as unknown as P, B = net.stations[t.st[Math.min(j + 1, t.st.length - 1)]] as unknown as P, w = t.arr[Math.min(j + 1, t.st.length - 1)] - t.dep[j], f = m <= t.dep[j] || !w ? 0 : (m - t.dep[j]) / w;
    return { p: { lat: A.lat + (B.lat - A.lat) * f, lon: A.lon + (B.lon - A.lon) * f }, speed: f ? 16 : 0 };
  };
};

describe("an alarm set the evening before", () => {
  // 16605: Alappuzha 17:48, Kollam 19:35
  for (const at of ["18:30", "21:40", "23:00"]) for (const gps of [true, false]) it(`at ${at} ${gps ? "with" : "without"} GPS rings for tomorrow's train, not before`, () => {
    const home = gps ? near(st("ALLP"), 0.4) : null; to(`2026-12-30T${at}`, home);
    set("train/16605?from=ALLP&on=2026-12-31", "Kollam");
    expect(hm(G.riding.value!.start)).toBe("12-31T00:00"); expect(G.riding.value!.alarm!.name).toBe("Kollam Junction");
    expect(draw("riding").all("rly-nowon")[0].text).toMatch(/tomorrow at 17:48.*19:35 at Kollam Junction 78 km by train/); expect(G.offAt.value).toBeNull();
    const ride = aboard("16605", "2026-12-31", "ALLP"), rang = live("2026-12-31T22:00", (t) => (!gps ? null : t < ist("2026-12-31T17:48") ? { p: home! } : ride(t)));
    expect(rang > "12-31T19:05" && rang < "12-31T19:31", rang).toBe(true);
  });
  it("is not asked about while you wait far from the line, and still rings when the train is an hour late", () => {
    const munnar = { lat: 10.0889, lon: 77.0595 }; to("2026-12-30T21:00", munnar); set("train/16605?from=ALLP&on=2026-12-31", "Kollam");
    to("2026-12-30T21:30", munnar); expect(G.offAt.value).toBeNull(); expect(G.away.value).toBeNull();
    const ride = aboard("16605", "2026-12-31", "ALLP", 60), rang = live("2026-12-31T23:00", (t) => (t < ist("2026-12-31T12:00") ? { p: munnar } : ride(t)));
    expect(rang > "12-31T20:05" && rang < "12-31T20:31", rang).toBe(true);
  });
  it("for a stop beside your bed waits until you have been away from it", () => {
    const hotel = near(st("QLN"), 2); to("2026-12-30T21:00", hotel); set("train/16605?from=ALLP&on=2026-12-31", "Kollam"); expect(G.riding.value!.alarm!.meters).toBe(6000);
    const ride = aboard("16605", "2026-12-31", "ALLP"), rang = live("2026-12-31T22:00", (t) => (t < ist("2026-12-31T10:00") ? { p: hotel } : ride(t)));
    expect(rang > "12-31T19:05" && rang < "12-31T19:31", rang).toBe(true);
  });
  it("rings also when you are on today's train after all, and can be moved to it", () => {
    const ride = aboard("16605", "2026-12-30", "ALLP"); to("2026-12-30T17:55", ride(ist("2026-12-30T17:55")).p, 16);
    set("train/16605?from=ALLP&on=2026-12-31", "Kollam"); expect(hm(G.riding.value!.start)).toBe("12-31T00:00");
    const r = draw("riding"); expect(r.text).toContain("The one due today at 17:48 may still be on its way."); r.tap("on that one");
    expect(hm(G.riding.value!.start)).toBe("12-30T00:00"); expect(G.riding.value!.alarm!.name).toBe("Kollam Junction");
    const rang = live("2026-12-30T22:00", ride); expect(rang > "12-30T19:05" && rang < "12-30T19:31", rang).toBe(true);
    // without that tap too
    G.riding.value = null; to("2026-12-30T17:55", ride(ist("2026-12-30T17:55")).p, 16); set("train/16605?from=ALLP&on=2026-12-31", "Kollam");
    const alone = live("2026-12-30T22:00", ride); expect(alone > "12-30T19:05" && alone < "12-30T19:31", alone).toBe(true);
  });
});
describe("a train that leaves before its time", () => {
  it("is followed once it has carried you off", () => {
    to("2026-12-30T17:20", near(st("ALLP"), 0.2)); draw("train/16605?from=ALLP").tap("on it"); expect(G.toCome.value).toBe(true);
    const ride = aboard("16605", "2026-12-30", "ALLP", -20); for (let t = ist("2026-12-30T17:21"); t <= ist("2026-12-30T17:45"); t += 30_000) to(t, ride(t).p, ride(t).speed);
    expect(G.toCome.value).toBe(false); expect(G.status.value!.from).toBe("gps"); expect(G.status.value!.late).toBeLessThan(-15);
  });
});
describe("a train that is late today", () => {
  it("opens as today's, and tomorrow's is one tap away", async () => {
    to("2026-12-31T10:00", near(st("ALLP"), 0.3)); const r = draw("trains/from/ALLP"); await vi.advanceTimersByTimeAsync(200); r.tap("due in the last hour"); await vi.advanceTimersByTimeAsync(200);
    const due = r.all("rly-leave").find((x) => x.text.includes("was due"))!, time = /(\d\d:\d\d)/.exec(due.text)![1]; due.press(); expect(S.route.value.path).toContain("on=2026-12-31");
    const t = draw(S.route.value.path); expect(t.all("rly-run")[0].text).toContain(time); expect(t.all("rly-run")[0].text).toMatch(/Today, was due \d+ min ago/);
    t.tap("Next one"); expect(draw(S.route.value.path).all("rly-run")[0].text).not.toContain("was due");
  });
  it("gets the alarm for the run on the page", () => {
    to("2026-12-31T18:20", near(st("ALLP"), 0.3)); set("train/16605?from=ALLP&on=2026-12-31", "Kollam"); expect(hm(G.riding.value!.start)).toBe("12-31T00:00");
    G.riding.value = null; const r = draw("train/16605?from=ALLP"); expect(r.all("rly-run")[0].text).toContain("Tomorrow"); r.tap("The one due today at 17:48 may still be on its way"); expect(draw(S.route.value.path).all("rly-run")[0].text).toMatch(/Today, was due 32 min ago/);
  });
  it("is forgotten the day after", () => { to("2026-12-31T12:00"); expect(draw("train/16605?from=ALLP&on=2026-12-29").all("rly-run")[0].text).toContain("Today, in 5 h 48"); });
});
