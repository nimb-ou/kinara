// Trains that get a new number: old, new, and the first day it leaves under the new one. From South Western Railway's list of
// 23 December 2026 (52 trains), Southern Railway's notice of the 8 that become superfast, and for the rest a news report of December 2026.
import { dayNo } from "../core/days";
import type { Network, Train } from "../core/network";
import { alsoNo } from "./plan";
const LIST: [old: string, now: string, from: string][] = [
  ["12075", "16375", "2027-01-01"],
  ["12076", "16376", "2027-01-01"],
  ["12081", "16379", "2027-01-01"],
  ["12082", "16380", "2027-01-01"],
  ["12201", "16371", "2027-01-04"],
  ["12202", "16372", "2027-01-03"],
  ["12257", "16537", "2027-01-03"],
  ["12258", "16538", "2027-01-04"],
  ["12619", "16369", "2027-01-06"],
  ["12620", "16370", "2027-01-06"],
  ["12779", "17379", "2027-01-01"],
  ["12780", "17380", "2027-01-01"],
  ["12785", "17685", "2027-01-02"],
  ["12786", "17686", "2027-01-02"],
  ["12789", "17689", "2027-01-02"],
  ["12790", "17690", "2027-01-02"],
  ["16103", "20613", "2027-01-01"],
  ["16104", "20614", "2027-01-01"],
  ["16323", "16244", "2027-01-01"],
  ["16324", "16243", "2027-01-01"],
  ["16351", "20615", "2027-01-01"],
  ["16352", "20616", "2027-01-03"],
  ["16603", "16233", "2027-01-01"],
  ["16604", "16234", "2027-01-01"],
  ["16605", "16237", "2027-01-01"],
  ["16606", "16238", "2027-01-01"],
  ["16610", "16245", "2027-01-01"],
  ["16611", "16246", "2027-01-01"],
  ["16621", "16242", "2027-01-03"],
  ["16622", "16241", "2027-01-02"],
  ["16629", "16230", "2027-01-01"],
  ["16630", "16229", "2027-01-01"],
  ["16649", "16249", "2027-01-01"],
  ["16650", "16250", "2027-01-01"],
  ["16751", "20611", "2027-01-01"],
  ["16752", "20612", "2027-01-01"],
  ["16807", "22635", "2027-01-01"],
  ["16808", "22636", "2027-01-01"],
  ["20623", "16123", "2027-01-01"],
  ["20624", "16124", "2027-01-01"],
  ["20631", "26659", "2027-01-01"],
  ["20632", "26660", "2027-01-01"],
  ["20645", "26658", "2027-01-01"],
  ["20646", "26657", "2027-01-01"],
  ["20675", "16276", "2027-01-01"],
  ["20676", "16275", "2027-01-01"],
  ["22113", "11073", "2027-01-01"],
  ["22114", "11074", "2027-01-01"],
  ["22157", "11063", "2027-01-01"],
  ["22158", "11064", "2027-01-01"],
  ["22159", "11075", "2027-01-01"],
  ["22160", "11076", "2027-01-01"],
  ["22617", "16627", "2027-01-01"],
  ["22618", "16628", "2027-01-02"],
  ["22643", "16359", "2027-01-07"],
  ["22644", "16360", "2027-01-01"],
  ["22679", "16501", "2026-11-21"],
  ["22680", "16502", "2026-11-21"],
  ["22883", "18429", "2027-01-08"],
  ["22884", "18430", "2027-01-09"],
  ["56007", "66075", "2027-01-01"],
  ["56008", "66076", "2027-01-01"],
  ["56009", "66073", "2027-01-01"],
  ["56010", "66074", "2027-01-01"],
  ["56111", "66071", "2027-01-01"],
  ["56112", "66072", "2027-01-01"],
  ["56615", "56216", "2027-01-01"],
  ["56616", "56215", "2027-01-01"],
  ["56617", "56212", "2027-01-01"],
  ["56619", "56213", "2027-01-01"],
  ["56621", "56214", "2027-01-01"],
  ["56625", "56225", "2027-01-01"],
  ["56626", "56226", "2027-01-01"],
  ["56627", "56227", "2027-01-01"],
  ["56628", "56228", "2027-01-01"],
  ["56629", "56233", "2027-01-01"],
  ["56630", "56234", "2027-01-01"],
  ["56632", "56211", "2027-01-01"],
  ["66313", "56321", "2027-01-01"],
  ["76809", "56837", "2027-01-01"],
  ["76810", "56838", "2027-01-01"],
  ["76821", "56839", "2027-01-01"],
  ["76822", "56840", "2027-01-01"],
  ["76823", "56841", "2027-01-01"],
  ["76824", "56842", "2027-01-01"],
];
/** Printed under two numbers; the first is no longer painted on the train. The railway's list of December 2026 has only the second. */
const WAS: Record<string, string> = { "16505": "20685", "16506": "20686", "17381": "17391" };
export interface Renum { old: string; now: string; /** the first day it leaves under the new number (core/days.ts) */ from: number; day: string }
export function renumOf(net: Network, t: Train): Renum | null {
  const nos = [t.no, ...alsoNo(net, t)], r = LIST.find(([a, b]) => nos.includes(a) || nos.includes(b));
  return r ? { old: r[0], now: r[1], from: dayNo(Date.parse(`${r[2]}T12:00:00+05:30`)), day: new Date(`${r[2]}T06:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) } : null;
}
/** The number painted on the train that leaves its first station on a day. */
export const noAt = (net: Network, t: Train, start: number) => { const r = renumOf(net, t); return !r ? t.no : start >= r.from ? r.now : r.old; };
/** The kind of train that goes with that number: some become superfast with their new one, some stop being it. */
export const kindAt = (net: Network, t: Train, start: number) => {
  const no = noAt(net, t, start), fast = /^(12|2)/.test(no);
  return no === t.no ? t.typeLabel : fast && t.typeLabel === "Express" ? "Superfast" : !fast && t.typeLabel === "Superfast" ? "Express" : t.typeLabel;
};
/** All timetables of a number, old or new: one, or two when its times change on a day. */
export function byNo(net: Network, no: string): Train[] {
  const l = net.trains.filter((t) => t.no === no); if (l.length) return l;
  const o = LIST.find(([, b]) => b === no)?.[0] ?? WAS[no]; return o ? net.trains.filter((t) => t.no === o) : [];
}
/** Trains whose number, old or new, begins with these digits; each once. */
export const likeNo = (net: Network, digits: string) => net.trains.filter((t) => t.of === undefined && (t.no.startsWith(digits) || LIST.some(([a, b]) => a === t.no && b.startsWith(digits)) || Object.entries(WAS).some(([a, b]) => b === t.no && a.startsWith(digits))));
