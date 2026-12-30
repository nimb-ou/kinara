// Festivals and the crowds they bring: by date, and those whose days are not fixed yet.
import { useEffect, useState } from "preact/hooks";
import { km } from "../app/location";
import { go, now, route } from "../app/state";
import { dayLabel, daysBetween, isoDay } from "../core/days";
import { towns, townById } from "../guide/data";
import { Chips, Empty, Head, Sect, Wait } from "../ui/kit";
import { site, web } from "./parts";
import { festivals, loadThings, soon, type Dated, type Festival } from "./things";
const today = () => isoDay(new Date(now.value)), MON = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" });
/** A day more than five months off is said with its year: "12 Dec" in December would be read as this one. */
const far = (iso: string) => daysBetween(today(), iso) > 150, day = (iso: string) => dayLabel(iso) + (far(iso) ? ` ${iso.slice(0, 4)}` : "");
const span = (d: Dated) => (d.f.open ? `from ${day(d.from)}, last day not announced` : d.from === d.to ? day(d.from) : `${dayLabel(d.from)} to ${day(d.to)}`);
const when = (d: Dated) => { const n = daysBetween(today(), d.from); return n < 0 || (n === 0 && d.to !== d.from) ? "on now" : n === 0 ? "today" : n === 1 ? "tomorrow" : n < 60 ? `in ${n} days` : ""; };
const place = (f: Festival) => townById(f.id)?.name ?? f.town;
/** One festival: its day on the left as on a calendar leaf. */
export function FestivalRow({ d, f, brief }: { d: Dated | null; f: Festival; brief?: boolean }) {
  const w = d && when(d);
  return <article class="fest">{d ? <span class={`leaf${w === "on now" || w === "today" ? " now" : ""}`} aria-hidden="true"><b>{+d.from.slice(8)}</b>{MON(d.from)}{far(d.from) && <small>{d.from.slice(0, 4)}</small>}</span> : <span class="leaf none" aria-hidden="true" />}<div><h3>{f.name}</h3><p class="note">{[d ? span(d) : "", w, brief ? "" : place(f)].filter(Boolean).join(" · ")}</p>{!d && <p>{f.rule}</p>}<p>{f.text}</p>{!brief && <p class="note">{d && /confirm/i.test(f.rule) ? "Date from Kerala Tourism’s calendar, to be confirmed locally. " : ""}{f.id && <button type="button" onClick={() => go(`town/${f.id}`)}>{place(f)}</button>}{f.id && " "}<button type="button" onClick={() => web(f.src[0])}>{site(f.src[0])}</button></p>}</div></article>;
}
export function FestivalsView() {
  const [bad, setBad] = useState(false), again = () => { setBad(false); loadThings().catch(() => setBad(true)); };
  useEffect(again, []); void towns.value.length;
  const at = route.value.q.get("in") ?? "", all = festivals.value, list = soon(today()).filter((d) => !at || d.f.id === at || !d.f.id), open = all.filter((f) => !f.from && !f.every && (!at || f.id === at)), ids = [...new Set(all.map((f) => f.id).filter(Boolean))].map((id) => ({ v: id, t: townById(id)?.name ?? id })).sort((a, b) => a.t.localeCompare(b.t));
  if (!all.length) return <><Head title="Festivals" home="guide" />{bad ? <Empty title="The list did not load" text="It is part of the offline files." act="Try again" onTap={again} /> : <Wait text="Opening" />}</>;
  return <>
    <Head title="Festivals" sub="What is on along the coast, and the crowds that come with it" home="guide" />
    <Chips label="Town" value={at} options={[{ v: "", t: "All" }, ...ids]} onChange={(v) => go(v ? `festivals?in=${v}` : "festivals", true)} />
    {list.map((d) => <FestivalRow key={d.f.name} d={d} f={d.f} />)}
    {!list.length && !open.length && <p class="note" style="margin-top:14px">None listed for this town.</p>}
    {open.length > 0 && <Sect title="Days not announced or different each year">{open.map((f) => <FestivalRow key={f.name} d={null} f={f} />)}</Sect>}
  </>;
}
/** Festivals of one town from now on, the next first; then those whose days are not fixed. */
export function TownFestivals({ id }: { id: string }) {
  useEffect(() => { void loadThings().catch(() => {}); }, []);
  const l = soon(today()).filter((d) => d.f.id === id), open = festivals.value.filter((f) => f.id === id && !f.from && !f.every); if (!l.length && !open.length) return null;
  return <Sect title="Festivals" end={<button type="button" onClick={() => go("festivals")}>All</button>}>{l.map((d) => <FestivalRow key={d.f.name} d={d} f={d.f} brief />)}{open.map((f) => <FestivalRow key={f.name} d={null} f={f} brief />)}</Sect>;
}
/** What is on near here now or within three days: it fills trains and rooms. */
export function OnNow({ at }: { at: { lat: number; lon: number } }) {
  useEffect(() => { void loadThings().catch(() => {}); }, []);
  const l = soon(today(), isoDay(new Date(now.value + 3 * 86_400_000))).filter((d) => { const t = townById(d.f.id); return !d.f.id || (t && km(t, at) < 60); }).slice(0, 2); if (!l.length) return null;
  return <Sect title="On now or soon" end={<button type="button" onClick={() => go("festivals")}>All festivals</button>}>{l.map((d) => <FestivalRow key={d.f.name} d={d} f={d.f} />)}</Sect>;
}
