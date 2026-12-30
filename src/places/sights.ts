// Sights with a story: pictured things from Wikidata with the first sentences of their Wikipedia article (pipeline/sights.py).
import { signal } from "@preact/signals";
import { json, lazy } from "../app/data";
import type { Spot } from "../app/types";
type Raw = { seen: string; cats: string[]; words: string[]; rows: [name: string, cat: number, word: number, lat: number, lon: number, fame: number, local: string, text: string, article: string, flags: number, id: string][] };
export const sights = signal<Spot[]>([]);
export const loadSights = () => lazy("sights", async () => {
  const d = await json<Raw>("sights.json.gz");
  return (sights.value = d.rows.map(([name, c, w, lat, lon, fame, local, text, article, flags, id]) => ({ name, cat: d.cats[c], word: d.words[w], lat: lat / 1e5, lon: lon / 1e5, score: 0.8 + fame / 60, fame: fame / 100, local: local || undefined, text: text || undefined, wiki: article || undefined, single: !(flags & 1) || undefined, big: !!(flags & 2) || undefined, id })));
});
