import { describe, expect, it } from "vitest";
import { dayNo } from "../src/core/days";
import { dryDay, easter, nextDry } from "../src/core/dry";
const day = (s: string) => dayNo(Date.parse(`${s}T12:00:00+05:30`));
describe("dry days in Kerala", () => {
  it("knows Easter", () => { expect(easter(2026)).toEqual([4, 5]); expect(easter(2027)).toEqual([3, 28]); expect(easter(2028)).toEqual([4, 16]); });
  it("closes on the first of a month, but not the toddy shops", () => { expect(dryDay(day("2027-01-01"))).toEqual({ why: "the first of the month", toddy: true }); expect(dryDay(day("2026-12-31"))).toBeNull(); expect(dryDay(day("2027-03-26"))).toEqual({ why: "Good Friday", toddy: false }); expect(dryDay(day("2027-10-02"))!.toddy).toBe(false); });
  it("says it a few days ahead", () => { expect(nextDry(day("2026-12-30"))!.day).toBe(day("2027-01-01")); expect(nextDry(day("2026-12-24"))).toBeNull(); });
});
