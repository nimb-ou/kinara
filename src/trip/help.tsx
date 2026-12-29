// Emergency. The first number is the only one to remember. Every number below was read on the page named beside it in December 2026.
import { useEffect, useState } from "preact/hooks";
import { locate, sayKm } from "../app/location";
import { call, openUrl, showPhone, tick } from "../app/native";
import { go, here, locState, now } from "../app/state";
import { spotPath } from "../app/types";
import { catOf } from "../places/cats";
import { near, type Found } from "../places/data";
import { Btn, Empty, Head, Icon, Sect, Wait } from "../ui/kit";
import { clock, copy } from "./util";

const NUMBERS: [num: string, who: string, about: string, from: string][] = [
  ["108", "Ambulance", "In Kerala", "keralatourism.org"],
  ["100", "Police", "", "keralatourism.org"],
  ["101", "Fire and rescue", "", "keralatourism.org"],
  ["1554", "Coast Guard", "Trouble at sea, toll free", "indiancoastguard.gov.in"],
  ["139", "Railway help on any train", "Press 1 for security or medical help", "pib.gov.in"],
  ["9846200100", "Kerala Police, on trains", "Railway alert number", "keralatourism.org"],
  ["9846100100", "Kerala Police, on highways", "Highway alert number", "keralatourism.org"],
  ["1363", "Tourist helpline", "All day, in Hindi, English and 10 more languages", "tourism.gov.in"],
];
const dial = (n: string) => (n.length === 10 ? call(n) : openUrl(`tel:${n}`));
export function HelpView() {
  void now.value;
  const f = here.value, old = f ? (Date.now() - f.t) / 60_000 : 0;
  const msg = f ? `I need help. I am at ${f.lat.toFixed(5)}, ${f.lon.toFixed(5)} (within ${Math.round(f.acc)} m, at ${clock(f.t)}). https://maps.google.com/?q=${f.lat.toFixed(5)},${f.lon.toFixed(5)}` : "";
  return <>
    <Head title="Emergency" home="trip" />
    <button type="button" class="tp-112" onClick={() => { tick("warning"); dial("112"); }}><b>112</b><span><strong>Call for any emergency</strong>Police, ambulance and fire, anywhere in India</span><Icon n="phone" size={28} /></button>
    <Sect title={f ? "Send where you are" : "Where you are"}>
      {f ? <>
        <p class="tp-coord num"><span>{f.lat.toFixed(5)}</span><span>{f.lon.toFixed(5)}</span></p>
        <p class="note">{`Within ${Math.round(f.acc)} m, at ${clock(f.t)}`}{old > 3 ? `. That is ${Math.round(old)} min old: move under open sky for a new one.` : ""}</p>
        <div class="acts"><Btn icon="chat-circle-text" onTap={() => openUrl(`sms:?&body=${encodeURIComponent(msg)}`)}>SMS</Btn><Btn icon="whatsapp-logo" onTap={() => openUrl(`https://wa.me/?text=${encodeURIComponent(msg)}`)}>WhatsApp</Btn><Btn icon="copy" label="Copy the position" onTap={() => void copy(`${f.lat.toFixed(5)}, ${f.lon.toFixed(5)}`, "Position copied")} /></div>
        <p class="note">SMS works without mobile data. You choose who gets it.</p>
      </> : locState.value === "denied" ? <Empty title="Location is off for Kinara" text="Turn it on in the phone's Settings, under Privacy, Location Services. Until then, tell them the nearest station, shop or signboard." />
        : locState.value === "asking" ? <Wait text="Looking for GPS. Under open sky it takes a few seconds." />
        : <><p class="note">{locState.value === "error" ? "GPS did not answer. Go near a window or outside and try again." : "Turn on GPS to read out or send your position."}</p><div class="acts"><Btn icon="crosshair-simple" onTap={() => void locate(true)}>Show my position</Btn></div></>}
    </Sect>
    <Sect title="Other numbers">{NUMBERS.map(([n, who, about, from]) => <button type="button" class="row tp-numrow" key={n} onClick={() => { tick("select"); dial(n); }}><span class="mid"><span class="t">{who}</span><span class="s">{about ? `${about}. ` : ""}From {from}</span></span><b class={n.length > 4 ? "long" : ""}>{n.length > 4 ? showPhone(n) : n}</b></button>)}</Sect>
    <Near title="Nearest hospitals" cat="hospital" /><Near title="Nearest police stations" cat="police" />
  </>;
}
function Near({ title, cat }: { title: string; cat: string }) {
  const f = here.value, key = f ? `${f.lat.toFixed(2)},${f.lon.toFixed(2)}` : "", [list, set] = useState<Found[] | null>(null), [bad, setBad] = useState(false), [again, setAgain] = useState(0);
  useEffect(() => { if (!f) return; let on = true; setBad(false); near(f, { cats: [cat], km: 25, limit: 5 }).then((x) => on && set(x), () => on && setBad(true)); return () => { on = false; }; }, [key, again]);
  if (!f) return null;
  return <Sect title={title}>{bad ? <Empty title="The list of places did not load" act="Try again" onTap={() => setAgain(again + 1)} /> : !list ? <Wait text="Looking around" /> : !list.length ? <p class="note">None listed within 25 km. Call 112.</p>
    : list.map(({ spot: s, km }) => <div class="tp-line tp-near" key={spotPath(s)}><button type="button" class="tp-main" onClick={() => { tick("select"); go(spotPath(s)); }}><span class="dotc"><Icon n={catOf(cat).icon} fill size={18} /></span><span class="tp-mid"><b>{s.name}</b><span>{sayKm(km)}{s.phone ? `, ${showPhone(s.phone)}` : ", no number listed"}</span></span></button>{s.phone && <Btn icon="phone" label={`Call ${s.name}`} onTap={() => call(s.phone!)} />}</div>)}
    {!!list?.length && <p class="note">From open maps, not checked. In an emergency call 112 first.</p>}</Sect>;
}
