// Drinks: the rules where you are, the days everything is closed, and the government's own lists of toddy shops.
import { useEffect, useState } from "preact/hooks";
import { json, lazy } from "../app/data";
import { nearStations } from "../app/rail";
import { go, here, now, route } from "../app/state";
import { dayNo } from "../core/days";
import { nextDry } from "../core/dry";
import { stateOf } from "../core/states";
import { map } from "../map/map";
import { dateFull } from "../trains/parts";
import { Chips, Empty, Head, Icon, Row, Sect, Wait } from "../ui/kit";
import type { Spot } from "../app/types";
import { licences, type Licence } from "./data";
import { dayText, Rules, web } from "./parts";
interface Rule { state: string; t: string; text: string; src: string; date: string }
interface File { seen: string; rules: Rule[]; lists: Licence[]; names: Record<string, Record<string, string[]>> }
const load = () => lazy("toddy", () => json<File>("toddy.json.gz"));
const STATES: Record<string, string> = { Keralam: "Kerala", Karnataka: "Karnataka", "Tamil Nadu": "Tamil Nadu", Puducherry: "Puducherry", Goa: "Goa" };
/** The state a point is in: the law on drinks is the state's. By its border, for Munnar's nearest station is in Tamil Nadu; further away by the nearest station. */
export const stateAt = (p: { lat: number; lon: number } | null) => (p ? (stateOf(p) ?? STATES[nearStations(p, 1)[0]?.station.state ?? ""] ?? "") : "");
/** "Friday 1 January is a dry day", from two days before. Only for Kerala, whose days are known. */
export function DryNote({ at, toddy }: { at: { lat: number; lon: number } | null; /** on the page of a toddy shop */ toddy?: boolean }) {
  const today = dayNo(now.value), d = stateAt(at) === "Kerala" ? nextDry(today, 2) : null; if (!d) return null;
  const day = d.day === today ? "today" : d.day === today + 1 ? "tomorrow" : `on ${dateFull(d.day)}`;
  if (toddy && d.toddy) return <p class="note" style="margin-top:10px">Toddy shops may open {day}, a dry day in Kerala ({d.why}). Bars and government shops close then.</p>;
  return <div class="warnbox"><Icon n="calendar-x" /><span><b>{d.day === today ? "Today" : d.day === today + 1 ? "Tomorrow" : dateFull(d.day)} is a dry day in Kerala</b> ({d.why}). Bars and government shops are closed{d.toddy ? ", toddy shops open." : ", toddy shops too."}</span></div>;
}
/** What the official list says about a shop, and how old the list is. */
export function Listed({ s }: { s: Spot }) {
  const [l, set] = useState<Licence | null>(null), id = s.lic!.list, toddy = s.cat === "toddy"; useEffect(() => { void licences().then((x) => set(x.lists.find((y) => y.id === id) ?? null)).catch(() => {}); }, [id]);
  return <div class="okbox"><Icon n="check" /><span><b>{toddy ? "On the government’s list of toddy shops" : `On ${l?.publisher ?? "the government"}’s own list`}</b>{toddy ? `${s.lic!.no ? `Number ${s.lic!.no.replace(/^T\.?S\.?\s*/i, "")}. ` : ""}The list ran from 2023 to March 2026 and no newer one is published, so it is not confirmed that it is open now. Ask nearby.` : `${s.lic!.no ? `Shop number ${s.lic!.no}. ` : ""}${s.phone ? "Its phone number is from that list." : ""}`}{s.lic!.address && <small>{s.lic!.address}</small>}<button type="button" onClick={() => go("drinks")}>Rules, hours and dry days</button></span></div>;
}
export function DrinksView() {
  const [d, set] = useState<File | null>(null), [bad, setBad] = useState(false), again = () => { setBad(false); load().then(set, () => setBad(true)); };
  useEffect(again, []);
  const at = here.value ?? map.center, mine = stateAt(at), state = route.value.q.get("in") ?? (["Karnataka", "Tamil Nadu", "Mahe"].includes(mine) ? mine : "Kerala"), dist = route.value.q.get("d") ?? "";
  const to = (o: Record<string, string>) => { const p = new URLSearchParams(route.value.q); for (const [k, v] of Object.entries(o)) if (v) p.set(k, v); else p.delete(k); go(`drinks?${p}`, true); };
  if (!d) return <><Head title="Rules on drinks" home="find/drink" />{bad ? <Empty title="This page did not load" text="It is part of the offline files." act="Try again" onTap={again} /> : <Wait text="Opening" />}</>;
  const rules = d.rules.filter((r) => r.state === state || r.state === ""), ranges = Object.entries(d.names[dist] ?? {});
  return <>
    <Head title="Rules on drinks" sub="What the state allows, and when everything is closed" home="find/drink" />
    <Chips label="State" value={state} options={["Kerala", "Karnataka", "Tamil Nadu", "Mahe"].map((s) => ({ v: s, t: s }))} onChange={(v) => to({ in: v })} />
    {state === "Kerala" && <DryNote at={mine === "Kerala" ? at : { lat: 9.97, lon: 76.28 }} />}
    <Rules list={rules} />
    {state === "Mahe" && <><p class="note" style="margin-top:14px">Mahe belongs to Puducherry, not to Kerala, and has its own rules. No official page with its hours or legal age was found. Taking liquor from here into Kerala is not allowed by Kerala’s limits.</p><Sect title="Licensed shops not on the map"><p class="note">From the excise department’s list of 15 December 2025. The others are on the map.</p>{Object.entries(d.names.Mahe ?? {}).map(([r, l]) => <p key={r} style="margin-top:8px"><b>{r}</b><br />{l.join(", ")}</p>)}</Sect></>}
    {state === "Kerala" && <Sect title="Toddy shops on the government’s list"><p class="note">Kerala’s last published list ran to March 2026. Those whose village is known are on the map. These are the others, by excise area: ask for them there.</p>
      <Chips label="District" value={dist} options={Object.keys(d.names).filter((k) => k !== "Mahe").sort().map((k) => ({ v: k, t: k }))} onChange={(v) => to({ d: v === dist ? "" : v })} />
      {ranges.map(([r, l]) => <details class="dr-range" key={r}><summary><b>{r}</b><span>{l.length}</span><Icon n="caret-down" size={18} /></summary><p>{l.join(", ")}</p></details>)}</Sect>}
    <Sect title="Where the lists come from">{d.lists.map((l) => <Row key={l.id} title={l.publisher} sub={`${l.title}. ${l.date.length > 7 ? `As of ${dayText(l.date)}` : l.date}`} end={<Icon n="arrow-up-right" size={18} />} onTap={() => web(l.url)} />)}<p class="note" style="margin-top:10px">Kerala does not publish which hotels have a bar licence, so bars come from the open maps and the guides.</p></Sect>
  </>;
}
