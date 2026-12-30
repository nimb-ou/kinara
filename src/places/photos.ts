// Free pictures of sights (pipeline/photos.py). They come from Wikimedia Commons while there is a network, and stay on the phone once seen (public/sw.js).
import { signal } from "@preact/signals";
import { json, lazy } from "../app/data";
import type { Spot } from "../app/types";
type Raw = { by: string[]; lic: [string, string][]; rows: Record<string, [hash: string, file: string, by: number, lic: number, shape: number, big: number]> };
export interface Photo { list: string; large: string; by: string; lic: string; licUrl: string; page: string; /** width by height */ shape: number }
const raw = signal<Raw | null>(null);
export const loadPhotos = () => lazy("photos", async () => (raw.value = await json<Raw>("photos.json.gz")));
/** "Worth a stop" is a promise: a place that somebody wrote about or photographed, or a kind worth it by itself. The many small temples, churches and parks of the map stay under Sights. */
const ITSELF = new Set(["beach", "lighthouse", "fort", "museum", "waterfall"]);
export const worthIt = (s: Spot) => ITSELF.has(s.cat) || !!(s.text || s.wiki || photoOf(s.id));
export function photoOf(id: string | undefined): Photo | null {
  const d = raw.value, r = id ? d?.rows[id] : undefined; if (!d || !r) return null;
  const [h, file, by, lic, shape, big] = r, name = encodeURIComponent(file), small = new TextEncoder().encode(file).length > 160 ? `thumbnail.${file.slice(file.lastIndexOf(".") + 1).toLowerCase()}` : name; // as Commons itself shortens very long names
  const at = (w: number) => `https://upload.wikimedia.org/wikipedia/commons/thumb/${h[0]}/${h}/${name}/${w}px-${small}`;
  return { list: at(500), large: at(big ? 960 : 500), by: d.by[by], lic: d.lic[lic][0], licUrl: d.lic[lic][1], page: `https://commons.wikimedia.org/wiki/File:${name}`, shape: shape / 100 };
}
