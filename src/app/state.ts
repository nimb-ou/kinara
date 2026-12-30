// What the whole app shares: where you are, what is on screen, whether there is a network.
import { signal } from "@preact/signals";

export interface Fix { t: number; lat: number; lon: number; acc: number; alt: number | null; speed: number | null; course: number | null }
export const here = signal<Fix | null>(null);
export const locState = signal<"off" | "asking" | "on" | "denied" | "error">("off");
export const heading = signal<number | null>(null);
export const online = signal(navigator.onLine);
addEventListener("online", () => (online.value = true));
addEventListener("offline", () => (online.value = false));

/** The time, refreshed often enough for "leaves in 12 min". */
export const now = signal(Date.now());
setInterval(() => { if (!document.hidden) now.value = Date.now(); }, 15_000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) now.value = Date.now(); });

// ---- pages: "#/trains/from/ALLP?day=2" -> parts ["trains","from","ALLP"], q day=2
export interface Route { path: string; parts: string[]; q: URLSearchParams; back: boolean }
const plainly = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } }; // a stray % is only a %
function read(back = false): Route {
  const raw = location.hash.replace(/^#\/?/, "");
  const [p, q = ""] = raw.split("?");
  return { path: raw, parts: p.split("/").filter(Boolean).map(plainly), q: new URLSearchParams(q), back };
}
export const route = signal<Route>(read());
let depth = (history.state?.depth as number) ?? 0;
if (history.state?.depth === undefined) history.replaceState({ depth }, "");
/** Open a page: go("train/16377"). `replace` swaps the current one, for filters and the like. */
export function go(path: string, replace = false) {
  const url = `#/${path.replace(/^#?\//, "")}`;
  if (url === location.hash) return;
  if (replace) history.replaceState({ depth }, "", url);
  else history.pushState({ depth: ++depth }, "", url);
  route.value = read();
}
/** One page back, or to `home` when there is nothing behind (opened from a link). */
export function back(home = "") {
  if (depth > 0) history.back();
  else go(home, true);
}
addEventListener("popstate", (e: PopStateEvent) => { depth = e.state?.depth ?? 0; route.value = read(true); });
export const seg = (s: string) => encodeURIComponent(s);

// ---- a short message at the bottom, with at most one thing to do
export const toastMsg = signal<{ text: string; act?: string; run?: () => void; id: number } | null>(null);
let toastTimer = 0;
export function toast(text: string, act?: string, run?: () => void) {
  toastMsg.value = { text, act, run, id: Date.now() };
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (toastMsg.value = null), act ? 10_000 : Math.max(3500, text.length * 70));
}

export const dark = signal(matchMedia("(prefers-color-scheme: dark)").matches);
