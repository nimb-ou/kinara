// The new timetable of 1 January 2027, as far as the railways have published it: what to say, and where.
import type { ComponentChildren } from "preact";
import { change } from "../app/rail";
import { go } from "../app/state";
import { dayMs, isoDay } from "../core/days";
import type { Network, Train } from "../core/network";
import { Btn, Icon } from "../ui/kit";

/** Southern Railway has not published its new times station by station. South Western Railway has, for its own. */
export const SOUTH = new Set(["Keralam", "Tamil Nadu", "Puducherry"]);
/** The first day of the new times, counted as in core/days.ts; Infinity while not loaded. */
export const changeDay = () => (change.value ? change.value.day + 3 : Infinity);
export const dayQuery = (d: number) => isoDay(new Date(dayMs(d) + 43_200_000));
const Box = ({ children }: { children: ComponentChildren }) => <div class="warnbox"><Icon n="warning" /><div>{children}</div></div>;

/** Over a list of trains from a station of the south, for a day after the change. */
export function StationChange({ state, name, day, today }: { state: string; name: string; day: number; today: number }) {
  if (!SOUTH.has(state) || !change.value) return null;
  if (day >= changeDay()) return <details class="rly-late"><summary><Icon n="warning" size={20} /><span>December’s times. The new ones are not published yet.</span><Icon n="caret-down" size={16} /></summary>
    <p>A new timetable starts on 1 January 2027. The railway has not said yet which trains at {name} move. Of the changes known so far, half are under 10 minutes and one in ten is over half an hour. Trains that say “new time” already have theirs. Be there early and check on 139.</p></details>;
  return changeDay() - today <= 7 ? <p class="note rly-soon">New times start on 1 January. Choose that day to see what is known.</p> : null;
}
/** On a train's own page. */
export function TrainChange({ net, t, day, from }: { net: Network; t: Train; day: number; from: string }) {
  const c = change.value, on = changeDay();
  if (!c) return null;
  const south = [...t.st].some((s) => SOUTH.has(net.stations[s].state)), quick = c.faster[t.no], later = net.trains.some((x) => x.of === t.i);
  if (day < on) {
    if (on - day > 14) return null;
    return later ? <Box>From 1 January 2027 it runs to other times. <Btn onTap={() => go(`train/${t.no}?from=${from}&on=${dayQuery(on)}`)}>See the new times</Btn></Box>
      : quick ? <Box>From 1 January 2027 it takes {quick} minutes less. At which stops is not published yet.</Box> : null;
  }
  const press = t.told?.includes(2), list = t.told?.includes(1);
  if (t.told) return <Box>{list ? "New times from 1 January 2027. Stops marked “new time” are from the railway’s own list." : "New times from 1 January 2027."}{press && " A time marked “from a newspaper” is not from the railway itself."} The other stops still show December’s time and may have moved{quick ? `: the railway says the whole run takes ${quick} minutes less` : ""}. Check on 139 or at the station.</Box>;
  if (c.unread.includes(t.no)) return <Box>The railway lists new times for this train from 1 January 2027, but they could not be read for certain. These are December’s. Check on 139 or at the station.</Box>;
  if (quick) return <Box>Since 1 January 2027 it takes {quick} minutes less. At which stops is not published yet, so these are December’s times. Be there early, and check on 139.</Box>;
  return south ? <Box>A new timetable starts on 1 January 2027, and no new times for this train are published yet. These are December’s. Be there early, and check on 139.</Box> : null;
}
/** Beside a stop. */
export const toldWord = (t: Train, j: number) => (["", "new time", "new time, from a newspaper", ""] as const)[t.told?.[j] ?? 0];
