import { expect, it, vi } from "vitest";
// two questions for a permission at once, and the iPhone refuses one of them without a word
it("alarm and reminder ask one after the other, other things do not wait", async () => {
  const open: { cmd: string; ok: (r: unknown) => void }[] = []; vi.stubGlobal("window", { webkit: { messageHandlers: { kinara: { postMessage: (m: { cmd: string }) => new Promise((ok) => open.push({ cmd: m.cmd, ok })) } } } }); vi.resetModules();
  const { ask } = await import("../src/app/native"), tick = () => new Promise((r) => setTimeout(r, 0)), a = ask("alarm.set"), b = ask("remind.set"), c = ask("haptic"); await tick();
  expect(open.map((x) => x.cmd).sort()).toEqual(["alarm.set", "haptic"]); open.find((x) => x.cmd === "alarm.set")!.ok({ ok: true }); expect(await a).toEqual({ ok: true }); await tick(); expect(open.at(-1)!.cmd).toBe("remind.set"); open.at(-1)!.ok({ ok: false }); expect(await b).toEqual({ ok: false }); void c;
  const d = ask("remind.set"); await tick(); open.at(-1)!.ok(null); expect(await d).toBeNull(); vi.unstubAllGlobals();
});
