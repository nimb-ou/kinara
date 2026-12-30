// Keeping the big files (map and roads, about 160 MB) on the phone, and noticing new versions of the app.
// public/sw.js answers from what is stored here. In the iPhone app every file is inside already and updates come through it.
import { signal } from "@preact/signals";
import { bytesOf, compare, cuts, isBig, keyOf, PIECE, pickBig, type FileList, type Need } from "../trip/files";
import { ask, hear, native } from "./native";
import { online, toast } from "./state";

export interface Off { step: "checking" | "none" | "part" | "old" | "pics" | "loading" | "waiting" | "done" | "error" | "unavailable"; have: number; total: number; /** map and roads are whole, whatever is still missing */ map?: boolean; why?: string }
export const off = signal<Off>({ step: "checking", have: 0, total: 0 });
/** The app itself (pages, trains, places, guide) is stored and opens without a network. */
export const appKept = signal(native);
export const appBytes = signal(0);
export const newVersion = signal(false);
export const space = signal<{ used: number; free: number; safe: boolean } | null>(null);
/** The iPhone app's own updates (docs/native.md). */
export const upd = signal<{ state: "" | "checking" | "none" | "available" | "offline" | "downloading" | "ready" | "failed"; done?: number; total?: number; current?: string }>({ state: "" });
export const inTab = !native && !matchMedia("(display-mode: standalone)").matches && !(navigator as any).standalone;
export const iPhone = /iPhone|iPad|iPod/.test(navigator.userAgent);

const base = new URL("./", document.baseURI).href, STORE = "kinara-data", can = !native && "caches" in window && "serviceWorker" in navigator && import.meta.env.PROD;
const store = () => caches.open(STORE);
const tellWorker = async () => (await navigator.serviceWorker.getRegistration())?.active?.postMessage("data");
const readSet = async (): Promise<FileList | null> => (await (await store()).match(`${base}set.json`))?.json() ?? null;
const writeSet = async (l: FileList) => { await (await store()).put(`${base}set.json`, new Response(JSON.stringify(l), { headers: { "Content-Type": "application/json" } })); await tellWorker(); };
const keptKeys = async () => (await (await store()).keys()).map((r) => decodeURIComponent(r.url.slice(base.length)));
const partKey = (p: string, h: string, from: number) => `${keyOf(p, h)}&at=${from}`;

let want: FileList | null = null, need: Need | null = null, stopper: AbortController | null = null, running = false;
export async function measure() {
  try { const e = await navigator.storage.estimate(); space.value = { used: e.usage ?? 0, free: Math.max(0, (e.quota ?? 0) - (e.usage ?? 0)), safe: await navigator.storage.persisted() }; } catch { /* not told */ }
}
/** Compare what is stored with the newest list of files. */
export async function check(): Promise<void> {
  if (native || running) return;
  if (!can) { off.value = { step: "unavailable", have: 0, total: 0 }; return; }
  try {
    let all: FileList | null = null;
    try { const r = await fetch(`${base}files.json`, { cache: "no-store" }); if (r.ok) all = await r.json(); } catch { /* no network and nothing stored yet */ }
    const set = await readSet();
    if (all) { want = pickBig(all); appBytes.value = bytesOf({ version: "", files: Object.fromEntries(Object.entries(all.files).filter(([p]) => !isBig(p))) }); } else want ??= set;
    if (!want) { off.value = { step: "error", have: 0, total: 0, why: online.value ? "The list of files could not be read." : "There is no network, so the list of files could not be read." }; return; }
    const keys = await keptKeys();
    need = compare(want, set, new Set(keys));
    if (need.use === want && set?.version !== want.version) await writeSet(want);
    const parts = need.missing.reduce((n, p) => n + cuts(want!.files[p].n).filter(([a]) => keys.includes(partKey(p, want!.files[p].h, a))).reduce((m, [a, b]) => m + b - a, 0), 0);
    if (need.state === "done") await tidy();
    off.value = { step: need.state === "none" && parts ? "part" : need.state, have: need.have + parts, total: need.total, map: ["old", "pics", "done"].includes(need.state) };
  } catch (e) { off.value = { ...off.value, step: "error", why: `The phone's storage could not be read (${(e as Error).message}).` }; }
  void measure();
}
/** Old pieces go only when a whole newer set is in use. */
async function tidy() {
  const c = await store(), good = new Set([...Object.entries(want!.files).map(([p, f]) => keyOf(p, f.h)), "set.json"]);
  for (const r of await c.keys()) if (!good.has(decodeURIComponent(r.url.slice(base.length)))) await c.delete(r);
}
const nap = (ms: number, s: AbortSignal) => new Promise<void>((ok) => { const t = setTimeout(ok, ms), go = () => { clearTimeout(t); ok(); }; s.addEventListener("abort", go, { once: true }); addEventListener("online", go, { once: true }); });
class Stop extends Error {}

