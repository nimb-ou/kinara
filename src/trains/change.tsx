// The new timetable of 1 January 2027, as far as the railways have published it: what to say, and where.
import type { ComponentChildren } from "preact";
import { change } from "../app/rail";
import { go } from "../app/state";
import { dayMs, isoDay } from "../core/days";
import type { Network, Train } from "../core/network";
import { Icon } from "../ui/kit";

/** Southern Railway has not published its new times station by station. South Western Railway has, for its own. */
export const SOUTH = new Set(["Keralam", "Tamil Nadu", "Puducherry"]);
/** The first day of the new times, counted as in core/days.ts; Infinity while not loaded. */
export const changeDay = () => (change.value ? change.value.day + 3 : Infinity);
export const dayQuery = (d: number) => isoDay(new Date(dayMs(d) + 43_200_000));
const Box = ({ children }: { children: ComponentChildren }) => <div class="warnbox"><Icon n="warning" /><div>{children}</div></div>;

const south = (net: Network, t: Train) => [...t.st].some((s) => SOUTH.has(net.stations[s].state));
/** A train of the south that may have moved on 1 January without a word: its times are December's. */
const old = (net: Network, t: Train, day: number) => !!change.value && day >= changeDay() && !t.told && south(net, t);
/** A list where most trains are like that gets one notice; in any other list each such train is marked. */
const most = (trains: Train[], is: (t: Train) => boolean) => trains.filter(is).length * 2 > trains.length;
export const isOld = (net: Network, trains: Train[], day: number) => most(trains, (t) => old(net, t, day));
/** Over a list of trains, for a day after the change. */
export function StationChange({ net, trains, name, day, today }: { net: Network; trains: Train[]; name: string; day: number; today: number }) {
  if (!change.value || !most(trains, (t) => south(net, t)) || (day >= changeDay() && !isOld(net, trains, day))) return null;
  if (day >= changeDay()) return <details class="rly-dec"><summary><Icon n="warning" size={20} /><span>December’s times. The new ones are not published yet.</span><Icon n="caret-down" size={16} /></summary>
    <p>A new timetable starts on 1 January 2027. The railway has not said yet which trains at {name} move. Of the changes known so far, half are under 10 minutes and one in ten is over half an hour. Trains that say “new time” already have theirs. Be there early and check on 139.</p></details>;
  return changeDay() - today <= 7 ? <p class="note rly-soon">New times start on 1 January. Choose that day to see what is known.</p> : null;
}
const dayWords = (d: number) => new Date(dayMs(d) + 43_200_000).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
/** On a train's own page. */
export function TrainChange({ net, t, day, from }: { net: Network; t: Train; day: number; from: string }) {
  const c = change.value;
  if (!c) return null;
  const later = net.trains.find((x) => x.of === t.i), on = later?.since ?? (t.told ? t.since : changeDay()), quick = c.faster[t.no];
  // today's times are right: said quietly, and only when the change is near
  if (day < on) {
    if (on - day > 14 || (!later && !quick)) return null;
    return <p class="note rly-soon">{later ? <>These times hold until {dayWords(on - 1)}. <button type="button" class="rly-more in" onClick={() => go(`train/${t.no}?from=${from}&on=${dayQuery(on)}&new=1`)}>See the new times</button></> : `From ${dayWords(on)} it takes ${quick} minutes less. At which stops is not published yet.`}</p>;
  }
  const press = t.told?.includes(2), list = t.told?.includes(1);
  if (t.told?.includes(4)) return <Box>Other times at some stops since it got its new number on {dayWords(on)}. The rest may move too. Check on 139 or at the station.</Box>;
  if (t.told) return <Box>{list ? "New times from 1 January 2027. Stops marked “new time” are from the railway’s own list." : "New times from 1 January 2027."}{press && " A time marked “from a newspaper” is not from the railway itself."} The other stops still show December’s time and may have moved{quick ? `: the railway says the whole run takes ${quick} minutes less` : ""}. Check on 139 or at the station.</Box>;
  if (c.unread.includes(t.no)) return <Box>The railway lists new times for this train from 1 January 2027, but they could not be read for certain. These are December’s. Check on 139 or at the station.</Box>;
  if (quick) return <Box>Since 1 January 2027 it takes {quick} minutes less. At which stops is not published yet, so these are December’s times. Be there early, and check on 139.</Box>;
  return south(net, t) ? <Box>A new timetable starts on 1 January 2027, and no new times for this train are published yet. These are December’s. Be there early, and check on 139.</Box> : null;
}
/** The same for a row in a list, where nothing else says it. `day`: in a list without a notice, to mark December's times. */
export const timeWord = (net: Network, t: Train, j: number, day?: number) => (t.approx[j] ? "estimated time" : toldWord(t, j) || (day !== undefined && old(net, t, day) ? "December’s time" : ""));
/** The time at this stop is December's, on a day when a new timetable holds: it may have moved. */
export const mayMove = (net: Network, t: Train, j: number, day: number) => !!change.value && day >= changeDay() && !toldWord(t, j) && (!!t.told || south(net, t));
/** Beside a stop. */
export const toldWord = (t: Train, j: number) => (["", "new time", "new time, from a newspaper", "", "new time"] as const)[t.told?.[j] ?? 0];
