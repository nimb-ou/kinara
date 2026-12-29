// The railway: every station and train, loaded once, and which stations are near.
import { signal } from "@preact/signals";
import { applyPathsSoftly, applyTimetableSoftly, decodeStations, type MetaFile, type Network, type Place, type Station, type TrainsFile } from "../core/network";
import { bytes, json, lazy } from "./data";
import { km } from "./location";
/** null until stations are known; `rail.value.ready` once the timetable is in. A new object is set at each step. */
export const rail = signal<Network | null>(null);
/** Second opinion on the times: train -> stops compared, and the other time (minutes of the day) where it differs by more than 5 minutes. */
export const second = signal<Record<string, [number, Record<string, number>]>>({});
export const loadRail = () => lazy("trains", async () => {
  const meta = await json<MetaFile>("rail/meta.json.gz");
  const net = decodeStations(meta);
  rail.value = net;
  const [tt, names, paths] = await Promise.all([bytes("rail/timetable.bin.gz"), json<TrainsFile>("rail/trains.json.gz"), bytes("rail/paths.bin.gz")]);
  await applyTimetableSoftly(net, meta, tt, names);
  rail.value = { ...net };
  const full = rail.value;
  void json<typeof second.value>("rail/second.json").then((s) => (second.value = s)).catch(() => {});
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
