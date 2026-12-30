// Free pictures of sights from Wikimedia Commons (pipeline/photos.py). Small copies are part of the app, in public/p, so they are there without a network.
import { signal } from "@preact/signals";
import { json, lazy } from "../app/data";
import type { Spot } from "../app/types";
type Raw = { by: string[]; lic: [string, string][]; rows: Record<string, [key: string, file: string, by: number, lic: number, shape: number]> };
export interface Photo { src: string; by: string; lic: string; licUrl: string; page: string; /** width by height */ shape: number }
const raw = signal<Raw | null>(null);
export const loadPhotos = () => lazy("photos", async () => (raw.value = await json<Raw>("photos.json.gz")));
/** "Worth a stop" is a promise: a place that somebody wrote about or photographed, or a kind worth it by itself. The many small temples, churches and parks of the map stay under Sights. */
const ITSELF = new Set(["beach", "lighthouse", "fort", "museum", "waterfall"]);
export const worthIt = (s: Spot) => ITSELF.has(s.cat) || !!(s.text || s.wiki || photoOf(s.id));
export function photoOf(id: string | undefined): Photo | null {
  const d = raw.value, r = id ? d?.rows[id] : undefined; if (!d || !r) return null;
  const [key, file, by, lic, shape] = r;
  return { src: `./p/${key}.avif`, by: d.by[by], lic: d.lic[lic][0], licUrl: d.lic[lic][1], page: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file)}`, shape: shape / 100 };
}
