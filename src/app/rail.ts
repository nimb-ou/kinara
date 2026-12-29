// The railway: every station and train, loaded once, and which stations are near.
import { signal } from "@preact/signals";
import { applyNext, applyPathsSoftly, applyTimetableSoftly, decodeStations, type MetaFile, type NextFile, type Network, type Place, type Station, type TrainsFile } from "../core/network";
import { bytes, json, lazy } from "./data";
import { km } from "./location";
/** null until stations are known; `rail.value.ready` once the timetable is in. A new object is set at each step. */
export const rail = signal<Network | null>(null);
/** What is known of the next change of timetable; its trains are in `rail` already. */
export const change = signal<NextFile | null>(null);
export const loadRail = () => lazy("trains", async () => {
  const meta = await json<MetaFile>("rail/meta.json.gz");
  const net = decodeStations(meta);
  rail.value = net;
  const [tt, names, paths, next] = await Promise.all([bytes("rail/timetable.bin.gz"), json<TrainsFile>("rail/trains.json.gz"), bytes("rail/paths.bin.gz"), json<NextFile>("rail/next.json.gz")]);
  await applyTimetableSoftly(net, meta, tt, names);
  applyNext(net, next);
  change.value = next;
  rail.value = { ...net };
  const full = rail.value;
  await applyPathsSoftly(full, paths);
  rail.value = { ...full };
  return rail.value;
});
export interface Near { station: Station; place: Place; km: number }
/** Stations by straight-line distance; `trains` is how many must stop there. */
export function nearStations(at: { lat: number; lon: number }, n = 5, minHalts = 1, maxKm = 60): Near[] {
  const net = rail.value;
  if (!net) return [];
  const out: Near[] = [];
  for (const s of net.stations) {
    if (s.lat === null || s.lon === null || s.halts < minHalts || Math.abs(s.lat - at.lat) > maxKm / 110) continue;
    const d = km(at, s as { lat: number; lon: number });
    if (d <= maxKm) out.push({ station: s, place: net.placeOf[s.i], km: d });
  }
  return out.sort((a, b) => a.km - b.km).slice(0, n);
}
export const stationBy = (code: string) => rail.value?.stations.find((s) => s.code === code) ?? null;
