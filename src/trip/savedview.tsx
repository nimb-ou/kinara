// Saved places, nearest first, with a note on each.
import { signal } from "@preact/signals";
import { useEffect } from "preact/hooks";
import { sayKm } from "../app/location";
import { shareText, showPhone, tick } from "../app/native";
import { go, here, toast } from "../app/state";
import { spotKey, spotPath, toPath, type Spot } from "../app/types";
import { map, mapReady, type LatLon } from "../map/map";
import { catOf, GROUPS } from "../places/cats";
import { Btn, Chips, Empty, Head, Icon } from "../ui/kit";
import { straight } from "./plan";
import { addToPlan } from "./plans";
import { ring } from "./calls";
import { saved, type Saved } from "./saved";
import { Area } from "./util";

const kind = signal("all"), open = signal("");
/** Towns open their guide page, everything else its own. */
export const openSpot = (s: { cat?: string; town?: string; lat: number; lon: number; name: string }) => go(s.cat === "town" && s.town ? `town/${s.town}` : spotPath(s));
const groupOf = (s: Spot) => GROUPS.find((g) => g.cats.includes(s.cat))?.id ?? "other";
const patch = (k: string, note: string) => (saved.value = saved.value.map((s) => (spotKey(s) === k ? { ...s, note: note || undefined } : s)));
export const savedByDistance = () => { const f = here.value; return f ? [...saved.value].sort((a, b) => straight(f, a) - straight(f, b)) : saved.value; };

export function SavedView() {
  const f = here.value, groups = GROUPS.filter((g) => saved.value.some((s) => groupOf(s) === g.id)), rest = saved.value.some((s) => groupOf(s) === "other");
  const pick = kind.value === "all" || groups.some((g) => g.id === kind.value) || (kind.value === "other" && rest) ? kind.value : "all";
  const list = savedByDistance().filter((s) => pick === "all" || groupOf(s) === pick), sig = list.map(spotKey).sort().join();
  useEffect(() => {
    if (!mapReady.value) return;
    map.pins("saved", list.length ? list.map((s) => { const c = catOf(s.cat); return { lat: s.lat, lon: s.lon, icon: c.icon, color: c.color, key: spotKey(s), label: s.name }; }) : null, (k) => { const s = saved.value.find((x) => spotKey(x) === k); if (s) openSpot(s); });
    if (!list.length) return;
    const t = setTimeout(() => map.fit(list.map((s): LatLon => [s.lat, s.lon]), 14), 120);
    return () => clearTimeout(t);
  }, [sig, mapReady.value]);
  useEffect(() => () => map.pins("saved", null), []);
  const remove = (s: Saved) => { const was = saved.value; saved.value = was.filter((x) => x !== s); toast(`Removed ${s.name}`, "Undo", () => (saved.value = was)); };
  const text = () => list.map((s) => [s.name, [catOf(s.cat).t, s.area].filter(Boolean).join(", "), s.phone && showPhone(s.phone), s.note, `https://maps.google.com/?q=${s.lat.toFixed(5)},${s.lon.toFixed(5)}`].filter(Boolean).join("\n")).join("\n\n");
  return <>
    <Head title="Saved places" sub={saved.value.length ? `${saved.value.length} saved${f ? ", nearest first" : ", newest first"}` : undefined} home="trip" end={list.length ? <Btn icon="share-network" label="Share the list" onTap={() => void shareText(text())} /> : undefined} />
    {!saved.value.length && <Empty icon="bookmark-simple" title="Nothing saved yet" text="Tap the bookmark on any place, town or stay and it is kept here, also without a network." act="Look around" onTap={() => go("")} />}
    {groups.length + (rest ? 1 : 0) > 1 && <Chips label="Kind" value={pick} options={[{ v: "all", t: `All ${saved.value.length}` }, ...groups.map((g) => ({ v: g.id, t: g.t, icon: g.icon })), ...(rest ? [{ v: "other", t: "Other" }] : [])]} onChange={(v) => (kind.value = v)} />}
    {list.map((s) => { const k = spotKey(s), c = catOf(s.cat), on = open.value === k; return <article class="tp-item" key={k}>
      <div class="tp-line"><button type="button" class="tp-main" onClick={() => { tick("select"); openSpot(s); }}><span class="dotc" style={{ background: `var(${c.color})` }}><Icon n={c.icon} fill size={18} /></span><span class="tp-mid"><b>{s.name}</b><span>{[c.t, s.area, f && sayKm(straight(f, s))].filter(Boolean).join(", ")}</span></span></button><button type="button" class="tp-more" aria-expanded={on} aria-label={`More for ${s.name}`} onClick={() => { tick("select"); open.value = on ? "" : k; }}><Icon n={on ? "caret-up" : "dots-three"} size={24} /></button></div>
      {!on && s.note && <p class="tp-note">{s.note}</p>}
      {on && <div class="tp-open"><Area value={s.note ?? ""} onInput={(v) => patch(k, v)} hint="Your note" label={`Your note on ${s.name}`} /><div class="acts">{s.phone && <Btn icon="phone" onTap={() => ring(s)}>Call</Btn>}<Btn icon="flag" onTap={() => { addToPlan(s); toast(`Added to the plan`, "Open plan", () => go("plan")); }}>Add to plan</Btn><Btn icon="navigation-arrow" label="Directions" onTap={() => go(toPath(s))} /><Btn icon="trash" kind="danger" label={`Remove ${s.name}`} onTap={() => remove(s)} /></div></div>}
    </article>; })}
  </>;
}
