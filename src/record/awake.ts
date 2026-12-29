// Keeping the screen on while it matters: guiding or, in a browser, recording.
import { signal } from "@preact/signals";
import { ask, native } from "../app/native";
/** no: the browser refused, so the phone will sleep on its own. */
export const awake = signal<"off" | "on" | "no">("off");
const who = new Set<string>();
let lock: { release(): Promise<void>; addEventListener(t: "release", f: () => void): void } | null = null, asking = false;
async function hold() {
  if (native) { void ask("awake", { on: who.size > 0 }); awake.value = who.size ? "on" : "off"; return; }
  if (!who.size) { void lock?.release().catch(() => {}); lock = null; awake.value = "off"; return; }
  if (lock || asking || document.hidden) return;
  asking = true;
  try {
    const l = await (navigator as any).wakeLock.request("screen"); lock = l; awake.value = "on";
    l.addEventListener("release", () => { if (lock === l) lock = null; });
    if (!who.size) void hold();
  } catch { awake.value = "no"; } finally { asking = false; }
}
export function keepAwake(name: string, on: boolean) { if (on === who.has(name)) return; if (on) who.add(name); else who.delete(name); void hold(); }
document.addEventListener("visibilitychange", () => { if (!document.hidden && who.size) void hold(); });
// a low battery can end the lock while the page is in front: ask again at the next tap
addEventListener("pointerup", () => { if (who.size && !lock && !native) void hold(); }, { passive: true });
