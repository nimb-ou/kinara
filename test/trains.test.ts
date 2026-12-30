import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { dayMs, dayNo, minuteNo } from "../src/core/days";
import { applyNext, applyPaths, decodeNetwork, type Network, type Train } from "../src/core/network";
import { seatOf } from "../src/trains/kinds";
import { haltAt, kmAt, lateAt, lineOf, midnight, nowOn, onLine, runOf, timeAt, track, type Track, gotOffAt, stillAt } from "../src/trains/onboard";
import { alsoNo, board, CHANGE, DAY, nextDep, indexOf, lastDirect, plan, reach, runsOn, seatIn, startOf, type Journey } from "../src/trains/plan";
import { byNo, likeNo, noAt } from "../src/trains/renum";
import { findStations } from "../src/trains/search";

const ab = (f: string) => { const b = gunzipSync(readFileSync(`public/d/rail/${f}.gz`)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
const net: Network = decodeNetwork(JSON.parse(gunzipSync(readFileSync("public/d/rail/meta.json.gz")).toString()), ab("timetable.bin"), JSON.parse(gunzipSync(readFileSync("public/d/rail/trains.json.gz")).toString()));
applyNext(net, JSON.parse(gunzipSync(readFileSync("public/d/rail/next.json.gz")).toString()));
applyPaths(net, ab("paths.bin"));
const s = (code: string) => net.stations.find((x) => x.code === code)!.i, tr = (no: string) => net.trains.find((t) => t.no === no)!;
const at = (day: number, h: number, m = 0) => day * DAY + h * 60 + m;
const go = (a: string, b: string, t: number, unreserved = true, latest?: number) => plan(net, { from: s(a), at: t, unreserved, latest }, s(b));

/** Every ride runs on that day and at those times, every change has time, and it starts and ends where it was asked to. */
function sound(j: Journey, a: string, b: string, t: number) {
  expect(j.dep).toBeGreaterThanOrEqual(t);
  expect(net.placeOf[j.rides[0].train.st[j.rides[0].from]]).toBe(net.placeOf[s(a)]);
  const z = j.rides[j.rides.length - 1];
  expect(net.placeOf[z.train.st[z.to]]).toBe(net.placeOf[s(b)]);
  for (const r of j.rides) {
    const start = r.dep - r.train.dep[r.from];
    expect(Math.abs(start % DAY)).toBe(0);
    expect(r.arr - r.dep).toBe(r.train.arr[r.to] - r.train.dep[r.from]);
    expect(r.to).toBeGreaterThan(r.from);
    expect(runsOn(r.train, start / DAY)).toBe(true);
  }
  j.changes.forEach((c, i) => {
    expect(c.wait).toBe(j.rides[i + 1].dep - j.rides[i].arr);
    expect(c.wait).toBeGreaterThanOrEqual(c.at === c.to ? CHANGE : 45);
    expect(net.placeOf[c.at]).toBe(net.placeOf[c.to]);
  });
}

describe("journeys", () => {
  it("16377 goes from Bengaluru to Ernakulam in one ride", () => {
    const js = go("SBC", "ERS", at(2, 5, 30)), j = js.find((x) => x.rides.length === 1 && x.rides[0].train.no === "16377")!;
    expect(j).toBeTruthy();
    expect(j.dep).toBe(at(2, 6, 10)); expect(j.arr).toBe(at(2, 17, 10));
  });
  it("Bengaluru to Alappuzha on 16377 and an evening local", () => {
    const js = go("SBC", "ALLP", at(2, 5));
    js.forEach((j) => sound(j, "SBC", "ALLP", at(2, 5)));
    expect(js.map((j) => j.rides.map((r) => r.train.no).join(">"))).toContain("16377>56319");
  });
  it("Ernakulam to Alappuzha by the morning MEMU, and by the locals down the coast to Kollam", () => {
    expect(go("ERS", "ALLP", at(2, 7, 30))[0].rides[0].train.no).toBe("66300");
    const js = go("ERS", "MQO", at(2, 7, 30)); // Munroe Island: only locals and a few expresses stop
    js.forEach((j) => sound(j, "ERS", "MQO", at(2, 7, 30)));
    expect(js.length).toBeGreaterThan(1);
  });
  it("a change in the night, on the right day", () => {
    const js = go("SBC", "ALLP", at(6, 20)); // Sunday evening: arrives Monday of the next week
    expect(js.length).toBeGreaterThan(0);
    js.forEach((j) => sound(j, "SBC", "ALLP", at(6, 20)));
    expect(js.some((j) => j.changes.length > 0 && j.rides[0].arr >= 7 * DAY - 120)).toBe(true);
  });
  it("trains that left their first station a day or two before count on the right weekday", () => {
    const t = tr("12697"), j = t.st.indexOf(s("ALLP")), off = Math.floor(t.dep[j] / DAY); // Sundays from Chennai, early Monday here
    expect(off).toBe(1); expect(t.days).toBe(64);
    expect(nextDep(t, j, at(0, 1))).toBe(at(0, 3, 20));
    expect(nextDep(t, j, at(1, 1))).toBe(at(7, 3, 20));
    expect(board(net, s("ALLP"), at(0, 1), true).some((r) => r.train === t)).toBe(true);
    expect(board(net, s("ALLP"), at(1, 1), true).some((r) => r.train === t)).toBe(false);
  });
  it("is sound between many pairs, days and hours", () => {
    const codes = ["SBC", "ALLP", "GOK", "CAPE", "TVC", "PGT", "NGP", "MAO", "VAK", "CLT", "MAS", "HWH", "KTYM", "GUV", "UD"];
    let n = 0;
    for (let k = 0; k < 60; k++) {
      const a = codes[k % codes.length], b = codes[(k * 7 + 3) % codes.length], t = at(k % 7, (k * 5) % 24, 13);
      if (net.placeOf[s(a)] === net.placeOf[s(b)]) continue;
      for (const j of go(a, b, t)) { sound(j, a, b, t); n++; for (const r of j.rides) expect(["open", "general"]).toContain(seatIn(net, r.train)); }
    }
    expect(n).toBeGreaterThan(150);
  });
  it("finds the same soonest arrival as looking everywhere at once", () => {
    for (const [a, b, h] of [["ALLP", "CLT", 8], ["TVC", "GOK", 5], ["MAS", "ALLP", 12]] as const) {
      const all = reach(net, { from: s(a), at: at(3, h), unreserved: true, latest: at(5, h) }, (i) => net.placeOf[i] === net.placeOf[s(b)]);
      const soonest = Math.min(...go(a, b, at(3, h)).map((j) => j.arr));
      expect(soonest).toBeLessThanOrEqual(Math.min(...all.map((r) => r.journey.arr)));
    }
  });
  it("keeps to a latest arrival, and says nothing when there is no way", () => {
    for (const j of go("ERS", "TVC", at(1, 8), true, at(1, 16))) expect(j.arr).toBeLessThanOrEqual(at(1, 16));
    expect(go("ERS", "TVC", at(1, 8), true, at(1, 8, 30))).toEqual([]);
  });
  it("answers quickly", () => {
    const t1 = performance.now(); indexOf({ ...net, trains: [...net.trains] }); expect(performance.now() - t1).toBeLessThan(900);
    go("SBC", "ALLP", at(2, 9)); const t = performance.now(); for (let i = 0; i < 5; i++) go("SBC", "ALLP", at(2, 9 + i));
    expect((performance.now() - t) / 5).toBeLessThan(150);
  });
});

describe("where you can be", () => {
  it("everything found is sound, in time, and in order", () => {
    const q = { from: s("ALLP"), at: at(2, 14), unreserved: true, latest: at(2, 20) }, r = reach(net, q, () => true);
    expect(r.length).toBeGreaterThan(40);
    r.forEach((x, i) => { sound(x.journey, "ALLP", net.stations[x.station].code, q.at); expect(x.journey.arr).toBeLessThanOrEqual(q.latest); if (i) expect(x.journey.arr).toBeGreaterThanOrEqual(r[i - 1].journey.arr); });
    expect(r.some((x) => net.stations[x.station].code === "MAKM")).toBe(true);
  });
});

describe("the board", () => {
  it("shows a train that gets a new number once", () => {
    const rows = board(net, s("ALLP"), at(0, 6), true).filter((r) => r.dep === at(0, 6, 18));
    expect(rows.map((r) => r.train.no)).toEqual(["16606"]); expect(net.trains.some((t) => t.no === "16238")).toBe(false); expect(alsoNo(net, tr("16606"))).toEqual([]);
  });
  it("leaves out trains that need a booking, under either number", () => {
    const nos = board(net, s("ALLP"), at(0, 0), true).flatMap((r) => [r.train.no, ...r.also]);
    for (const no of ["20631", "26659", "12431", "12075", "16375"]) expect(nos).not.toContain(no);
    expect(nos).toContain("66314");
    expect(board(net, s("ALLP"), at(0, 0), false).some((r) => r.train.no === "20631")).toBe(true);
  });
  it("judges by name as well as type", () => {
    const seat = (type: string, name: string, no = "12345") => seatOf({ type, name, no });
    expect(seat("Exp", "Yesvantpur AC Express")).toBe("reserved"); expect(seat("SF", "Chennai Egmore Madurai Tejas Express")).toBe("reserved");
    expect(seat("SF", "Bhuj AC S F")).toBe("reserved"); expect(seat("SF", "Udaipur Superfast")).toBe("general");
    expect(seat("Exp", "Kochuveli Antyodaya Express")).toBe("open"); expect(seat("AB", "Amrit Bharat")).toBe("general"); expect(seat("Toy", "Ooty")).toBe("ask");
  });
});

describe("the last direct train of a day", () => {
  it("is the last one there is, until two at night, on every day of the week", () => {
    for (const [a, b] of [["ALLP", "ERS"], ["ERS", "ALLP"], ["ALLP", "VAK"], ["CAN", "CLT"], ["SBC", "MYS"], ["MAQ", "CAN"]]) for (const free of [true, false]) for (let d = 20_820; d < 20_827; d++) {
      const goals = net.placeOf[s(b)].stations, all = net.placeOf[s(a)].stations.flatMap((x) => [...board(net, x, d * DAY, free), ...board(net, x, (d + 1) * DAY, free, 120)]).sort((x, y) => x.dep - y.dep).filter((l) => [...l.train.st].some((x, i) => i > l.j && goals.includes(x))), l = lastDirect(net, s(a), s(b), d, free);
      expect(l?.dep, `${a} ${b} ${d}`).toBe(all.at(-1)?.dep);
      if (l) { expect(runsOn(l.train, startOf(l.train, l.from, l.dep))).toBe(true); expect(l.arr).toBeGreaterThan(l.dep); expect(goals).toContain(l.train.st[l.to]); }
    }
  });
  it("counts the city's other station too", () => { // 31 December, Ernakulam to Kottayam: 18:15 from Junction, 00:45 from Town
    const d = dayNo(Date.parse("2026-12-31T12:00:00+05:30")), l = lastDirect(net, s("ERS"), s("KTYM"), d, true)!; expect(l.dep - d * DAY).toBe(DAY + 45); expect(l.train.st[l.from]).toBe(s("ERN"));
  });
  it("is nothing where no train goes without a change", () => expect(lastDirect(net, s("SBC"), s("GUV"), 20_820, true)).toBeNull());
});
describe("finding a station", () => {
  const towns = [{ id: "marari", name: "Mararikulam (Marari beach)", stations: ["MAKM"] }, { id: "fort-kochi", name: "Fort Kochi and Mattancherry", stations: ["ERS", "ERN"] }];
  const first = (q: string) => findStations(net, towns, q)[0]?.st.code;
  it("by name, old name, code, town and with a slip", () => {
    expect(first("alapp")).toBe("ALLP"); expect(first("Alleppey")).toBe("ALLP"); expect(first("allp")).toBe("ALLP"); expect(first("quilon")).toBe("QLN");
    expect(first("kochuveli")).toBe("TVCN"); expect(first("nizamuddin")).toBe("NZM"); expect(first("edappally")).toBe("IPL"); expect(first("kanyakumary")).toBe("CAPE");
    expect(first("fort kochi")).toBe("ERS"); expect(first("banglore")).toBe("SBC"); expect(first("varkla")).toBe("VAK"); expect(findStations(net, towns, "zzqx")).toEqual([]);
  });
});

describe("the line of a train", () => {
  const far = (a: number, b: number) => { const A = net.stations[a], B = net.stations[b]; return Math.hypot(A.lat! - B.lat!, (A.lon! - B.lon!) * Math.cos((A.lat! * Math.PI) / 180)) * 111.2; };
  it("never turns round at a station it only passes", () => {
    const bad: string[] = [];
    for (const t of net.trains) { const g = [...t.geom.st], stop = new Set([...t.st]); for (let i = 1; i + 1 < g.length; i++) { if (stop.has(g[i])) continue; const x = far(g[i - 1], g[i]), y = far(g[i], g[i + 1]), z = far(g[i - 1], g[i + 1]); if (x + y - z > 3.2 && (x * x + y * y - z * z) / (2 * x * y) > 0.62) bad.push(`${t.no} ${net.stations[g[i]].code}`); } }
    expect(bad).toEqual([]);
  });
  it("passes Tripunittura before Ernakulam, and Kazhakuttam before Kochuveli", () => {
    const order = (no: string, ...c: string[]) => { const t = tr(no), g = [...t.geom.st].map((x) => net.stations[x].code), i = c.map((x) => g.indexOf(x)); return i.every((x) => x >= 0) && (i.every((x, k) => !k || x > i[k - 1]) || i.every((x, k) => !k || x < i[k - 1])); };
    expect(order("66328", "MNTT", "TRTR", "ERS")).toBe(true); expect(order("56705", "MQU", "KZK", "TVP")).toBe(true);
    const t = tr("66328"), j = [...t.st].indexOf(s("TRTR")); expect(t.km[j] - t.km[j - 1]).toBeLessThan(9); // Mulanturutti to Tripunittura
  });
});

describe("on the train", () => {
  const t: Train = tr("56301"), l = lineOf(net, t), start = midnight(Date.parse("2026-12-30T06:00:00Z")); // Alappuzha 13:15 to Kollam 15:20
  const ms = (m: number) => start + m * 60_000, st = (c: string) => net.stations[s(c)], j = (c: string) => t.st.indexOf(s(c));
  const mid = (a: string, b: string, f: number, east = 0) => ({ lat: st(a).lat! + f * (st(b).lat! - st(a).lat!), lon: st(a).lon! + f * (st(b).lon! - st(a).lon!) + east });
  const fix = (p: { lat: number; lon: number }, m: number, o = {}) => ({ ...p, t: ms(m), acc: 15, speed: null, ...o });
  it("counts days in India, whatever the phone's zone", () => {
    expect(new Date(start).toISOString()).toBe("2026-12-29T18:30:00.000Z"); expect(dayNo(start) % 7).toBe(2); expect(dayMs(dayNo(start))).toBe(start); expect(minuteNo(start) % (7 * DAY)).toBe(2 * DAY);
    expect(midnight(Date.parse("2026-12-29T18:29:00Z"))).toBe(start - 86_400_000);
  });
  it("timetable and line agree both ways", () => { for (let m = 795; m < 920; m += 7) expect(kmAt(t, timeAt(t, kmAt(t, m)))).toBeCloseTo(kmAt(t, m), 1); expect(haltAt(t, t.km[j("HAD")])).toBe(j("HAD")); });
  it("knows how late it is, and what is next", () => {
    const k = track(t, l, start, null, fix(mid("AMPA", "HAD", 0.5, 0.02), timeAt(t, (t.km[j("AMPA")] + t.km[j("HAD")]) / 2) + 20))!;
    expect(Math.abs(k.late - 20)).toBeLessThan(4);
    const n = nowOn(t, start, k, k.t);
    expect(n.from).toBe("gps"); expect(n.ahead[n.ahead.length - 1].j).toBe(t.st.length - 1);
    expect(n.ahead[n.ahead.length - 1].eta).toBeGreaterThan(t.arr[t.st.length - 1] + 14);
    for (let i = 1; i < n.ahead.length; i++) { expect(n.ahead[i].eta).toBeGreaterThan(n.ahead[i - 1].eta); expect(n.ahead[i].km).toBeGreaterThan(n.ahead[i - 1].km); }
  });
  it("standing still makes it later, not further", () => {
    const p = mid("HAD", "CHPD", 0.4), t0 = timeAt(t, onLine(l, p, null)!.km);
    let k: Track | null = null;
    for (let i = 0; i <= 15; i++) k = track(t, l, start, k, fix({ lat: p.lat + (i % 2) * 0.0003, lon: p.lon }, t0 + i, { speed: 0 }));
    const n = nowOn(t, start, k, k!.t);
    expect(n.late).toBeGreaterThanOrEqual(13); expect(n.speed).toBe(0); expect(t.st[n.next]).toBe(s("CHPD"));
  });
  it("waiting in a station before it is due out is not late", () => { expect(lateAt(t, 0, 780)).toBe(0); expect(lateAt(t, 0, 805)).toBe(10); });
  it("waiting on the platform for a train that has not come is not early", () => {
    const n = tr("66311"), ln = lineOf(net, n), hj = n.st.indexOf(s("HAD")), f = { ...(st("HAD") as { lat: number; lon: number }), t: ms(n.arr[hj] - 25), acc: 15, speed: 0 };
    const k = track(n, ln, start, null, f, hj)!; expect(k.late).toBe(0);
    const x = nowOn(n, start, k, f.t, hj); expect(x.late).toBe(0); expect(x.at).toBe(hj); expect(x.ahead[0].eta).toBe(n.arr[hj + 1]);
  });
  it("carries on through a gap in GPS with the delay it had", () => {
    const k = track(t, l, start, null, fix(st("AMPA") as { lat: number; lon: number }, t.dep[j("AMPA")] + 12))!, n = nowOn(t, start, k, k.t + 25 * 60_000);
    expect(n.from).toBe("carried"); expect(n.late).toBe(12); expect(n.km).toBeGreaterThan(k.km + 5); expect(n.km).toBeCloseTo(kmAt(t, t.dep[j("AMPA")] + 25), 1);
  });
  it("asks whether you got off: at your stop at once, elsewhere after ten minutes without getting further, where you wait for it only after an hour", () => {
    const asks = (c: string, m: number, o: { still?: { km: number; t: number }; to?: number; speed?: number } = {}) => { const k = track(t, l, start, null, fix(st(c) as { lat: number; lon: number }, m, { speed: o.speed ?? 0 }))!; return gotOffAt(t, nowOn(t, start, k, k.t, 0), { start, from: 0, to: o.to ?? -1, still: o.still }, k.t); };
    const had = j("HAD"), since = (m: number) => ({ still: { km: t.km[had] - 1, t: ms(m) } });
    expect(asks("HAD", 860)).toBe(-1); expect(asks("HAD", 860, since(855))).toBe(-1); expect(asks("HAD", 860, since(849))).toBe(had); expect(asks("HAD", 860, { ...since(849), speed: 12 })).toBe(-1);
    expect(asks("HAD", 860, { to: had })).toBe(had); expect(asks("QLN", 925)).toBe(t.st.length - 1);
    expect(asks("ALLP", 830, { still: { km: 0, t: ms(790) } })).toBe(-1); expect(asks("ALLP", 860, { still: { km: 0, t: ms(790) } })).toBe(0);
    const k = (km: number, m: number) => ({ km, t: ms(m), late: 0, speed: null, trail: [] }), a = stillAt(undefined, k(10, 800)), b = stillAt(a, k(12, 806)); expect(b).toBe(a); expect(stillAt(b, k(12.6, 808))).toEqual({ km: 12.6, t: ms(808) });
  });
  it("takes no fix from somewhere else, and none that is too rough", () => {
    expect(track(t, l, start, null, fix({ lat: 12.97, lon: 77.59 }, 830))).toBeNull();
    const k = track(t, l, start, null, fix(st("AMPA") as { lat: number; lon: number }, 810))!; expect(track(t, l, start, k, fix(mid("HAD", "KYJ", 0.5), 812, { acc: 9000 }))).toBe(k);
  });
  it("without any fix it follows the timetable", () => { const n = nowOn(t, start, null, ms(t.arr[j("KYJ")] + 1)); expect(n.from).toBe("timetable"); expect(n.at).toBe(j("KYJ")); expect(nowOn(t, start, null, ms(1000)).over).toBe(true); });
  it("picks the run you are on, also one that left yesterday", () => {
    const n = tr("16128"), ln = lineOf(net, n), a = n.st.indexOf(s("ALLP")), now = start + (n.dep[a] % DAY) * 60_000; // 02:20 here, left the day before
    expect(runOf([n], ln, now + 25 * 60_000, st("ALLP") as { lat: number; lon: number })).toBe(start - 86_400_000);
    expect(runOf([n], ln, now, null, a)).toBe(start - 86_400_000);
    expect(runOf([t], l, ms(800), null)).toBe(start);
    const m = tr("66314"), lm = lineOf(net, m), here = st("ALLP") as { lat: number; lon: number }; // 07:25 daily, asked at 20:00 and at 09:00
    expect(runOf([m], lm, ms(20 * 60), here, 0)).toBe(start + 86_400_000); expect(runOf([m], lm, ms(9 * 60), here, 0)).toBe(start);
  });
});

describe("the new timetable of 1 January 2027", () => {
  const D = dayNo(Date.parse("2027-01-01T12:00:00+05:30")), when = (d: number, h: number, m = 0) => (D + d) * DAY + h * 60 + m, two = byNo(net, "16377"), j = (c: string) => two[0].st.indexOf(s(c));
  it("knows its first day", () => { expect(D % 7).toBe(4); expect(two.map((t) => [t.since, t.until])).toEqual([[-Infinity, D - 1], [D, Infinity]]); });
  it("runs 16377 to December's times until the 31st and to the railway's new ones from the 1st", () => {
    // South Western Railway, 23 December 2026: Hosur 07.11/07.12 > 07.21/07.22, Dharmapuri 08.40/08.42 > 08.48/08.50
    const dep = (d: number, c: string) => board(net, s(c), when(d, 5), true).find((r) => r.train.no === "16377")!.dep - when(d, 0);
    expect([dep(-1, "HSRA"), dep(-1, "DPJ")]).toEqual([7 * 60 + 12, 8 * 60 + 42]); expect([dep(0, "HSRA"), dep(0, "DPJ")]).toEqual([7 * 60 + 22, 8 * 60 + 50]);
    expect(dep(0, "SBC")).toBe(6 * 60 + 10); expect(two[1].told![j("HSRA")]).toBe(1); expect(two[1].told![j("ERS")]).toBe(0);
  });
  it("leaves a train that set out on the 31st on its old times after midnight", () => {
    const [a, b] = byNo(net, "16526"), k = a.st.indexOf(s("CBE")); // from Kanniyakumari's side it runs through the night
    expect(b.since).toBe(D);
    for (const d of [-1, 0, 1]) { const r = board(net, s("CBE"), when(d, 0), true).filter((x) => x.train.no === "16526"); expect(r.length).toBe(1); const from = startOf(r[0].train, r[0].j, r[0].dep); expect(r[0].train).toBe(from >= D ? b : a); }
    expect(k).toBeGreaterThan(0);
  });
  it("shows each train once on every board, with sound times", () => {
    for (const c of ["SBC", "ERS", "ALLP", "MAQ", "TVC", "CLT", "HSRA"]) for (const d of [-2, -1, 0, 1, 5]) {
      const rows = board(net, s(c), when(d, 0), false); expect(new Set(rows.map((r) => `${r.train.no}@${startOf(r.train, r.j, r.dep)}`)).size).toBe(rows.length);
    }
    for (const t of net.trains) for (let i = 1; i < t.st.length; i++) { expect(t.arr[i]).toBeGreaterThanOrEqual(t.dep[i - 1]); if (i < t.st.length - 1) expect(t.dep[i]).toBeGreaterThanOrEqual(t.arr[i]); }
  });
  it("plans across the night of the change", () => {
    for (const [a, b] of [["SBC", "ALLP"], ["ALLP", "SBC"], ["MAQ", "TVC"], ["ERS", "HSRA"]] as const) for (const d of [-1, 0]) { const js = go(a, b, when(d, 18)); expect(js.length).toBeGreaterThan(0); js.forEach((x) => sound(x, a, b, when(d, 18))); }
  });
  it("moves the trains from Mangaluru that leave earlier", () => {
    const dep = (no: string, d: number) => board(net, s("MAQ"), when(d, 0), false).find((r) => r.train.no === no)!.dep % DAY;
    expect([dep("16649", -1), dep("16649", 0), dep("16605", -1), dep("16605", 0), dep("16603", -1), dep("16603", 0)]).toEqual([300, 295, 440, 435, 1060, 1055]);
  });
  it("finds a train by either number, and paints the right one on each day", () => {
    expect(byNo(net, "16249")[0].no).toBe("16649"); expect(likeNo(net, "16249").map((t) => t.no)).toContain("16649"); expect(byNo(net, "99999")).toEqual([]);
    const t = tr("16605"); expect([noAt(net, t, D - 1), noAt(net, t, D)]).toEqual(["16605", "16237"]);
  });
  it("boards the run of the right day", () => {
    const l = lineOf(net, two[0]), run = (d: number) => (runOf(two, l, dayMs(D + d) + (6 * 60 + 5) * 60_000, null, 0) - dayMs(D)) / 86_400_000;
    expect([run(-1), run(0)]).toEqual([-1, 0]);
  });
});
describe("against the railway's own list", () => {
  it("December's times are the ones it calls existing", () => {
    const rows = JSON.parse(readFileSync("content/swr2027.json", "utf8")).rows as string[][]; let same = 0, near = 0, n = 0;
    const m = (x: string) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3));
    for (const [no, c, , dep] of rows) { const t = net.trains.find((x) => x.no === no); if (!t || !dep) continue; const j = [...t.st].findIndex((x) => net.stations[x].code === c); if (j < 0 || t.dep[j] < 0) continue; const d = Math.abs((t.dep[j] % DAY) - m(dep)); n++; if (d === 0) same++; if (Math.min(d, DAY - d) <= 2) near++; }
    expect(n).toBeGreaterThan(1700); expect(same / n).toBeGreaterThan(0.95); expect(near / n).toBeGreaterThan(0.96);
  });
});