/** One stretch of a file. A broken connection carries on from the byte it reached. */
async function stretch(path: string, h: string, from: number, to: number, whole: number, tell: (n: number) => void, s: AbortSignal): Promise<Blob> {
  const got: BlobPart[] = []; let n = 0;
  for (let tries = 0; ; tries++) {
    if (s.aborted) throw new Stop();
    const quiet = new AbortController(); let dog = 0;
    const pet = () => { clearTimeout(dog); dog = window.setTimeout(() => quiet.abort(), 30_000); };
    try {
      pet();
      const part = n > 0 || from > 0 || to < whole;
      const r = await fetch(`${base}${keyOf(path, h)}`, { cache: "no-store", signal: AbortSignal.any([s, quiet.signal]), headers: part ? { Range: `bytes=${from + n}-${to - 1}` } : {} });
      if (r.status === 404 || r.status === 416) throw new Error("changed");
      if (!r.ok) throw new Error(String(r.status));
      let skip = part && r.status === 200 ? from + n : 0; // a server that sends the whole file anyway
      const reader = r.body!.getReader();
      for (;;) {
        const { done, value } = await reader.read(); pet();
        if (done) break;
        let v = value; if (skip) { const k = Math.min(skip, v.length); skip -= k; v = v.subarray(k); }
        v = v.subarray(0, to - from - n); if (v.length) { got.push(v); n += v.length; tell(v.length); tries = 0; }
        if (n === to - from) { void reader.cancel().catch(() => {}); break; }
      }
      if (n !== to - from) throw new Error("short");
      return new Blob(got);
    } catch (e) {
      if (s.aborted) throw new Stop();
      if ((e as Error).message === "changed") throw e;
      off.value = { ...off.value, step: "waiting" };
      await nap(Math.min(30_000, 1000 * 2 ** tries), s);
    } finally { clearTimeout(dog); }
  }
}
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
/** Get everything that is missing. Safe to call again; what is already here is not fetched twice. */
export async function download(): Promise<void> {
  if (running || native) return;
  await check();
  if (!want || !need || need.state === "done" || !can) return;
  running = true; stopper = new AbortController(); localStorage.setItem("k.offline", "1");
  const s = stopper.signal, list = want, c = await store();
  void navigator.storage?.persist?.().then(measure);
  let lock: WakeLockSentinel | null = null;
  const hold = async () => { try { if (!document.hidden) lock = await navigator.wakeLock.request("screen"); } catch { /* not allowed: the text says to keep the app open */ } };
  void hold(); document.addEventListener("visibilitychange", hold);
  let have = off.value.have, shown = 0; const whole = off.value.map;
  const total = need.total, tell = (n: number) => { have += n; const t = performance.now(); if (t - shown > 200) { shown = t; off.value = { step: "loading", have, total, map: whole }; } };
  off.value = { step: "loading", have, total, map: whole };
  const todo = [...need.missing];
  const worker = async () => {
    for (let p: string | undefined; (p = todo.shift()); ) {
      const { h, n } = list.files[p], bits: Blob[] = [], ranges = cuts(n);
      for (const [a, b] of ranges) {
        const key = `${base}${partKey(p, h, a)}`, had = n > PIECE ? await c.match(key) : undefined;
        if (had) { bits.push(await had.blob()); continue; }
        const got = await stretch(p, h, a, b, n, tell, s);
        if (n > PIECE) await c.put(key, new Response(got));
        bits.push(got);
      }
      const body = new Blob(bits);
      if (body.size !== n || hex(await crypto.subtle.digest("SHA-256", await body.arrayBuffer())) !== h) { for (const [a] of ranges) await c.delete(`${base}${partKey(p, h, a)}`); throw new Error("changed"); }
      await c.put(`${base}${keyOf(p, h)}`, new Response(body, { headers: { "Content-Type": "application/octet-stream" } }));
      for (const [a] of ranges) if (n > PIECE) await c.delete(`${base}${partKey(p, h, a)}`);
      if (need?.use === list && !p.startsWith("p/")) await tellWorker(); // it looks for each photograph anew
    }
  };
  let why = "";
  try { await Promise.all([worker(), worker(), worker()]); await writeSet(list); }
  catch (e) {
    const x = e as Error; stopper.abort();
    if (!(x instanceof Stop)) why = x.name === "QuotaExceededError" ? "The phone has no room left for the files. Free some space and go on; what is here stays." : x.message === "changed" ? "The files changed while they were being fetched. Go on to get the new ones." : `It stopped: ${x.message}. What is here stays.`;
  }
  document.removeEventListener("visibilitychange", hold); void (lock as WakeLockSentinel | null)?.release().catch(() => {});
  running = false; await check();
  if (why && off.value.step !== "done") { localStorage.removeItem("k.offline"); off.value = { ...off.value, step: "error", why }; }
  if (off.value.step === "done") { localStorage.removeItem("k.offline"); toast("Everything is on the phone. Safar now works without a network."); }
}
export function pause() { localStorage.removeItem("k.offline"); stopper?.abort(); }
/** Take the big files off the phone again. */
export async function removeFiles() { pause(); await caches.delete(STORE); await caches.delete("kinara-pics"); await tellWorker(); need = null; await check(); }

