// Small parts of the place lists that other pages use too.
import type { Spot } from "../app/types";
import { openUrl } from "../app/native";
import { now, online, toast } from "../app/state";
import { Icon } from "../ui/kit";
import { catOf } from "./cats";
import { season, type Rule } from "./things";
export const Dotc = ({ cat }: { cat: string }) => <span class="dotc" style={{ background: `var(${catOf(cat).color})` }}><Icon n={catOf(cat).icon} fill size={18} /></span>;
export const web = (u: string) => (online.value ? openUrl(/^https?:/.test(u) ? u : `https://${u}`) : toast("That needs a network."));
export const site = (u: string) => u.replace(/^https?:\/\/(www\.)?/, "").split("/")[0];
/** "30 December 2026" */
export const dayText = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
/** Rules one by one, each with the page it comes from. */
export const Rules = ({ list }: { list: { t: string; text: string; src: string | string[] }[] }) => <dl class="rules">{list.map((r) => <div key={r.t + r.text.slice(0, 20)}><dt>{r.t}</dt><dd>{r.text} {[r.src].flat().slice(0, 1).map((u) => <button type="button" key={u} onClick={() => web(u)}>{site(u)}</button>)}</dd></div>)}</dl>;
const HIRE: Record<string, string> = { bicycle: "bicycles", ebike: "electric bicycles", scooter: "scooters", motorcycle: "motorcycles" }, BOOK = { call: "Call before you go", online: "Book on its website", go: "No booking, just go" };
/** What it hires out: "Hires out scooters and motorcycles". */
export const hires = (r: string[]) => { const l = r.map((x) => HIRE[x] ?? x); return l.length > 1 ? `${l.slice(0, -1).join(", ")} and ${l.at(-1)}` : l[0]; };
/** What one needs to know before going: price, time, season, papers. Only what its source says. */
export function Facts({ s }: { s: Spot }) {
  const out = s.months?.length && !s.months.includes(new Date(now.value + 19_800_000).getUTCMonth() + 1);
  const l: [string, string | undefined][] = [["Hires out", s.rents?.length ? hires(s.rents) : undefined], ["Price", s.price && s.price.length > 24 || s.priced ? `${s.price}${s.priced ? ` (seen ${dayText(s.priced)})` : ""}` : undefined], ["Takes", s.length], ["Season", s.months?.length ? season(s.months) : undefined], ["Best", s.best], ["Bring", s.papers], ["How", s.book ? BOOK[s.book] : undefined]];
  const have = l.filter((x) => x[1]); if (!have.length) return null;
  return <>{out && <div class="warnbox"><Icon n="warning" /><span>Out of season now: it runs from {season(s.months!)}.</span></div>}<dl class="facts">{have.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></>;
}
export type { Rule };
