import { effect } from "@preact/signals";
import { useMemo } from "preact/hooks";
import { sayKm, sayMins } from "../app/location";
import { nearStations, rail } from "../app/rail";
import { go, now } from "../app/state";
import { fmtTime } from "../core/format";
import { Board } from "../ui/kit";
import { isOld } from "./change";
import { dayAt, weekMinute } from "./parts";
import { board, DAY, indexOf } from "./plan";
import { LeaveRow, OnNow } from "./TrainsView";
import "./trains.css";
export { RidingView } from "./RidingView";
export { TrainsView } from "./TrainsView";
export { TrainView } from "./TrainView";

// the search's lists are made once, when the phone has nothing better to do
let warm = false;
effect(() => { const net = rail.value; if (net?.ready && !warm) { warm = true; setTimeout(() => indexOf(net), 900); } });

const SOON = 180; // minutes that count as "leaves soon"
/** For the first screen: the next trains worth taking from the station nearest to `at`. */
export function NextTrains({ at, n = 3, away }: { at: { lat: number; lon: number }; n?: number; /** what stands beside the board when `at` is not where you are */ away?: string }) {
  const net = rail.value, cell = `${at.lat.toFixed(3)},${at.lon.toFixed(3)}`, wk = weekMinute(now.value);
  const near = useMemo(() => nearStations(at, 1)[0] ?? null, [net, cell]);
  const rows = useMemo(() => (near && net?.ready ? board(net, near.station.i, wk, true) : []), [net, near?.station, wk]);
  if (!net) return null;
  if (!near) return <div class="tr rly-nextt"><OnNow /><p class="note">No railway station within 60 km.</p></div>;
  const soon = rows.filter((r) => r.dep - wk <= SOON).slice(0, n), first = rows[0], s = near.station, dec = isOld(net, soon.map((l) => l.train), Math.floor(wk / DAY));
  return <div class="tr rly-nextt"><OnNow />
    <button type="button" class="rly-nb1" aria-label={`Trains from ${s.name}`} onClick={() => go(`trains/from/${s.code}`)}><Board name={s.name} local={s.local.length > 22 ? "" : s.local} code={s.code} /><span class="num">{away ?? sayKm(near.km)}</span></button>
    {!net.ready ? <p class="note">Opening the timetable</p> : soon.length ? <div class="rly-list">{soon.map((l) => <LeaveRow key={`${l.train.no}${l.dep}`} net={net} l={l} wk={wk} short mark={!dec} />)}{dec && <p class="note">These are December’s times. The new ones of 1 January are not published yet.</p>}</div>
      : <p class="note">{first ? `No unreserved train soon. The next one leaves ${first.dep - wk < 1440 && Math.floor(first.dep / 1440) === Math.floor(wk / 1440) ? `at ${fmtTime(first.dep)}, in ${sayMins(first.dep - wk)}` : dayAt(first.dep, wk)}.` : "No unreserved train in the next 24 hours."}</p>}
  </div>;
}
