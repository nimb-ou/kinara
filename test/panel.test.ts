import { globSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { page } from "./dom";

page();
vi.stubGlobal("fetch", async () => new Response("{}"));
const { newer } = await import("../src/app/offline");
const css = readFileSync("src/ui/base.css", "utf8"), rule = (sel: string) => css.match(new RegExp(`^\\${sel} \\{([^}]*)\\}`, "m"))![1];

// Chrome hides these faults: it scrolls and pinches as wanted either way. Only iPhone Safari does not.
describe("the panel on an iPhone", () => {
  it("takes its own touches, or Safari does not scroll it at all", () => { for (const s of [".over", ".scroller", ".sheet"]) expect(rule(s)).not.toContain("pointer-events"); });
  it("lies in a frame that cuts off the empty part above it, so that the map gets those touches", () => {
    expect(rule(".over")).toContain("overflow: hidden"); expect(readFileSync("src/app/shell.tsx", "utf8")).toContain('<div class="over"><div class="scroller"');
  });
  it("does not move while the finger is still on a field, or the tap hits what comes under it", () => { for (const f of globSync("src/**/*.tsx")) expect(readFileSync(f, "utf8"), f).not.toMatch(/onPointerDown=\{\(\) => sheet\./); });
  it("two fingers never zoom the page itself", () => { expect(css).toMatch(/^html, body, #app \{[^}]*touch-action: pan-x pan-y/m); expect(readFileSync("src/main.tsx", "utf8")).toContain('addEventListener("gesturestart"'); });
});
describe("a new version", () => {
  const worker = (state: string) => Object.assign(new EventTarget(), { state }), reg = (x: object) => Object.assign(new EventTarget(), { active: worker("activated"), installing: null, waiting: null, ...x }) as never;
  const step = (w: EventTarget & { state: string }, s: string) => { w.state = s; w.dispatchEvent(new Event("statechange")); };
  it("is heard of when Safari began to fetch it before the app ran", () => {
    const say = vi.fn(), w = worker("installing"); newer(reg({ installing: w }), say); expect(say).not.toHaveBeenCalled(); step(w, "installed"); expect(say).toHaveBeenCalledTimes(1); step(w, "activated"); expect(say).toHaveBeenCalledTimes(1);
  });
  it("is heard of when it waits already, and when it comes later", () => {
    const a = vi.fn(); newer(reg({ waiting: worker("installed") }), a); expect(a).toHaveBeenCalledTimes(1);
    const b = vi.fn(), r = reg({}) as unknown as EventTarget & { installing: unknown }, w = worker("installing"); newer(r as never, b); r.installing = w; r.dispatchEvent(new Event("updatefound")); step(w, "installed"); expect(b).toHaveBeenCalledTimes(1);
  });
  it("is not one when the app comes to the phone for the first time", () => { const say = vi.fn(), w = worker("installing"); newer(reg({ active: null, installing: w }), say); step(w, "installed"); expect(say).not.toHaveBeenCalled(); });
});
