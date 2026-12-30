// The iPhone app's side of the page (docs/native.md). In a browser `native` is false and every call answers null.
type Reply = Record<string, any>;
const port = (window as any).webkit?.messageHandlers?.kinara as { postMessage(m: Reply): Promise<Reply> } | undefined;
export const native = !!port;
// These may make the iPhone ask for a permission. Two questions at once and it refuses one of them without a word, so they wait for each other.
const ASKS = new Set(["alarm.set", "remind.set"]); let line: Promise<unknown> = Promise.resolve();
export async function ask<T extends Reply = Reply>(cmd: string, args: Reply = {}): Promise<T | null> {
  if (!port) return null;
  if (ASKS.has(cmd)) { const before = line; let done!: () => void; line = new Promise<void>((ok) => (done = ok)); await before; try { return await send<T>(cmd, args); } finally { done(); } }
  return send<T>(cmd, args);
}
async function send<T extends Reply>(cmd: string, args: Reply): Promise<T | null> {
  try { return (await port!.postMessage({ cmd, ...args })) as T; } catch (e) { console.warn("native", cmd, e); return null; }
}
const ears = new Map<string, Set<(p: any) => void>>();
export function hear(type: string, fn: (payload: any) => void) {
  if (!ears.has(type)) ears.set(type, new Set());
  ears.get(type)!.add(fn);
  return () => { ears.get(type)!.delete(fn); };
}
(window as any).kinaraNative = (type: string, payload: any) => ears.get(type)?.forEach((f) => f(payload));

/** Phone calls, messages, other apps and web pages. */
export function openUrl(url: string) {
  if (native) void ask("open", { url });
  else if (/^https?:/.test(url)) window.open(url, "_blank", "noopener");
  else location.href = url;
}
export const call = (phone: string) => openUrl(`tel:${phone.length === 10 ? `+91${phone}` : phone}`);
export const whatsapp = (phone: string, text = "") => openUrl(`https://wa.me/91${phone}${text ? `?text=${encodeURIComponent(text)}` : ""}`);
export const isMobile = (phone: string) => /^[6-9]\d{9}$/.test(phone);
export const showPhone = (p: string) => (isMobile(p) ? `${p.slice(0, 5)} ${p.slice(5)}` : p.length === 10 ? `0${p.slice(0, 3)} ${p.slice(3)}` : p);
export function tick(kind: "select" | "tap" | "success" | "warning" = "tap") { if (native) void ask("haptic", { kind }); }
/** Hand a file to the share sheet (or download it on a laptop). */
export async function shareFile(name: string, mime: string, text: string) {
  if (native) return void ask("share", { name, mime, text });
  const file = new File([text], name, { type: mime });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch { /* closed */ } return; }
  const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = name; a.click();
}
export async function shareText(text: string) {
  if (native) return void ask("share", { name: "", mime: "text/plain", text });
  if (navigator.share) { try { await navigator.share({ text }); } catch { /* closed */ } } else await navigator.clipboard?.writeText(text);
}
/** Hand over a picture. In a browser that shares no files it is downloaded: "saved". */
export async function shareImage(name: string, blob: Blob): Promise<"shared" | "saved" | "closed" | "failed"> {
  if (native) { const url = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(blob); }); return (await ask("share", { name, mime: blob.type, base64: url.slice(url.indexOf(",") + 1) }))?.ok ? "shared" : "failed"; }
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return "shared"; } catch { return "closed"; } }
  const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60_000); return "saved";
}
