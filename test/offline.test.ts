import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
/** public/sw.js run by hand, with a store on the phone that does not answer the first times. */
function ask(o: { busy?: number; online?: boolean; kept?: boolean; /** connected, but nothing ever comes */ hangs?: boolean }, range?: string): Promise<Response> {
  const on: Record<string, (e: unknown) => void> = {}, base = "https://x.test/kinara/", path = "d/map/overview.00"; let n = 0;
  const store = { match: async (u: string) => (o.kept === false ? undefined : u === `${base}set.json` ? new Response(JSON.stringify({ files: { [path]: { h: "abc", n: 5 } } })) : u === `${base}${path}?h=abc` ? new Response("hello") : undefined) };
  const caches = { open: async () => { if (n++ < (o.busy ?? 0)) throw new Error("busy"); return store; }, keys: async () => [] };
  const fetch = async () => { if (o.hangs) await new Promise(() => {}); if (!o.online) throw new TypeError("no network"); return new Response("from the network"); };
  new Function("self", "caches", "fetch", readFileSync("public/sw.js", "utf8"))({ location: { href: `${base}sw.js` }, addEventListener: (k: string, f: (e: unknown) => void) => (on[k] = f) }, caches, fetch);
  return new Promise((ok, no) => on.fetch({ request: new Request(`${base}${path}`, range ? { headers: { Range: range } } : undefined), respondWith: (p: Promise<Response>) => Promise.resolve(p).then(ok, no) }));
}
describe("the map without a network", () => {
  it("comes from the phone, whole or in parts", async () => { expect(await (await ask({})).text()).toBe("hello"); const r = await ask({}, "bytes=1-3"); expect([r.status, await r.text()]).toEqual([206, "ell"]); });
  it("is asked for again when the phone's store does not answer at first", async () => { expect(await (await ask({ busy: 1 })).text()).toBe("hello"); expect(await (await ask({ busy: 2 }, "bytes=0-1")).text()).toBe("he"); });
  it("does not wait for a network that never answers", async () => { expect(await (await ask({ busy: 1, hangs: true })).text()).toBe("hello"); });
  it("comes from the network when it is not kept, and fails plainly when there is none", async () => { expect(await (await ask({ kept: false, online: true })).text()).toBe("from the network"); expect((await ask({ kept: false })).type).toBe("error"); });
});
