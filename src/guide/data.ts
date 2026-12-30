// The written guides (content/guide, built into d/guide.json by pipeline/guide.py).
import { signal } from "@preact/signals";
import { json, lazy } from "../app/data";
import { km } from "../app/location";
export interface Item { name: string; kind?: string; text?: string; phone?: string; /** its number is on Kerala Tourism's approved list */ appr?: number; /** the place's own website shows this number */ own?: number; /** two separate pages show it */ two?: number; /** another page gives this number */ alt?: string; web?: string; price?: string; hours?: string; veg?: "veg" | "both" | "nonveg"; band?: "low" | "mid" | "high"; good?: string[]; watch?: string[]; lat?: number; lon?: number; src?: string; /** phone also in the open listings */ ok?: 1; /** nobody could confirm that it runs */ doubt?: 1; swim?: "ok" | "care" | "no" }
export interface Town { id: string; name: string; state: string; /** the guide it belongs to; the first one has no name in the file */ area?: string; lat: number; lon: number; stations: string[]; tagline: string; about: string; known_for: string[]; arrive: { station?: string; km?: number; text: string; src?: string }[]; around: string[]; do: Item[]; eat: Item[]; drink?: Item[]; stay: Item[]; beaches?: Item[]; tips: string[]; src: string[] }
/** What a night costs for two, as far as a page says it. */
export const BANDS = { low: "Under ₹1,200", mid: "₹1,200 to 3,000", high: "Over ₹3,000" } as const;
export type Band = keyof typeof BANDS;
/** How sure its number is: "This number is …". */
export const numberIs = (i: Item) => (i.appr ? "on Kerala Tourism’s approved list" : i.own ? "also on its own website" : i.two ? "the same on two separate pages" : i.ok ? "from open map listings and not confirmed elsewhere" : "");
export const towns = signal<Town[]>([]);
export const loadGuide = () => lazy("guide", async () => (towns.value = await json<Town[]>("guide.json")));
export const townById = (id: string) => towns.value.find((t) => t.id === id) ?? null;
/** The guide towns nearest to a point, within `max` straight kilometres. */
export const townsNear = (at: { lat: number; lon: number }, max = 25) => towns.value.map((t) => ({ t, km: km(at, t) })).filter((x) => x.km <= max).sort((a, b) => a.km - b.km);
/** The guide town a station belongs to, if any. */
export const townOfStation = (code: string) => towns.value.find((t) => t.stations[0] === code) ?? towns.value.find((t) => t.stations.includes(code)) ?? null;
