// The days on which Kerala's bars and liquor shops are closed. Toddy shops stay open on the first of a month.
import { dayMs } from "./days";
/** Easter Sunday of a year (Gregorian), as [month, day]. */
export function easter(y: number): [number, number] {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return [Math.floor(n / 31), (n % 31) + 1];
}
const FIXED: Record<string, string> = { "1-30": "Martyrs’ Day", "6-26": "the day against drugs", "10-2": "Gandhi Jayanti" };
/** Why a day is dry in Kerala, or null. Sree Narayana Guru's two days and elections follow other calendars and are not in here. */
export function dryDay(day: number): { why: string; /** toddy shops open all the same */ toddy: boolean } | null {
  const d = new Date(dayMs(day) + 43_200_000), m = d.getUTCMonth() + 1, n = d.getUTCDate(), f = FIXED[`${m}-${n}`], e = easter(d.getUTCFullYear()), good = new Date(Date.UTC(d.getUTCFullYear(), e[0] - 1, e[1] - 2));
  if (f) return { why: f, toddy: false };
  if (good.getUTCMonth() + 1 === m && good.getUTCDate() === n) return { why: "Good Friday", toddy: false };
  return n === 1 ? { why: "the first of the month", toddy: true } : null;
}
/** The next dry day within so many days, today included. */
export function nextDry(today: number, within = 3) { for (let d = today; d <= today + within; d++) { const x = dryDay(d); if (x) return { day: d, ...x }; } return null; }