// ---- new versions of the app
let reload = false;
export async function useNew() {
  if (native) { void ask("update.apply"); return; }
  const w = (await navigator.serviceWorker.getRegistration())?.waiting;
  if (!w) return location.reload();
  reload = true; w.postMessage("use");
}
/** Look for a newer version now. Answers what to tell the person. */
export async function lookForNew(): Promise<string> {
  if (native) {
    upd.value = { ...upd.value, state: "checking" };
    const r = await ask("update.check");
    upd.value = { state: r?.state ?? "offline", total: r?.bytes, current: r?.current };
    return r?.state === "available" ? "A new version can be fetched." : r?.state === "none" ? "This is the newest version." : "No answer. Try again when there is a network.";
  }
  if (!online.value) return "There is no network now.";
  const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : null;
  if (!reg) return "Updates work in the published app only.";
  try { await reg.update(); } catch { return "No answer. Try again when there is a better network."; }
  await check();
  return reg.waiting || reg.installing ? "A new version is on its way." : ["old", "pics"].includes(off.value.step) ? "There are new files to download." : "This is the newest version.";
}
export const getNew = async () => { upd.value = { ...upd.value, state: "downloading", done: 0 }; await ask("update.get"); };
const tell = () => toast("New version ready", "Use it", () => void useNew());
const found = () => { newVersion.value = true; tell(); };
/** Says when a newer version is on the phone: one that waits already, one being fetched at this moment (iPhone Safari begins that
 *  before the page's own code runs, so nobody would hear of it), and every later one. */
export function newer(reg: ServiceWorkerRegistration, say: () => void) {
  const heed = (w: ServiceWorker | null) => w?.addEventListener("statechange", () => { if (w.state === "installed" && reg.active) say(); });
  if (reg.waiting) say();
  heed(reg.installing);
  reg.addEventListener("updatefound", () => heed(reg.installing));
}
async function watch() {
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (reload) location.reload(); });
  // the first copy of the app may break off on a bad network: try again until it is whole (what arrived is kept)
  const again = setInterval(() => { if (online.value && !document.hidden) void navigator.serviceWorker.register("./sw.js").catch(() => {}); }, 20_000);
  const reg = await navigator.serviceWorker.ready;
  clearInterval(again);
  appKept.value = true;
  // It arrived the last time and waits: on opening, take it at once. Nothing is under way yet, and nobody has to catch a notice.
  if (reg.waiting && performance.now() < 5000) { void useNew(); await new Promise((r) => setTimeout(r, 3000)); }
  newer(reg, found);
  let last = Date.now();
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    if (newVersion.value) tell(); // it was missed the last time
    else if (online.value && Date.now() - last > 1800_000) { last = Date.now(); void reg.update().catch(() => {}); }
  });
  await check();
  if (localStorage.getItem("k.offline") && ["none", "part", "old", "pics"].includes(off.value.step)) void download(); // it was under way when the app closed
}
if (native) {
  off.value = { step: "done", have: 0, total: 0 };
  hear("update", (p) => { upd.value = { ...upd.value, state: p.state, done: p.done, total: p.total }; if (p.state === "ready") found(); });
  void ask("hello").then((r) => { if (r) upd.value = { ...upd.value, current: r.web }; });
} else if (can) { void watch(); void check(); }
else off.value = { step: "unavailable", have: 0, total: 0 };
