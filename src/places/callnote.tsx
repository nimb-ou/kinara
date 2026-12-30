// After ringing a stay: what did they say? It stands where you called from, and in every list the stay is in.
import { tick } from "../app/native";
import { now } from "../app/state";
import { clock } from "../app/sun";
import type { Spot } from "../app/types";
import { calledTo, note, type Said } from "../trip/calls";
const SAY: [Said, string][] = [["room", "Has a room"], ["full", "Full"], ["none", "No answer"]];
const at = (t: number) => clock(new Date(t));
/** In a list: the answer in one line. */
export function saidLine(s: Spot) {
  const c = calledTo(s, now.value);
  return !c?.said ? null : c.said === "room" ? <span class="gd">Has a room{c.price ? `, ₹${c.price}` : ""}, asked at {at(c.t)}</span> : <span class="cn-no">{c.said === "full" ? `Full, asked at ${at(c.t)}` : `No answer at ${at(c.t)}`}</span>;
}
export function CallNote({ s, brief }: { s: Spot; /** only while there is no answer yet */ brief?: boolean }) {
  const c = calledTo(s, now.value);
  if (!c || (brief && c.said)) return null;
  return <div class="cn"><p>Called at {at(c.t)}. {c.said ? "They said:" : "What did they say?"}</p>
    <div role="group" aria-label={`Answer of ${s.name}`}>{SAY.map(([v, t]) => <button type="button" class="chip" key={v} aria-pressed={c.said === v} onClick={() => { tick("select"); note(c, { said: c.said === v ? undefined : v }); }}>{t}</button>)}</div>
    {c.said === "room" && <label class="cn-p"><span>For how much?</span><span>₹</span><input inputmode="numeric" autocomplete="off" aria-label="Price for a night in rupees" placeholder="a night" value={c.price ?? ""} onInput={(e) => note(c, { price: e.currentTarget.value.replace(/\D/g, "").slice(0, 6) || undefined })} /></label>}</div>;
}
