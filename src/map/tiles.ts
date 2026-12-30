// The offline basemap: three PMTiles files (all of India in outline, the south, the coast in full) cut into 8 MB pieces (scripts/pack.mjs), read piece by piece with Range
// requests. The same code reads them from the phone and, before they are downloaded, from the network.
import { PMTiles, type RangeResponse, type Source } from "pmtiles";
import { json, lazy, urlOf } from "../app/data";
export interface Parts { files: Record<string, { size: number; part: number; n: number }> }
const PARTS = () => lazy("map", () => json<Parts>("map/parts.json"));
class PartSource implements Source {
  constructor(private name: string) {}
  getKey() { return this.name; }
  async getBytes(offset: number, length: number, signal?: AbortSignal): Promise<RangeResponse> {
    const f = (await PARTS()).files[this.name];
    const end = Math.min(offset + length, f.size), out = new Uint8Array(end - offset), jobs: Promise<void>[] = [];
    for (let i = Math.floor(offset / f.part); i * f.part < end; i++) {
      const a = Math.max(offset, i * f.part), b = Math.min(end, (i + 1) * f.part);
      jobs.push(fetch(urlOf(`map/${this.name}.${String(i).padStart(2, "0")}`), { headers: { Range: `bytes=${a - i * f.part}-${b - i * f.part - 1}` }, signal }).then(async (r) => {
        if (!r.ok) throw new Error(`map ${r.status}`);
        let d = new Uint8Array(await r.arrayBuffer());
        if (r.status === 200 && d.length !== b - a) d = d.subarray(a - i * f.part, b - i * f.part); // a server without ranges
        out.set(d, a - offset);
      }));
    }
    await Promise.all(jobs);
    return { data: out.buffer };
  }
}
const far = new PMTiles(new PartSource("overview")), close = new PMTiles(new PartSource("coast"));
export async function tile(z: number, x: number, y: number, signal: AbortSignal) {
  const r = await (z <= 10 ? far : close).getZxy(z, x, y, signal);
  return new Uint8Array(r?.data ?? new ArrayBuffer(0));
}
const india = new PMTiles(new PartSource("india"));
/** Land, water, main roads and towns outside the south. A phone that still has the map files from before does not have it. */
export async function outline(z: number, x: number, y: number, signal: AbortSignal) {
  const r = (await PARTS()).files.india ? await india.getZxy(z, x, y, signal) : null;
  return new Uint8Array(r?.data ?? new ArrayBuffer(0));
}
