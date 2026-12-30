// Which big files the phone still needs. Plain functions (test/trip.test.ts); src/app/offline.ts does the fetching.
export interface FileList { version: string; files: Record<string, { h: string; n: number }> }
export const isBig = (path: string) => path.startsWith("d/map/") || path.startsWith("p/") || path === "d/roads.bin.gz";
/** Photographs come with the big files, but the map is whole without them. */
const photo = (path: string) => path.startsWith("p/");
export const pickBig = (l: FileList): FileList => ({ version: l.version, files: Object.fromEntries(Object.entries(l.files).filter(([p]) => isBig(p))) });
/** The name a file is kept under: the hash makes a changed file a different one. */
export const keyOf = (path: string, h: string) => `${path}?h=${h}`;
export const bytesOf = (l: FileList) => Object.values(l.files).reduce((n, f) => n + f.n, 0);
/** Small enough that a break on a slow network loses little. */
export const PIECE = 2 * 1024 * 1024;
/** A file larger than a piece is fetched in ranges: [first byte, byte after the last]. */
export const cuts = (n: number): [number, number][] => Array.from({ length: Math.max(1, Math.ceil(n / PIECE)) }, (_, i) => [i * PIECE, Math.min(n, (i + 1) * PIECE)]);
export interface Need { state: "none" | "part" | "old" | "pics" | "done"; missing: string[]; have: number; total: number; /** the set the map should be read from now */ use: FileList | null }
/**
 * What is there against what is wanted. `pics`: map and roads are whole, photographs are missing.
 * `old`: an earlier set with a whole map, which stays in use until the new map is whole.
 * An incomplete set is replaced at once, so pieces of two versions are never read together.
 */
export function compare(want: FileList, set: FileList | null, kept: Set<string>): Need {
  const has = (l: FileList, p: string) => kept.has(keyOf(p, l.files[p].h));
  const paths = Object.keys(want.files), missing = paths.filter((p) => !has(want, p)), total = bytesOf(want), have = total - missing.reduce((n, p) => n + want.files[p].n, 0);
  if (!missing.length) return { state: "done", missing, have, total, use: want };
  const whole = (l: FileList) => { const m = Object.keys(l.files).filter((p) => !photo(p)); return m.length > 0 && m.every((p) => has(l, p)); };
  if (whole(want)) return { state: "pics", missing, have, total, use: want };
  if (set && whole(set)) return { state: "old", missing, have, total, use: set };
  return { state: have > 0 ? "part" : "none", missing, have, total, use: want };
}
export const sayMB = (n: number) => (n < 1e5 ? "0 MB" : n < 1e7 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.round(n / 1e6).toLocaleString("en-IN")} MB`);
