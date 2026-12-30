// The files the app is made of. They come from the phone when downloaded (public/sw.js or the iPhone app), else the network.
import { signal } from "@preact/signals";
const BASE = new URL("./d/", document.baseURI).href;
export const urlOf = (name: string) => BASE + name;
export async function bytes(name: string): Promise<ArrayBuffer> {
  const r = await fetch(urlOf(name));
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  const raw = await r.arrayBuffer(), h = new Uint8Array(raw, 0, Math.min(2, raw.byteLength));
  if (h[0] !== 0x1f || h[1] !== 0x8b) return raw; // plain, or already unpacked by the server
  return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}
export const json = async <T,>(name: string): Promise<T> => JSON.parse(new TextDecoder().decode(await bytes(name)));
/** Which big files failed, for a plain message with a way to try again. */
export const failed = signal<Record<string, string>>({});
/** Before trying again: the page waits for the new answer and does not show the old failure. */
export const forget = (...keys: string[]) => { failed.value = Object.fromEntries(Object.entries(failed.peek()).filter(([k]) => !keys.includes(k))); };
const once = new Map<string, Promise<any>>();
/** Load a thing once; a failure is forgotten so the next call tries again. */
export function lazy<T>(key: string, make: () => Promise<T>): Promise<T> {
  let p = once.get(key);
  if (!p) {
    p = make().then((v) => { if (failed.value[key]) { const { [key]: _, ...rest } = failed.value; failed.value = rest; } return v; });
    p.catch((e) => { once.delete(key); failed.value = { ...failed.value, [key]: String(e?.message ?? e) }; });
    once.set(key, p);
  }
  return p;
}
