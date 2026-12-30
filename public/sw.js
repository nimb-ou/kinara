// Keeps Safar on the phone. Two stores:
//   kinara-app-<version>  the app, trains, places, guide and fonts. Filled whole when a version installs, used first after that.
//   kinara-pics           photographs that were on the screen once, for who has not fetched the big files.
//   kinara-data           the big map and road files and the photographs, put there by src/app/offline.ts. "set.json" in it says which files belong
//                         together, so a half-finished update never mixes old and new pieces.
// The next line is filled in by scripts/files.mjs; a new version makes the browser install this file again.
const VERSION = "dev";
const APP = `kinara-app-${VERSION}`, DATA = "kinara-data", BASE = new URL("./", self.location.href).href;
const big = (path) => path.startsWith("d/map/") || path.startsWith("p/") || path === "d/roads.bin.gz";
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

self.addEventListener("install", (e) => e.waitUntil((async () => {
  const listed = await fetch(`${BASE}files.json`, { cache: "no-store" });
  if (!listed.ok) throw new Error(`files.json ${listed.status}`);
  const list = await listed.clone().json();
  const cache = await caches.open(APP), old = [];
  for (const k of await caches.keys()) if (k.startsWith("kinara-app-") && k !== APP) { const c = await caches.open(k), l = await c.match(`${BASE}files.json`); if (l) old.push([c, (await l.json()).files]); }
  const todo = Object.keys(list.files).filter((p) => !big(p) && p !== "sw.js");
  const one = async (p) => {
    const { h } = list.files[p], url = BASE + p.split("/").map(encodeURIComponent).join("/");
    const had = await cache.match(url);
    if (had && had.headers.get("x-hash") === h) return;
    for (const [c, files] of old) if (files[p]?.h === h) { const r = await c.match(url); if (r) return cache.put(url, r); }
    const r = await fetch(url, { cache: "no-cache" });
    if (!r.ok) throw new Error(`${p} ${r.status}`);
    const body = await r.arrayBuffer();
    if (hex(await crypto.subtle.digest("SHA-256", body)) !== h) throw new Error(`${p} is from another version`);
    await cache.put(url, new Response(body, { headers: { "Content-Type": r.headers.get("Content-Type") ?? "application/octet-stream", "Content-Length": String(body.byteLength), "x-hash": h } }));
  };
  await Promise.all(Array.from({ length: 6 }, async () => { for (let p; (p = todo.shift()); ) await one(p); }));
  await cache.put(`${BASE}files.json`, listed);
})()));

self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("kinara-app-") && k !== APP) await caches.delete(k);
  const pics = await caches.open("kinara-pics"); // until December 2026 they came straight from Wikimedia: nothing asks for those any more
  for (const r of await pics.keys()) if (!r.url.startsWith(BASE)) await pics.delete(r);
  await self.clients.claim();
})()));

let set = null; // path -> hash, read once and again after offline.ts says it changed
const blobs = new Map(); // the pieces read last, so that each map tile does not open 8 MB again
self.addEventListener("message", (e) => {
  if (e.data === "use") self.skipWaiting();
  if (e.data === "data") { set = null; blobs.clear(); }
});
const readSet = () => (set ??= (async () => { const r = await (await caches.open(DATA)).match(`${BASE}set.json`); return r ? (await r.json()).files : {}; })().catch(() => { set = null; return {}; }));

async function piece(path) {
  const h = (await readSet())[path]?.h;
  if (!h) return null;
  const key = `${path}?h=${h}`;
  let b = blobs.get(key);
  if (!b) {
    b = caches.open(DATA).then((c) => c.match(`${BASE}${key}`)).then((r) => (r ? r.blob() : null));
    if (path.startsWith("d/map/")) { blobs.set(key, b); if (blobs.size > 5) blobs.delete(blobs.keys().next().value); }
  } else { blobs.delete(key); blobs.set(key, b); }
  const v = await b.catch(() => null);
  if (!v) blobs.delete(key);
  return v;
}
async function data(req, path) {
  let b = await piece(path), r = null;
  if (!b) {
    // Not found: it was never kept, or the phone's store did not answer. Ask the network, and the store again meanwhile:
    // on a train the network often neither answers nor fails.
    const net = fetch(req).then((x) => { r = x; if (!x.ok) throw x; return x; });
    const again = (async () => { for (const ms of [120, 500, 1500]) { await new Promise((go) => setTimeout(go, ms)); set = null; const p = await piece(path); if (p) return p; } throw new Error("not kept"); })();
    const first = await Promise.any([net, again]).catch(() => null);
    if (first instanceof Response) return first;
    if (!first) return r ?? Response.error();
    b = first;
  }
  const type = path.endsWith(".json") ? "application/json" : "application/octet-stream";
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("Range") ?? "");
  if (!m || (!m[1] && !m[2])) return new Response(b, { headers: { "Content-Type": type, "Content-Length": String(b.size), "Accept-Ranges": "bytes" } });
  const from = m[1] ? Number(m[1]) : Math.max(0, b.size - Number(m[2])), to = m[1] && m[2] ? Math.min(Number(m[2]), b.size - 1) : b.size - 1;
  if (from > to) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${b.size}` } });
  return new Response(b.slice(from, to + 1), { status: 206, headers: { "Content-Type": type, "Content-Length": String(to - from + 1), "Content-Range": `bytes ${from}-${to}/${b.size}`, "Accept-Ranges": "bytes" } });
}
/** The list of files: the newest there is, or the one that came with this version. */
async function list() {
  const mine = () => caches.open(APP).then((c) => c.match(`${BASE}files.json`));
  try { const r = await fetch(`${BASE}files.json`, { cache: "no-store", signal: AbortSignal.timeout(8000) }); if (r.ok) return r; } catch { /* no network */ }
  return (await mine()) ?? Response.error();
}
/** A photograph: from the big files, or kept since it was seen, the newest 900. */
async function picture(req, path) {
  const b = await piece(path);
  if (b) return new Response(b, { headers: { "Content-Type": "image/avif", "Content-Length": String(b.size) } });
  const c = await caches.open("kinara-pics"), had = await c.match(req.url);
  if (had) return had;
  const r = await fetch(req).catch(() => Response.error());
  if (r.ok) try { await c.put(req.url, r.clone()); const k = await c.keys(); for (const old of k.slice(0, Math.max(0, k.length - 900))) void c.delete(old); } catch { /* no room on the phone: it is shown all the same */ }
  return r;
}
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || !u.href.startsWith(BASE)) return;
  const path = decodeURIComponent(u.href.slice(BASE.length).split(/[?#]/)[0]);
  if (u.searchParams.has("h")) return; // offline.ts fetching a piece: straight to the network
  if (path === "files.json") return e.respondWith(list());
  if (path.startsWith("p/")) return e.respondWith(picture(e.request, path));
  if (big(path)) return e.respondWith(data(e.request, path));
  e.respondWith((async () => {
    const c = await caches.open(APP);
    const r = await c.match(e.request.mode === "navigate" ? `${BASE}index.html` : `${BASE}${path.split("/").map(encodeURIComponent).join("/")}`);
    return r ?? fetch(e.request);
  })());
});
