// Just enough of a page to draw the app's screens in a test, read them and tap on them. No browser, no layout.
import { readFileSync } from "node:fs";
import { vi } from "vitest";
export class El {
  childNodes: El[] = []; parentNode: El | null = null; style: Record<string, unknown> = { setProperty() {} }; dataset = {}; on: Record<string, (e: unknown) => void> = {}; at: Record<string, string> = {}; scrollTop = 0; value = ""; ownerDocument: unknown = null; namespaceURI = "http://www.w3.org/1999/xhtml";
  constructor(public localName: string, public data = "", public nodeType = data || localName === "#text" ? 3 : 1) {}
  get tagName() { return this.localName.toUpperCase(); } get nodeName() { return this.tagName; }
  get attributes() { return Object.entries(this.at).map(([name, value]) => ({ name, value })); }
  get firstChild() { return this.childNodes[0] ?? null; } get lastChild() { return this.childNodes[this.childNodes.length - 1] ?? null; }
  get nextSibling(): El | null { const l = this.parentNode?.childNodes; return l?.[l.indexOf(this) + 1] ?? null; }
  get parentElement() { return this.parentNode; } get isConnected() { return true; } get children() { return this.childNodes.filter((c) => c.nodeType === 1); }
  insertBefore(n: El, ref: El | null) { n.remove(); const i = ref ? this.childNodes.indexOf(ref) : -1; if (i < 0) this.childNodes.push(n); else this.childNodes.splice(i, 0, n); n.parentNode = this; return n; }
  appendChild(n: El) { return this.insertBefore(n, null); } append(...l: El[]) { l.forEach((n) => this.appendChild(n)); }
  removeChild(n: El) { const i = this.childNodes.indexOf(n); if (i >= 0) this.childNodes.splice(i, 1); n.parentNode = null; return n; } remove() { this.parentNode?.removeChild(this); }
  setAttribute(k: string, v: string) { this.at[k] = String(v); } removeAttribute(k: string) { delete this.at[k]; } getAttribute(k: string) { return this.at[k] ?? null; }
  addEventListener(k: string, f: (e: unknown) => void) { this.on[k] = f; } removeEventListener(k: string) { delete this.on[k]; }
  scrollTo() {} static focused: El | null = null; focus() { El.focused = this; } contains() { return false; } getBoundingClientRect() { return { top: 0, left: 0, width: 393, height: 40 }; } closest() { return null; } querySelector() { return null; } /** only [data-k], the places of a list */ querySelectorAll(_: string): El[] { return this.childNodes.flatMap((c) => [...(c.at["data-k"] ? [Object.assign(c, { dataset: { k: c.at["data-k"] } })] : []), ...c.querySelectorAll(_)]); }
  get textContent(): string { return this.nodeType === 3 ? this.data : this.childNodes.map((c) => c.textContent).join(" "); } set textContent(s: string) { if (this.nodeType === 3) this.data = s; else this.childNodes = s ? [new El("#text", s)] : []; }
  /** all parts with this tag or class */ all(q: string): El[] { return this.childNodes.flatMap((c) => [...(c.nodeType === 1 && (c.localName === q || (c.at.class ?? String((c as unknown as { className?: string }).className ?? "")).split(" ").includes(q)) ? [c] : []), ...c.all(q)]); }
  /** its words, in one line */ get text() { return this.textContent.replace(/\s+/g, " ").trim(); }
  press() { const f = this.on.click ?? this.on.Click; f?.call(this, { type: "click", currentTarget: this, target: this, preventDefault() {}, stopPropagation() {} }); }
  /** tap the button that says this */ tap(word: string) { const b = this.all("button").find((x) => x.text.includes(word)); if (!b) throw new Error(`no button "${word}" in: ${this.text.slice(0, 300)}`); b.press(); }
}
export const ROOT = "http://app/";
/** Call before importing the app. Its files come from public/. */
export function page() {
  const doc = { baseURI: ROOT, addEventListener() {}, removeEventListener() {}, hidden: false, documentElement: new El("html"), body: new El("body"), querySelector: () => null, createElement: (t: string) => new El(t), createElementNS: (_: string, t: string) => new El(t), createTextNode: (s: string) => new El("#text", String(s), 3) };
  const loc = { hash: "", href: ROOT };
  const put = (_: unknown, __: string, url: string) => { if (url) loc.hash = url; };
  for (const [k, v] of Object.entries({ document: doc, location: loc, history: { state: null, replaceState: put, pushState: put, back() {} }, addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), innerWidth: 393, innerHeight: 852, window: globalThis, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, getComputedStyle: () => ({ getPropertyValue: () => "" }), fetch: async (u: string) => new Response(readFileSync(`public/${String(u).slice(ROOT.length)}`)) })) vi.stubGlobal(k, v);
  return loc;
}
