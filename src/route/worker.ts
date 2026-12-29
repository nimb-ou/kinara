// Holds the road graph away from the page, so nothing on screen ever waits for it. Loaded once, on the first question.
import { Roads, type LatLon, type Mode, type Way, type Why } from "./graph";
export interface Ask { id: number; url: string; from: LatLon; to: LatLon; mode: Mode }
export type Answer = { id: number; way: Way | Why | "missing"; error?: string } | { part: number };
const say = (m: Answer) => (self as unknown as { postMessage(m: Answer): void }).postMessage(m);
let roads: Promise<Roads> | null = null;

async function load(url: string) {
  const r = await fetch(url);
  if (!r.ok || !r.body) throw new Error(`roads: ${r.status}`);
  // some servers unpack .gz on the way and some do not: the first bytes tell
  const raw = r.body.getReader(), first = await raw.read(), zipped = first.value?.[0] === 0x1f && first.value[1] === 0x8b;
  const body = new ReadableStream<Uint8Array<ArrayBuffer>>({ start(c) { if (first.value) c.enqueue(first.value); }, async pull(c) { const { done, value } = await raw.read(); if (done) c.close(); else c.enqueue(value); } });
  const reader = (zipped ? body.pipeThrough(new DecompressionStream("gzip")) : body).getReader();
  // the first bytes say how long the whole is, so it is written once into its final place: no second copy in memory
  let head = new Uint8Array(0), all: Uint8Array<ArrayBuffer> | null = null, n = 0, said = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (all) { all.set(value, n); n += value.length; }
    else {
      const j: Uint8Array<ArrayBuffer> = new Uint8Array(head.length + value.length); j.set(head); j.set(value, head.length); head = j;
      if (head.length < 20) continue;
      const [N, E, S, T] = new Uint32Array(head.buffer.slice(4, 20)), up = (x: number) => x + (-x & 3);
      all = new Uint8Array(20 + 8 * N + 4 * (N + 1) + 12 * E + up(2 * E) + 2 * up(E) + up(S) + T);
      all.set(head); n = head.length;
    }
    const part = all ? n / all.length : 0; if (part - said > 0.04) say({ part: (said = part) });
  }
  if (!all || n !== all.length) throw new Error("roads: the file is cut short");
  return new Roads(all.buffer);
}
self.addEventListener("message", async (ev) => {
  const q = (ev as MessageEvent<Ask>).data;
  try {
    roads ??= load(q.url);
    const r = await roads;
    say({ part: 1 });
    say({ id: q.id, way: r.find(q.from, q.to, q.mode) });
  } catch (e) { roads = null; say({ id: q.id, way: "missing", error: String(e) }); }
});
