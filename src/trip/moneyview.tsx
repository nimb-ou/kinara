// What you spend: one amount and one tap on what for.
import { signal } from "@preact/signals";
import { useEffect } from "preact/hooks";
import { shareFile, tick } from "../app/native";
import { sheet } from "../app/sheet";
import { now, toast } from "../app/state";
import { kept, newId } from "../app/store";
import { Btn, Chips, endsTyping, Head, Icon } from "../ui/kit";
import { byDay, byKind, csv, KINDS, onDay, press, rupees, total, type Kind, type Spend } from "./money";
import { sayDay, today } from "./util";
export const spent = kept<Spend[]>("money", []);
export const budget = kept<number>("budget", 0);
const blank = { rs: "", kind: "food" as Kind, note: "", day: "" };
const form = signal<typeof blank & { id?: string }>(blank), budgetText = signal<string | null>(null);
const set = (p: Partial<typeof blank>) => (form.value = { ...form.value, ...p });
function save() {
  const f = form.value, rs = Number(f.rs); if (!rs) return;
  if (f.id) { spent.value = spent.value.map((s) => (s.id === f.id ? { ...s, rs, kind: f.kind, note: f.note.trim() || undefined, day: f.day || s.day } : s)); toast("Changed"); }
  else { spent.value = [{ id: newId(), at: Date.now(), day: f.day || today(), rs, kind: f.kind, note: f.note.trim() || undefined }, ...spent.value]; tick("success"); toast(`${rupees(rs)} added`); }
  form.value = { ...blank, kind: f.kind };
}
const drop = (s: Spend) => { const was = spent.value; spent.value = was.filter((x) => x.id !== s.id); if (form.value.id === s.id) form.value = blank; toast(`${rupees(s.rs)} deleted`, "Undo", () => (spent.value = was)); };
const nameOf = (k: Kind) => KINDS.find((x) => x[0] === k)!;

export function MoneyView() {
  void now.value;
  const f = form.value, t = today(), all = spent.value, used = onDay(all, t), left = budget.value - used, days = byDay(all), kinds = byKind(all), most = kinds[0]?.rs ?? 1;
  useEffect(() => { // a keyboard works too
    const on = (e: KeyboardEvent) => { if (e.target instanceof HTMLElement && e.target.closest("input,textarea,button")) return; if (/^\d$/.test(e.key)) set({ rs: press(form.value.rs, e.key) }); else if (e.key === "Backspace") set({ rs: press(form.value.rs, "back") }); else if (e.key === "Enter") save(); };
    addEventListener("keydown", on); return () => removeEventListener("keydown", on);
  }, []);
  const saveBudget = () => { budget.value = Math.min(9_999_999, Math.max(0, Math.round(Number((budgetText.value ?? "").replace(/\D/g, ""))) || 0)); budgetText.value = null; };
  return <>
    <Head title={f.id ? "Change an entry" : "Money"} home="trip" end={all.length && !f.id ? <Btn icon="share-network" label="Share as a table (CSV)" onTap={() => void shareFile(`kinara-money-${t}.csv`, "text/csv", csv(all))} /> : undefined} />
    {budgetText.value !== null ? <form class="tp-budget" onSubmit={(e) => { e.preventDefault(); saveBudget(); }}><label class="field"><span>₹</span><input inputMode="numeric" autoFocus aria-label="Budget for a day in rupees" placeholder="A day" value={budgetText.value} onInput={(e) => (budgetText.value = e.currentTarget.value.replace(/\D/g, "").slice(0, 7))} /></label><Btn onTap={saveBudget}>{budgetText.value ? "Set" : "No budget"}</Btn></form>
      : <button type="button" class="tp-today" onClick={() => (budgetText.value = budget.value ? String(budget.value) : "")}><span><b>{rupees(used)}</b> today</span><span class={budget.value && left < 0 ? "over" : ""}>{budget.value ? (left >= 0 ? `${rupees(left)} left of ${rupees(budget.value)}` : `${rupees(-left)} over ${rupees(budget.value)}`) : "Set a daily budget"}<Icon n="pencil-simple" size={16} /></span></button>}
    <div class={`tp-amount${f.rs ? "" : " none"}`} role="status" aria-label="Amount">₹{f.rs ? Number(f.rs).toLocaleString("en-IN") : "0"}</div>
    <Chips label="What for" value={f.kind} options={KINDS.map(([v, name, icon]) => ({ v, t: name, icon }))} onChange={(kind) => set({ kind })} />
    <div class="tp-pad" role="group" aria-label="Number keys">{["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "back"].map((k) => <button type="button" key={k} aria-label={k === "back" ? "Delete last digit" : k} onClick={() => { tick("select"); set({ rs: press(form.value.rs, k) }); }}>{k === "back" ? <Icon n="caret-left" size={24} /> : k}</button>)}</div>
    <div class="tp-extra"><label class="field"><Icon n="pencil-simple" /><input type="text" placeholder="Note, if you like" aria-label="Note" autocomplete="off" enterkeyhint="done" onKeyDown={endsTyping} value={f.note} onFocus={() => sheet.open("full", true)} onInput={(e) => set({ note: e.currentTarget.value.slice(0, 120) })} /></label><label class="tp-date"><span>{f.day ? sayDay(f.day) : "Today"}</span><input type="date" aria-label="Day" max={t} value={f.day || t} onInput={(e) => set({ day: e.currentTarget.value === t && !f.id ? "" : e.currentTarget.value })} /></label></div>
    <div class="acts"><Btn kind="main" disabled={!Number(f.rs)} onTap={save}>{f.id ? "Save changes" : "Add"}</Btn>{f.id && <><Btn onTap={() => (form.value = blank)}>Cancel</Btn><Btn icon="trash" kind="danger" label="Delete this entry" onTap={() => { const s = spent.value.find((x) => x.id === f.id); if (s) drop(s); }} /></>}</div>
    {kinds.length > 0 && <section class="sect"><h2><span>All together</span><span class="num">{rupees(total(all))}</span></h2><div class="tp-kinds">{kinds.map((k) => <div key={k.kind}><span>{nameOf(k.kind)[1]}</span><i style={{ width: `${Math.max(2, (k.rs / most) * 100)}%` }} /><b>{rupees(k.rs)}</b></div>)}</div></section>}
    {days.map((d) => <section class="sect" key={d.day}><h2><span>{sayDay(d.day)}</span><span class="num">{rupees(d.rs)}</span></h2>{d.items.map((s) => <button type="button" key={s.id} class={`row${f.id === s.id ? " on" : ""}`} onClick={() => { tick("select"); form.value = { id: s.id, rs: String(s.rs), kind: s.kind, note: s.note ?? "", day: s.day }; sheet.to("full"); }}><span class="lead"><Icon n={nameOf(s.kind)[2]} fill /></span><span class="mid"><span class="t">{s.note || nameOf(s.kind)[1]}</span>{s.note && <span class="s">{nameOf(s.kind)[1]}</span>}</span><span class="end tp-rs">{rupees(s.rs)}</span></button>)}</section>)}
    {!all.length && <p class="note tp-first">Type an amount, pick what it was for, tap Add. It stays on this phone.</p>}
  </>;
}
