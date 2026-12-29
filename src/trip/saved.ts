import { kept } from "../app/store";
import { spotKey, type Spot } from "../app/types";
export interface Saved extends Spot { at: number; note?: string }
export const saved = kept<Saved[]>("saved", []);
export const isSaved = (s: Spot) => saved.value.some((x) => spotKey(x) === spotKey(s));
export function toggleSaved(s: Spot) { const k = spotKey(s); saved.value = isSaved(s) ? saved.value.filter((x) => spotKey(x) !== k) : [{ ...s, at: Date.now() }, ...saved.value]; }
