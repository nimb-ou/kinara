// What was spent: totals and the CSV, as plain functions (test/trip.test.ts).
export const KINDS = [["stay", "Stay", "bed"], ["food", "Food", "fork-knife"], ["travel", "Travel", "train"], ["drink", "Drink", "beer-stein"], ["fun", "Fun", "waves"], ["other", "Other", "basket"]] as const;
export type Kind = (typeof KINDS)[number][0];
export interface Spend { id: string; /** when it was written down */ at: number; /** the day in India it belongs to, YYYY-MM-DD */ day: string; rs: number; kind: Kind; note?: string }
export const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
/** What the number keys do to the amount being typed. */
export function press(now: string, key: string): string {
  if (key === "back") return now.slice(0, -1);
  const next = (now + key).replace(/^0+/, "");
  return next.length > 7 ? now : next;
}
export interface DayTotal { day: string; rs: number; items: Spend[] }
/** Newest day first, newest entry first within it. */
export function byDay(all: Spend[]): DayTotal[] {
  const m = new Map<string, DayTotal>();
  for (const s of [...all].sort((a, b) => b.at - a.at)) { const d = m.get(s.day) ?? { day: s.day, rs: 0, items: [] }; d.rs += s.rs; d.items.push(s); m.set(s.day, d); }
  return [...m.values()].sort((a, b) => (a.day < b.day ? 1 : -1));
}
export function byKind(all: Spend[]): { kind: Kind; rs: number }[] {
  return KINDS.map(([kind]) => ({ kind, rs: all.reduce((n, s) => (s.kind === kind ? n + s.rs : n), 0) })).filter((k) => k.rs > 0).sort((a, b) => b.rs - a.rs);
}
export const total = (all: Spend[]) => all.reduce((n, s) => n + s.rs, 0);
export const onDay = (all: Spend[], day: string) => total(all.filter((s) => s.day === day));
const cell = (v: string | number) => { const s = String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function csv(all: Spend[]): string {
  const rows = [...all].sort((a, b) => (a.day === b.day ? a.at - b.at : a.day < b.day ? -1 : 1));
  return [["Date", "Rupees", "For", "Note"], ...rows.map((s) => [s.day, s.rs, KINDS.find((k) => k[0] === s.kind)?.[1] ?? s.kind, s.note ?? ""])].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
