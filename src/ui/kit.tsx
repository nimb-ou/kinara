// The few parts every screen is made of. Look: a sunlit coast, painted boards, nothing that floats or glows.
import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { back } from "../app/state";
import { tick } from "../app/native";
import { sheet } from "../app/sheet";
import { LINE, SOLID } from "./icons";

export function Icon({ n, fill, size = 20 }: { n: string; fill?: boolean; size?: number }) {
  const svg = (fill ? SOLID[n] : LINE[n]) ?? LINE[n] ?? SOLID[n] ?? "";
  return <span class="ic" aria-hidden="true" style={`width:${size}px;height:${size}px`} dangerouslySetInnerHTML={{ __html: svg }} />;
}
/** main: the one thing to do here. quiet: the others. plain: text only. rail: for trains only. */
export function Btn({ kind = "quiet", icon, children, onTap, disabled, wide, label }: { kind?: "main" | "quiet" | "plain" | "danger" | "rail"; icon?: string; children?: ComponentChildren; onTap: () => void; disabled?: boolean; wide?: boolean; label?: string }) {
  return <button type="button" class={`btn ${kind}${wide ? " wide" : ""}${children ? "" : " only"}`} disabled={disabled} aria-label={label} onClick={() => { tick(kind === "main" ? "tap" : "select"); onTap(); }}>{icon && <Icon n={icon} />}{children}</button>;
}
/** A line in a list. The whole line is the target. */
export function Row({ title, sub, end, lead, onTap, on }: { title: ComponentChildren; sub?: ComponentChildren; end?: ComponentChildren; lead?: ComponentChildren; onTap?: () => void; on?: boolean }) {
  const inner = <>{lead && <span class="lead">{lead}</span>}<span class="mid"><span class="t">{title}</span>{sub && <span class="s">{sub}</span>}</span>{end && <span class="end">{end}</span>}</>;
  return onTap ? <button type="button" class={`row${on ? " on" : ""}`} onClick={() => { tick("select"); onTap(); }}>{inner}</button> : <div class={`row${on ? " on" : ""}`}>{inner}</div>;
}
export interface Opt<T> { v: T; t: string; icon?: string }
/** One choice out of a few, in a line that scrolls sideways. */
export function Chips<T extends string | number>({ options, value, onChange, label }: { options: Opt<T>[]; value: T | null; onChange: (v: T) => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null); // the chosen one is always in view
  useEffect(() => { const el = ref.current, on = el?.querySelector<HTMLElement>("[aria-pressed=true]"); if (el && on) el.scrollLeft = on.offsetLeft - el.offsetLeft - (el.clientWidth - on.offsetWidth) / 2; }, [value, options.length]);
  return <div class="chips" role="group" aria-label={label} ref={ref}>{options.map((o) => <button type="button" key={o.v} class="chip" aria-pressed={o.v === value} onClick={() => { tick("select"); onChange(o.v); }}>{o.icon && <Icon n={o.icon} size={18} fill />}{o.t}</button>)}</div>;
}
/** The top of a page: back, title, and one thing on the right. Stays in view while the page scrolls. */
export function Head({ title, sub, home = "", end, noBack, onBack }: { title: ComponentChildren; sub?: ComponentChildren; home?: string; end?: ComponentChildren; noBack?: boolean; /** one step back inside the page */ onBack?: () => void }) {
  return <header class="head">{!noBack && <button type="button" class="nav" aria-label="Back" onClick={() => (onBack ? onBack() : back(home))}><Icon n="caret-left" size={22} /></button>}<div class="ht"><h1>{title}</h1>{sub && <p>{sub}</p>}</div>{end}</header>;
}
export function Sect({ title, end, children }: { title?: ComponentChildren; end?: ComponentChildren; children: ComponentChildren }) {
  return <section class="sect">{title && <h2><span>{title}</span>{end}</h2>}{children}</section>;
}
/** Nothing here yet, or it went wrong: say what happened and what to do. */
export function Empty({ title, text, act, onTap, icon }: { title: string; text?: ComponentChildren; act?: string; onTap?: () => void; icon?: string }) {
  return <div class="empty">{icon && <Icon n={icon} size={28} />}<b>{title}</b>{text && <p>{text}</p>}{act && onTap && <Btn onTap={onTap}>{act}</Btn>}</div>;
}
export const Wait = ({ text }: { text: string }) => <div class="wait" role="status"><i /><span>{text}</span></div>;
/** A station, on its yellow board. */
export function Board({ name, local, code, onTap, small }: { name: string; local?: string; code: string; onTap?: () => void; small?: boolean }) {
  const inner = <><span class="bn">{name}</span>{local && !small && <span class="bl">{local}</span>}<span class="bc">{code}</span></>;
  return onTap ? <button type="button" class={`board${small ? " small" : ""}`} onClick={onTap}>{inner}</button> : <span class={`board${small ? " small" : ""}`}>{inner}</span>;
}
/** The keyboard's own key closes it: what was typed already counts. */
export const endsTyping = (e: KeyboardEvent) => { if (e.key === "Enter" && !e.isComposing) (e.currentTarget as HTMLElement).blur(); };
export function Field({ value, onInput, hint, focus, onFocus, type = "search", icon = "magnifying-glass" }: { value: string; onInput: (v: string) => void; hint: string; focus?: boolean; onFocus?: () => void; type?: "search" | "text" | "tel"; icon?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (focus) ref.current?.focus(); }, []);
  // The sheet goes up before the keyboard does, so Safari has no reason to push the page. Not before the finger is up: the tap would then hit what comes under it.
  return <label class="field"><Icon n={icon} /><input ref={ref} {...({ type } as { type: "search" })} enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck={false} placeholder={hint} aria-label={hint} value={value} onFocus={() => { sheet.to("full", true); onFocus?.(); }} onKeyDown={endsTyping} onInput={(e) => onInput(e.currentTarget.value)} />{value && <button type="button" aria-label="Clear" onClick={(e) => { e.preventDefault(); onInput(""); ref.current?.focus(); }}><Icon n="x" size={18} /></button>}</label>;
}
/** Number with its unit underneath, for the few figures that matter. */
export const Fig = ({ v, u }: { v: ComponentChildren; u: string }) => <div class="fig"><b>{v}</b><span>{u}</span></div>;
