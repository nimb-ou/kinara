// The train on the iPhone's locked screen. The page stands still while the phone is locked, so it hands the whole ride over
// once and again when something about it changes; ios/Kinara/Ride.swift does the rest. A browser and an older app do nothing with it.
import { ask, hear, native } from "../app/native";
import { sheet } from "../app/sheet";
import { go } from "../app/state";
import { dayNo } from "../core/days";
import type { Network, Train } from "../core/network";
import { noAt } from "./renum";
import type { Riding } from "./riding";

export interface LiveRide {
  no: string; name: string; /** 00:00 of the day it left its first station, ms */ start: number;
  /** from where you get on to the last one; times in ms, km along the line */ stops: { name: string; lat: number | null; lon: number | null; arr: number; dep: number; km: number }[];
  /** which of them is yours */ to: number; /** lat, lon, km of every station on the way, also those it only passes */ line: [number, number, number][]; /** seen moving off before its time */ gone: boolean;
}
const r2 = (n: number) => Math.round(n * 100) / 100, r5 = (n: number) => Math.round(n * 1e5) / 1e5;
/** Without a stop to get off at: the last one. */
export function rideOf(net: Network, t: Train, r: Pick<Riding, "start" | "from" | "to" | "gone">): LiveRide {
  const end = t.st.length - 1, from = Math.min(Math.max(0, r.from), end - 1), at = (m: number) => r.start + m * 60_000;
  const stops = [...t.st].slice(from).map((s, i) => { const x = net.stations[s], j = from + i; return { name: x.name, lat: x.lat, lon: x.lon, arr: at(j ? t.arr[j] : t.dep[0]), dep: at(j < end ? t.dep[j] : t.arr[end]), km: r2(t.km[j]) }; });
  const line = [...t.geom.st].map((s, i): [number, number, number] => [r5(net.stations[s].lat!), r5(net.stations[s].lon!), r2(t.geom.km[i])]).filter((p) => p[2] >= stops[0].km);
  return { no: noAt(net, t, dayNo(r.start)), name: t.name, start: r.start, stops, to: (r.to > from ? r.to : end) - from, line, gone: !!r.gone };
}
let sent = "";
/** Null: on no train. Only what changed goes over. */
export function onLocked(ride: LiveRide | null) {
  const now = JSON.stringify(ride);
  if (!native || now === sent) return;
  sent = now;
  void (ride ? ask("live.ride", { ...ride }) : ask("live.end"));
}
// a tap on the locked screen
hear("go", (p) => { if (p?.path === "riding" || p?.path === "record") { go(p.path); sheet.to("half"); } });
