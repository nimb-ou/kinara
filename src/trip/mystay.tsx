// Where you sleep, also when Kinara does not know the house: its name, where it is, and for how many nights.
import { useEffect, useState } from "preact/hooks";
import { km, sayKm } from "../app/location";
import { tick } from "../app/native";
import { nearStations } from "../app/rail";
import { sheet } from "../app/sheet";
import { go, here, route, toast } from "../app/state";
import { newId } from "../app/store";
import type { Spot } from "../app/types";
import { map, mapReady } from "../map/map";
import { catOf, GROUPS } from "../places/cats";
import { find } from "../places/data";
import { Btn, Head, Icon, Row } from "../ui/kit";
import { allStops, onDay, remove } from "./addto";
import type { Stop } from "./plan";
import { plans, putOn } from "./plans";
import { isoOf, readPlace } from "./ride";
import { In } from "./ticket";
import { Area, today } from "./util";

type Pt = { lat: number; lon: number };
export function MyStayView() { const q = route.value.q; return <Stay key={q.toString()} />; }
function Stay() {
  const q = route.value.q, old = allStops().find((s) => s.id === q.get("id")), day0 = old && plans.value.flatMap((p) => p.days).find((d) => d.stops.includes(old))?.date;
  // the last train of the trip that is still to come says where one sleeps next
  const ride = allStops().flatMap((s) => (s.ride && !s.done && s.ride.arr > Date.now() - 12 * 3_600_000 ? [s.ride] : [])).sort((a, b) => a.arr - b.arr)[0], ll = (q.get("ll") ?? "").split(",").map(Number);
  const [name, setName] = useState(old?.name ?? q.get("name") ?? ""), [phone, setPhone] = useState(old?.bed?.phone ?? q.get("phone") ?? ""), [iso, setIso] = useState(day0 ?? q.get("on") ?? (ride ? isoOf(ride.arr) : today())), [nights, setNights] = useState(old?.bed?.nights ?? 1), [note, setNote] = useState(old?.note ?? ""), [cat, setCat] = useState(old?.cat ?? q.get("cat") ?? "homestay");
  const [at, setAt] = useState<Pt | null>(old?.lat !== undefined ? { lat: old.lat, lon: old.lon! } : ll.length === 2 && ll.every(Number.isFinite) ? { lat: ll[0], lon: ll[1] } : null), [text, setText] = useState(""), [hits, setHits] = useState<Spot[]>([]);
  const by = here.value ?? ride?.b ?? map.center, found = text.trim() ? readPlace(text, ride?.b ?? by) : null, k = name.trim();
  useEffect(() => { if (at || k.length < 3) { setHits([]); return; } let on = true; const t = setTimeout(() => void find(k, by, 30).then((l) => { if (on) setHits(l.map((f) => f.spot).filter((s) => GROUPS[0].cats.includes(s.cat)).slice(0, 4)); }, () => {}), 200); return () => { on = false; clearTimeout(t); }; }, [k, !!at]);
  useEffect(() => { if (found && found !== "short") setAt(found); }, [text]);
  useEffect(() => { map.onTap((p) => { tick("tap"); setAt(p); }); return () => map.onTap(null); }, []);
  useEffect(() => { if (!mapReady.value) return; if (!at) { map.pins("one", null); if (ride?.b) map.fly(ride.b.lat, ride.b.lon, 13.5); return; } map.pins("one", [{ ...at, icon: "bed", color: "--stay", key: "one", label: k || "Your stay", rank: 9 }], undefined, "one"); map.fly(at.lat, at.lon, Math.max(14, map.center?.zoom ?? 14)); return () => map.pins("one", null); }, [at?.lat, at?.lon, mapReady.value]);
  useEffect(() => () => map.pins("one", null), []);
  const st = at ? nearStations(at, 1)[0] : undefined, far = ride?.b && at ? km(ride.b, at) : null, me = here.value;
  const save = () => { const num = phone.replace(/[^\d+]/g, "").replace(/^(?:\+91|0091|91|0)(?=\d{10}$)/, ""), s: Stop = { id: old?.id ?? newId(), name: k || "My stay", cat, ...(at ?? {}), ...(note.trim() ? { note: note.trim() } : {}), ...(old?.at ? { at: old.at } : {}), ...(old?.remind === false ? { remind: false } : {}), bed: { nights, ...(num ? { phone: num } : {}) } }; putOn(iso, s); toast(old ? "Changed" : `In your trip, ${onDay(iso)}`); go("trip", true); };
  return <>
    <Head title={old ? "Your stay" : "My stay"} home="trip" />
    <In label="Name" value={name} onInput={setName} hint="As the house calls itself" />
    {hits.length > 0 && <div class="tk-hits"><p class="note">Is it one of these?</p>{hits.map((s) => { const c = catOf(s.cat); return <Row key={`${s.lat}${s.name}`} lead={<span class="dotc" style={{ background: `var(${c.color})` }}><Icon n={c.icon} fill size={18} /></span>} title={s.name} sub={[c.t, s.area, by && `${sayKm(km(by, s))} away`].filter(Boolean).join(", ")} onTap={() => { setName(s.name); setAt({ lat: s.lat, lon: s.lon }); setCat(s.cat); if (s.phone && !s.central) setPhone(s.phone); }} />; })}</div>}
    <h2 class="nonum tk-h">Where it is</h2>
    {at ? <div class="tk-at"><Icon n="map-pin" fill size={22} /><span><b>{far !== null && far < 60 ? `${sayKm(far)} from ${ride!.toName} station` : st ? `${sayKm(st.km)} from ${st.station.name} station` : "On the map"}</b><span>In a straight line. Look at the map: is the pin right? Tap the map to move it.</span></span><Btn onTap={() => { setAt(null); setText(""); }}>Clear</Btn></div>
      : <><label class="tk-f"><span>Link or position</span><input type="text" value={text} placeholder="Google Maps link, or 9.601, 76.298" autoCapitalize="off" autoCorrect="off" autoComplete="off" onFocus={() => sheet.open("full", true)} onInput={(e) => setText(e.currentTarget.value)} /></label>
        {found === "short" ? <p class="note" role="status">This short link does not hold the position. Open it in Google Maps, press and hold the pin, and copy the two numbers it shows.</p> : text.trim() && !found ? <p class="note" role="status">No position in this. A plus code such as J8X5+2F works too.</p> : <p class="note">Or tap the map where it is.</p>}
        <div class="acts"><Btn icon="map-trifold" onTap={() => sheet.to("low")}>Show the map</Btn>{me && <Btn icon="crosshair-simple" onTap={() => setAt({ lat: me.lat, lon: me.lon })}>I’m there now</Btn>}</div></>}
    <div class="tk-two"><In label="First night" type="date" value={iso} onInput={(v) => v && setIso(v)} /><div class="tk-f tk-n" role="group" aria-label="Nights"><span>Nights</span><button type="button" aria-label="One night less" disabled={nights < 2} onClick={() => setNights(nights - 1)}><Icon n="minus" /></button><b aria-live="polite">{nights}</b><button type="button" aria-label="One night more" disabled={nights > 29} onClick={() => setNights(nights + 1)}><Icon n="plus" /></button></div></div>
    <In label="Phone" type="tel" mode="tel" value={phone} onInput={setPhone} max={20} />
    <Area value={note} onInput={setNote} hint="Price, who to ask for, how to find the gate" label="Note" />
    <div class="tk-save"><Btn kind="main" wide icon="check" disabled={!k && !at} onTap={save}>{old ? "Save" : "Add to my trip"}</Btn>{!at && <p class="note">Without its place there is no way there and no walking time.</p>}</div>
    {old && <div class="acts"><Btn icon="trash" kind="danger" onTap={() => { remove(old); go("trip", true); }}>Take it out of the trip</Btn></div>}
  </>;
}
