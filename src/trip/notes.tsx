// A diary: what you write, with the time and the nearest town filled in.
import { signal } from "@preact/signals";
import { shareText, tick } from "../app/native";
import { sayKm } from "../app/location";
import { here, toast } from "../app/state";
import { kept, newId } from "../app/store";
import { towns, townsNear } from "../guide/data";
import { nearStations, rail } from "../app/rail";
import { Btn, Empty, Head, Icon } from "../ui/kit";
import { dayLabel } from "../core/days";
import { Area, clock, sayDay, today } from "./util";
export interface Note { id: string; at: number; text: string; town?: string; lat?: number; lon?: number }
/** Newest first. */
export const notes = kept<Note[]>("notes", []);
const draft = kept<string>("notes.draft", ""), editing = signal<{ id: string; text: string } | null>(null);
function whereNow(): string | undefined {
  const f = here.value; void towns.value; void rail.value;
  if (!f) return undefined;
  const t = townsNear(f, 12)[0], s = nearStations(f, 1, 1, 60)[0];
  if (t && (!s || t.km <= s.km + 3)) return t.km < 3 ? t.t.name : `${sayKm(t.km)} from ${t.t.name}`;
  return s ? (s.km < 3 ? s.station.name : `${sayKm(s.km)} from ${s.station.name}`) : undefined;
}
export function NotesView() {
  const place = whereNow(), f = here.value, e = editing.value;
  const add = () => {
    const text = draft.value.trim(); if (!text) return;
    notes.value = [{ id: newId(), at: Date.now(), text, town: place, ...(f ? { lat: +f.lat.toFixed(5), lon: +f.lon.toFixed(5) } : {}) }, ...notes.value];
    draft.value = "";
  };
  const drop = (n: Note) => { const was = notes.value; editing.value = null; notes.value = was.filter((x) => x.id !== n.id); toast("Note deleted", "Undo", () => (notes.value = was)); };
  const save = () => { if (!e) return; const text = e.text.trim(); if (text) notes.value = notes.value.map((n) => (n.id === e.id ? { ...n, text } : n)); editing.value = null; };
  const share = () => void shareText([...notes.value].reverse().map((n) => `${dayLabel(today(n.at))}, ${clock(n.at)}${n.town ? `, ${n.town}` : ""}\n${n.text}`).join("\n\n"));
  let day = "";
  return <>
    <Head title="Notes" home="trip" end={notes.value.length ? <Btn icon="share-network" label="Share all notes as text" onTap={share} /> : undefined} />
    <Area value={draft.value} onInput={(v) => (draft.value = v)} hint="What happened, who you met, what to remember" />
    <div class="tp-under"><span class="note">{place ? `Now, ${place}` : "Time is added. Turn on GPS to add the town."}</span><Btn kind="main" disabled={!draft.value.trim()} onTap={add}>Save note</Btn></div>
    {!notes.value.length && <Empty title="No notes yet" text="They stay on this phone. Share them as text whenever you like." />}
    {notes.value.map((n) => { const d = today(n.at), head = d !== day && (day = d); return <div key={n.id}>{head && <h2 class="tp-day">{sayDay(d)}</h2>}
      <article class="tp-diary"><p class="note">{clock(n.at)}{n.town ? `, ${n.town}` : ""}</p>
        {e?.id === n.id ? <><Area focus value={e.text} onInput={(text) => (editing.value = { id: n.id, text })} hint="Your note" /><div class="acts"><Btn kind="main" onTap={save}>Save changes</Btn><Btn onTap={() => (editing.value = null)}>Cancel</Btn><Btn kind="danger" icon="trash" label="Delete note" onTap={() => drop(n)} /></div></>
          : <button type="button" class="tp-text" aria-label="Edit this note" onClick={() => { tick("select"); editing.value = { id: n.id, text: n.text }; }}><span>{n.text}</span><Icon n="pencil-simple" size={18} /></button>}
      </article></div>; })}
  </>;
}
