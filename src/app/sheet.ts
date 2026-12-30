// The panel over the map. It is an ordinary scrolling page with an empty top, so it moves with the phone's own scrolling.
// The frame around it (.over) ends just above the panel, so that touches on the empty top reach the map. While a finger is
// down or the page still moves, the frame is open to the top and cuts nothing off.
// On a wide screen it is a column on the left and these calls do nothing.
import { signal } from "@preact/signals";
export type At = "peek" | "low" | "half" | "full";
export const sheetAt = signal<At>("half");
/** How much of the screen's bottom it covers, for the map's padding. */
export const sheetTop = signal(0);
export const wide = signal(innerWidth >= 900);
export const PEEK = 214;
/** On a page that shares the screen with the map: how much of the height the map has. Its list scrolls by itself below that edge. */
export const edge = signal<number | null>(null);
export const EDGES = [0.15, 0.41, 0.66];
export const edgePx = (f = edge.value ?? 0) => Math.round(innerHeight * f);
let el: HTMLElement | null = null;
const px = (v: string) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(v)) || 0, inset = () => px("--top"), tabs = () => 54 + px("--bot"); // as --tabs in base.css
export const stops = () => { const h = innerHeight; const full = h - tabs() - PEEK - inset() - 8; return { peek: 0, /** the first screen: the board and the next trains show, the map keeps more than half */ low: Math.min(full, 128), half: Math.min(full, Math.max(0, Math.round(h * 0.56) - PEEK)), full }; };
export const sheet = {
  attach(node: HTMLElement | null) {
    el = node; if (!el) return;
    el.addEventListener("scroll", read, { passive: true });
    el.addEventListener("touchstart", (e) => {
      held = true; frame(true);
      const up = (x: Event) => { held = (x as TouchEvent).touches.length > 0; read(); }; // on what was touched: it hears the end also when it is gone from the page
      for (const k of ["touchend", "touchcancel"]) e.target!.addEventListener(k, up, { once: true, passive: true });
    }, { passive: true });
    read();
  },
  /** Share the screen with the map, or stop doing so. */
  share(f: number | null) { edge.value = f; el?.parentElement?.classList.toggle("split", f !== null && !wide.value); /* at once: the next page is scrolled before it is drawn */ frame(false); sheetTop.value = cover(el?.scrollTop ?? 0); },
  to(at: At, now = false) { if (!el || wide.value) return; if (edge.peek() !== null) { if (at === "full") sheet.share(EDGES[0]); return; } const top = stops()[at]; if (now) sheetTop.value = cover(top); frame(true); el.scrollTo({ top, behavior: now || matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" }); },
  /** at least this open; leaves a taller sheet alone */
  open(at: At, now = false) { if (el && el.scrollTop < stops()[at] - 4) sheet.to(at, now); },
  get y() { return el?.scrollTop ?? 0; },
  set y(v: number) { frame(true); el?.scrollTo({ top: v, behavior: "instant" }); read(); },
};
const cover = (y: number) => (wide.value ? 0 : edge.peek() !== null ? innerHeight - edgePx() : Math.min(innerHeight * 0.72, PEEK + y + tabs()));
/** Open to the top of the screen, or only from the panel's upper edge (and the 14 px of its shadow above it). */
function frame(open: boolean) {
  const f = el?.parentElement; if (!f) return; if (edge.peek() !== null && !wide.value) { f.style.top = `${edgePx()}px`; document.documentElement.style.setProperty("--edge", `${edgePx()}px`); return; }
  f.style.top = open || wide.value ? "0px" : `${Math.max(0, Math.round(el!.querySelector(".sheet")!.getBoundingClientRect().top) - 14)}px`;
}
let t = 0, held = false;
function read() {
  frame(true);
  const s = stops(), y = el?.scrollTop ?? 0;
  const at: At = y > (s.half + s.full) / 2 ? "full" : y > s.half / 2 ? "half" : "peek";
  if (at !== sheetAt.value) sheetAt.value = at;
  clearTimeout(t);
  t = window.setTimeout(() => { sheetTop.value = cover(y); if (!held) frame(false); }, 90);
}
addEventListener("resize", () => { wide.value = innerWidth >= 900; read(); });
