// Drinks: the rules where you are, the days everything is closed, and the government's own lists of toddy shops.
import { useEffect, useState } from "preact/hooks";
import { json, lazy } from "../app/data";
import { openUrl } from "../app/native";
import { nearStations } from "../app/rail";
import { go, here, now, online, route, toast } from "../app/state";
import { dayNo } from "../core/days";
import { nextDry } from "../core/dry";
import { map } from "../map/map";
import { dateFull } from "../trains/parts";
import { Chips, Empty, Head, Icon, Row, Sect, Wait } from "../ui/kit";
import type { Licence } from "./data";
interface Rule { state: string; t: string; text: string; src: string; date: string }
interface File { seen: string; rules: Rule[]; lists: Licence[]; names: Record<string, Record<string, string[]>> }
const load = () => lazy("toddy", () => json<File>("toddy.json.gz"));
const STATES: Record<string, string> = { Keralam: "Kerala", Karnataka: "Karnataka", "Tamil Nadu": "Tamil Nadu", Puducherry: "Puducherry", Goa: "Goa" };
/** The state a point is in, by its nearest station: the law on drinks is the state's. */
export const stateAt = (p: { lat: number; lon: number } | null) => (p ? (STATES[nearStations(p, 1)[0]?.station.state ?? ""] ?? "") : "");
/** "Friday 1 January is a dry day", from two days before. Only for Kerala, whose days are known. */
export function DryNote({ at }: { at: { lat: number; lon: number } | null }) {
  const today = dayNo(now.value), d = stateAt(at) === "Kerala" ? nextDry(today, 2) : null; if (!d) return null;
  return <div class="warnbox"><Icon n="calendar-x" /><span><b>{d.day === today ? "Today" : d.day === today + 1 ? "Tomorrow" : dateFull(d.day)} is a dry day in Kerala</b> ({d.why}). Bars and government shops are closed{d.toddy ? ", toddy shops open." : ", toddy shops too."}</span></div>;
}
const web = (u: string) => (online.value ? openUrl(u) : toast("That needs a network."));
const site = (u: string) => u.replace(/^https?:\/\/(www\.)?/, "").split("/")[0];
export function DrinksView() {
  const [d, set] = useState<File | null>(null), [bad, setBad] = useState(false), again = () => { setBad(false); load().then(set, () => setBad(true)); };
  useEffect(again, []);
  const at = here.value ?? map.center, mine = stateAt(at), state = route.value.q.get("in") ?? (mine === "Karnataka" || mine === "Tamil Nadu" ? mine : "Kerala"), dist = route.value.q.get("d") ?? "";
  const to = (o: Record<string, string>) => { const p = new URLSearchParams(route.value.q); for (const [k, v] of Object.entries(o)) if (v) p.set(k, v); else p.delete(k); go(`drinks?${p}`, true); };
  if (!d) return <><Head title="Rules on drinks" home="find/drink" />{bad ? <Empty title="This page did not load" text="It is part of the offline files." act="Try again" onTap={again} /> : <Wait text="Opening" />}</>;
  const rules = d.rules.filter((r) => r.state === state || r.state === ""), ranges = Object.entries(d.names[dist] ?? {});
  return <>
    <Head title="Rules on drinks" sub="What the state allows, and when everything is closed" home="find/drink" />
    <Chips label="State" value={state} options={["Kerala", "Karnataka", "Tamil Nadu"].map((s) => ({ v: s, t: s }))} onChange={(v) => to({ in: v })} />
    {state === "Kerala" && <DryNote at={mine === "Kerala" ? at : { lat: 9.97, lon: 76.28 }} />}
    <dl class="dr-rules">{rules.map((r) => <div key={r.t + r.src}><dt>{r.t}</dt><dd>{r.text} <button type="button" onClick={() => web(r.src)}>{site(r.src)}</button></dd></div>)}</dl>
    {state === "Kerala" && <Sect title="Toddy shops on the government’s list"><p class="note">Kerala’s last published list ran to March 2026. Those whose village is known are on the map. These are the others, by excise area: ask for them there.</p>
      <Chips label="District" value={dist} options={Object.keys(d.names).sort().map((k) => ({ v: k, t: k }))} onChange={(v) => to({ d: v === dist ? "" : v })} />
      {ranges.map(([r, l]) => <details class="dr-range" key={r}><summary><b>{r}</b><span>{l.length}</span><Icon n="caret-down" size={18} /></summary><p>{l.join(", ")}</p></details>)}</Sect>}
    <Sect title="Where the lists come from">{d.lists.map((l) => <Row key={l.id} title={l.publisher} sub={`${l.title}. ${l.date.length > 7 ? `As of ${new Date(l.date).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}` : l.date}`} end={<Icon n="arrow-up-right" size={18} />} onTap={() => web(l.url)} />)}<p class="note" style="margin-top:10px">Kerala does not publish which hotels have a bar licence, so bars come from the open maps and the guides.</p></Sect>
  </>;
}
