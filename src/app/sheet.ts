// The panel over the map. It is an ordinary scrolling page with an empty top that lets touches through to the map,
// so it moves with the phone's own scrolling. On a wide screen it is a column on the left and these calls do nothing.
import { signal } from "@preact/signals";
export type At = "peek" | "low" | "half" | "full";
export const sheetAt = signal<At>("half");
/** How much of the screen's bottom it covers, for the map's padding. */
export const sheetTop = signal(0);
export const wide = signal(innerWidth >= 900);
export const PEEK = 214;
let el: HTMLElement | null = null;
const px = (v: string) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(v)) || 0, inset = () => px("--top"), tabs = () => 54 + px("--bot"); // as --tabs in base.css
export const stops = () => { const h = innerHeight; const full = h - tabs() - PEEK - inset() - 8; return { peek: 0, /** the first screen: the board and the next trains show, the map keeps more than half */ low: Math.min(full, 128), half: Math.min(full, Math.max(0, Math.round(h * 0.56) - PEEK)), full }; };
export const sheet = {
  attach(node: HTMLElement | null) { el = node; if (el) el.addEventListener("scroll", read, { passive: true }); read(); },
  to(at: At, now = false) { if (!el || wide.value) return; const top = stops()[at]; if (now) sheetTop.value = cover(top); el.scrollTo({ top, behavior: now || matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" }); },
  /** at least this open; leaves a taller sheet alone */
  open(at: At) { if (el && el.scrollTop < stops()[at] - 4) sheet.to(at); },
  get y() { return el?.scrollTop ?? 0; },
  set y(v: number) { el?.scrollTo({ top: v, behavior: "instant" }); },
};
const cover = (y: number) => (wide.value ? 0 : Math.min(innerHeight * 0.72, PEEK + y + tabs()));
let t = 0;
function read() {
  const s = stops(), y = el?.scrollTop ?? 0;
  const at: At = y > (s.half + s.full) / 2 ? "full" : y > s.half / 2 ? "half" : "peek";
  if (at !== sheetAt.value) sheetAt.value = at;
  clearTimeout(t);
  t = window.setTimeout(() => (sheetTop.value = cover(y)), 90);
}
addEventListener("resize", () => { wide.value = innerWidth >= 900; read(); });
