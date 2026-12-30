// The train on the iPhone's locked screen: what the page hands over, and when. What the phone makes of it: sh ios/check/run.sh
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { Network } from "../src/core/network";
import { page } from "./dom";
page();
const sent: { cmd: string; [k: string]: any }[] = []; let old = false;
(globalThis as any).window = Object.assign(globalThis.window ?? globalThis, { webkit: { messageHandlers: { kinara: { postMessage: async (m: any) => { sent.push(m); if (old && m.cmd.startsWith("live")) throw new Error(`unknown command: ${m.cmd}`); return { ok: true }; } } } } });
let S: typeof import("../src/app/state"), G: typeof import("../src/trains/riding"), L: typeof import("../src/trains/live"), net: Network;
const start = Date.parse("2026-12-31T00:00:00+05:30"), lives = () => sent.filter((m) => m.cmd.startsWith("live")), tick = () => new Promise((r) => setTimeout(r, 0));
const train = (no: string) => net.trains.filter((t) => t.no === no), at = (no: string, name: string) => [...train(no)[0].st].findIndex((s) => net.stations[s].name === name);
beforeAll(async () => { vi.useFakeTimers({ now: start + 15.5 * 3_600_000, toFake: ["Date"] }); S = await import("../src/app/state"); const R = await import("../src/app/rail"); G = await import("../src/trains/riding"); L = await import("../src/trains/live"); await R.loadRail(); net = R.rail.value!; S.now.value = Date.now(); });
afterAll(() => { G.riding.value = null; vi.useRealTimers(); vi.unstubAllGlobals(); });

it("hands over the stops from where you get on, with the times of that day", () => {
  const t = train("66313")[0], from = at("66313", "Ernakulam Junction"), to = at("66313", "Mararikulam"), r = L.rideOf(net, t, { start, from, to });
  expect(r.no).toBe("66313"); expect(r.stops[0].name).toBe("Ernakulam Junction"); expect(r.stops[r.to].name).toBe("Mararikulam"); expect(r.stops.at(-1)!.name).toBe("Alappuzha");
  expect(new Date(r.stops[0].dep).toISOString()).toBe(new Date(start + t.dep[from] * 60_000).toISOString()); expect(r.stops[r.to].arr).toBe(start + t.arr[to] * 60_000);
  expect(r.line[0][2]).toBe(r.stops[0].km); expect(r.line.length).toBeGreaterThanOrEqual(r.stops.length); expect(r.gone).toBe(false);
});
it("without a stop to get off at takes the last one", () => { const r = L.rideOf(net, train("66313")[0], { start, from: 3, to: -1 }); expect(r.to).toBe(r.stops.length - 1); expect(r.stops[r.to].name).toBe("Alappuzha"); });
// the phone refuses a ride whose stops are not in order (Ride.Plan.good)
it("every train of the timetable is in order", () => {
  const wrong = net.trains.filter((t) => { const r = L.rideOf(net, t, { start, from: -1, to: -1 }); return r.stops.length < 2 || r.to < 1 || r.line.length < 2 || r.stops.some((s, i) => i > 0 && (s.arr < r.stops[i - 1].dep || s.km < r.stops[i - 1].km || !Number.isFinite(s.km + s.arr + s.dep))); });
  expect(wrong.map((t) => t.no)).toEqual([]);
});
it("goes over once, again when something changes, and ends when you leave", async () => {
  expect(lives().map((m) => m.cmd)).toEqual(["live.end"]); // at the start, on no train: whatever still stands there goes
  G.ride(train("66313"), at("66313", "Ernakulam Junction"), at("66313", "Mararikulam"), start); await tick();
  expect(lives().at(-1)!).toMatchObject({ cmd: "live.ride", no: "66313", start }); const n = lives().length;
  G.riding.value = { ...G.riding.value!, last: { km: 3, t: Date.now(), late: 2, speed: 40, trail: [] } }; await tick(); expect(lives().length).toBe(n);
  await G.setAlarm(at("66313", "Kalavur")); expect(lives().length).toBe(n + 1); const r = lives().at(-1)!; expect(r.stops[r.to].name).toBe("Kalavur");
  G.leave(); await tick(); expect(lives().at(-1)!.cmd).toBe("live.end");
});
it("an older app that does not know it changes nothing", async () => { old = true; const w = vi.spyOn(console, "warn").mockImplementation(() => {}); G.ride(train("66313"), 0, 2, start); await tick(); expect(G.riding.value!.no).toBe("66313"); G.leave(); await tick(); w.mockRestore(); });
it("a tap on the locked screen opens the train or the recording, nothing else", () => { const tap = (path: string) => (window as any).kinaraNative("go", { path }); tap("riding"); expect(S.route.value.path).toBe("riding"); tap("record"); expect(S.route.value.path).toBe("record"); tap("about"); expect(S.route.value.path).toBe("record"); });
