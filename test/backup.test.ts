import { describe, expect, it, vi } from "vitest";
const store = new Map<string, unknown>();
vi.mock("../src/app/store", async () => {
  const { signal } = await import("@preact/signals"); const all = new Map<string, any>(); let n = 0;
  return { kept: (k: string, v: unknown) => all.get(k) ?? (all.set(k, signal(v)), all.get(k)), newId: () => `id-${++n}`,
    big: { get: async (k: string) => structuredClone(store.get(k)), put: async (k: string, v: unknown) => void store.set(k, structuredClone(v)), del: async (k: string) => void store.delete(k), keys: async (p: string) => [...store.keys()].filter((k) => k.startsWith(p)) } };
});
import { page } from "./dom";
page();
const B = await import("../src/trip/backup"), { notes } = await import("../src/trip/notes"), { tracks } = await import("../src/record/rec"), { saved } = await import("../src/trip/saved"), { spent, budget } = await import("../src/trip/moneyview"), { plans } = await import("../src/trip/plans"), { say } = await import("../src/trip/copyview");
const track = { id: "walk-1", kind: "walk" as const, name: "Walk by the sea", started: 1000, ended: 9000, km: 1.2, secs: 700, climb: null };
const clear = () => { store.clear(); notes.value = []; tracks.value = []; saved.value = []; spent.value = []; plans.value = []; budget.value = 0; };
function fill() {
  clear();
  notes.value = [{ id: "note-1", at: 5, text: "Tea at the jetty ☕" }]; saved.value = [{ name: "Marari Beach", cat: "beach", lat: 9.6, lon: 76.3, at: 7, phone: "9400000000", web: "https://example.org" }];
  spent.value = [{ id: "rs-1", at: 6, day: "2026-12-30", rs: 120, kind: "food" }]; budget.value = 2000; plans.value = [{ id: "plan-1", name: "My plan", at: 1, days: [{ id: "day-1", stops: [{ id: "stop-1", name: "Alappuzha", lat: 9.5, lon: 76.3 }] }] }];
  tracks.value = [track]; store.set("track/walk-1", { info: track, points: [[1000, 9.5, 76.3, 5, null, 1], [9000, 9.51, 76.3, 5, null, 1]], pauses: [[2000, 3000]] });
}

describe("your things in one file", () => {
  it("brings everything back on an empty phone, points and all", async () => {
    fill(); const file = await B.makeCopy(), was = B.mine(); clear();
    const c = B.readCopy(file)!; expect(say(await B.bringIn(c))).toBe("1 recording, 1 saved place, 1 plan, 1 note and 1 expense");
    expect(B.mine()).toEqual(was); expect((store.get("track/walk-1") as any).points).toHaveLength(2); expect((store.get("track/walk-1") as any).pauses).toEqual([[2000, 3000]]);
  });
  it("adds only what is missing and never replaces what is here", async () => {
    fill(); const c = B.readCopy(await B.makeCopy())!;
    notes.value = [{ id: "note-2", at: 9, text: "Later" }, { id: "note-1", at: 5, text: "Tea, written again" }]; budget.value = 1500;
    expect(say(await B.bringIn(c))).toBe(""); expect(notes.value.map((n) => n.text)).toEqual(["Later", "Tea, written again"]); expect(budget.value).toBe(1500); expect(tracks.value).toHaveLength(1);
  });
  it("refuses other files and leaves out broken or dangerous entries", () => {
    for (const s of ["", "[]", "null", "{}", '{"app":"kinara","v":2,"things":{}}', '{"app":"other","v":1,"things":{}}', "\u0000"]) expect(B.readCopy(s), s).toBeNull();
    const c = B.readCopy(JSON.stringify({ app: "kinara", v: 1, things: {
      saved: [null, 3, { name: "x" }, { name: "Bad web", cat: "cafe", lat: 9, lon: 76, at: 1, web: "javascript:alert(1)", phone: "112;x" }, { name: "Off the earth", cat: "cafe", lat: 999, lon: 76, at: 1 }],
      notes: [{ id: "../x", at: 1, text: "a" }, { id: "ok-1", at: "1", text: "b" }, { id: "ok-2", at: 1, text: "c" }], money: [{ id: "m-1", at: 1, day: "today", rs: 5, kind: "food" }, { id: "m-2", at: 1, day: "2026-01-01", rs: 5, kind: "gold" }],
      calls: [{ key: "1", name: "n", path: "https://evil.example", t: 1 }], tracks: [{ ...track, kind: "constructor" }, track], plans: [{ id: "p-1", name: "p", at: 1, days: [] }, { id: "p-2", name: "p", at: 1, days: [{ id: "d-1", stops: "no" }] }], budget: "lots" },
      points: { "walk-1": { points: [[1, 2], [1, 9, 76, 5, null, null], "x"], pauses: [["a"]] }, __proto__: { points: [] } } }))!;
    expect(c.things.saved).toEqual([{ name: "Bad web", cat: "cafe", lat: 9, lon: 76, at: 1, web: undefined, phone: undefined }]); expect(c.things.notes.map((n) => n.id)).toEqual(["ok-2"]); expect(c.things.money).toEqual([]);
    expect(c.things.calls).toEqual([]); expect(c.things.tracks.map((t) => t.kind)).toEqual(["walk"]); expect(c.things.plans.map((p) => [p.id, p.days[0].stops])).toEqual([["p-2", []]]); expect(c.things.budget).toBe(0);
    expect(c.points["walk-1"]).toEqual({ points: [[1, 9, 76, 5, null, null]], pauses: [] });
  });
});
