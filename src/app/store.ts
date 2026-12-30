// Things you make (saved places, plans, notes, tracks) stay on the phone. Small ones are signals kept in
// localStorage and, in the iPhone app, copied to a file; big ones go to IndexedDB.
import { effect, signal, type Signal } from "@preact/signals";
import { ask, native } from "./native";

const all = new Map<string, Signal<any>>();
/** A signal that is still there next time: const saved = kept<Saved[]>("saved", []) */
export function kept<T>(key: string, initial: T): Signal<T> {
  const had = all.get(key);
  if (had) return had;
  let first = initial;
  try { const raw = localStorage.getItem(`k.${key}`); if (raw) first = JSON.parse(raw); } catch { /* start fresh */ }
  const s = signal<T>(first);
  all.set(key, s);
  let last = JSON.stringify(first);
  effect(() => {
    const json = JSON.stringify(s.value);
    if (json === last) return;
    last = json;
    try { localStorage.setItem(`k.${key}`, json); } catch (e) { console.warn("could not save", key, e); }
    if (native) void ask("keep", { key, json });
  });
  // the phone's file copy wins only when the page has nothing (storage cleared, app reinstalled over an old copy)
  if (native && !localStorage.getItem(`k.${key}`)) void ask("kept", { key }).then((r) => { if (r?.json && !localStorage.getItem(`k.${key}`)) s.value = JSON.parse(r.json); });
  return s;
}

let dbp: Promise<IDBDatabase> | null = null;
const db = () => (dbp ??= new Promise((ok, no) => {
  const r = indexedDB.open("kinara", 1);
  r.onupgradeneeded = () => { r.result.createObjectStore("kv"); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
}));
const run = async <T,>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => {
  const t = (await db()).transaction("kv", mode);
  return new Promise<T>((ok, no) => { const r = f(t.objectStore("kv")); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); // a full disk only says abort
};
/** Larger things, by key: big.put("track/abc", {...}) */
export const big = {
  get: <T,>(key: string) => run<T | undefined>("readonly", (s) => s.get(key)),
  put: (key: string, value: unknown) => run("readwrite", (s) => s.put(value, key)),
  del: (key: string) => run("readwrite", (s) => s.delete(key)),
  keys: (prefix: string) => run("readonly", (s) => s.getAllKeys(IDBKeyRange.bound(prefix, `${prefix}\uffff`))) as Promise<string[]>,
};
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
