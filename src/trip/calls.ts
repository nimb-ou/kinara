// Which stays you rang, and what they said. An answer counts until ten the next morning.
import { call } from "../app/native";
import { kept } from "../app/store";
import { spotPath, type Spot } from "../app/types";
import { GROUPS } from "../places/cats";
export type Said = "room" | "full" | "none";
export interface Called { key: string; name: string; path: string; t: number; said?: Said; price?: string }
export const calls = kept<Called[]>("calls", []);
const H = 3_600_000, DAY = 24 * H;
/** A call after midnight still belongs to the evening before. */
export const until = (t: number) => (Math.floor((t + 1.5 * H) / DAY) + 1) * DAY + 4.5 * H;
/** One house has one number, however it is listed; a booking line has many houses. */
const keyOf = (s: Spot) => (s.central ? `${s.phone}/${s.name}` : (s.phone ?? ""));
export const calledTo = (s: Spot, now: number) => (s.phone ? calls.value.find((c) => c.key === keyOf(s) && now < until(c.t)) : undefined);
/** Ring a place. A stay is remembered, so that its answer can be noted. */
export function ring(s: Spot) {
  if (GROUPS[0].cats.includes(s.cat)) { const key = keyOf(s); calls.value = [{ key, name: s.name, path: spotPath(s), t: Date.now() }, ...calls.value.filter((c) => c.key !== key)].slice(0, 60); }
  call(s.phone!);
}
export const note = (c: Called, n: Partial<Called>) => (calls.value = calls.value.map((x) => (x.key === c.key ? { ...x, ...n } : x)));
