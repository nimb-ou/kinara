// Small things the Trip pages share.
import { useEffect, useRef } from "preact/hooks";
import { dayAfter, dayLabel, isoDay } from "../core/days";
import { fmtTime, istNow } from "../core/format";
import { sheet } from "../app/sheet";
import { toast } from "../app/state";

export const today = (ms = Date.now()) => isoDay(new Date(ms));
export const clock = (ms: number) => fmtTime(istNow(new Date(ms)));
export const sayDay = (iso: string) => { const t = today(); return iso === t ? "Today" : iso === dayAfter(t, -1440) ? "Yesterday" : iso === dayAfter(t, 1440) ? "Tomorrow" : dayLabel(iso); };
/** Copy text, also where the clipboard is not offered to pages (the iPhone app's own address). */
export async function copy(text: string, said: string) {
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch {
    const a = document.createElement("textarea"); a.value = text; a.style.cssText = "position:fixed;opacity:0"; document.body.append(a); a.select();
    try { ok = document.execCommand("copy"); } catch { /* not allowed */ } a.remove();
  }
  toast(ok ? said : "The phone did not allow copying.");
}
/** A box that grows with its text. The panel opens fully first, so the keyboard does not push the page. */
export function Area({ value, onInput, hint, focus, label }: { value: string; onInput: (v: string) => void; hint: string; focus?: boolean; label?: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const el = ref.current!; el.style.height = "0"; el.style.height = `${el.scrollHeight + 2}px`; }, [value]);
  useEffect(() => { if (focus) { const el = ref.current!; el.focus({ preventScroll: true }); el.setSelectionRange(el.value.length, el.value.length); } }, []);
  return <textarea ref={ref} class="tp-area" rows={2} placeholder={hint} aria-label={label ?? hint} value={value} onFocus={() => sheet.open("full", true)} onInput={(e) => onInput(e.currentTarget.value)} />;
}
