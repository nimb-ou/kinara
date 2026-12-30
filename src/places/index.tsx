// The first screen, finding places of a kind, and one place's page.
import { signal } from "@preact/signals";
import { Fragment } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { failed } from "../app/data";
import { asksAnew, HOW, km, muted, sayKm, sayMins, walkMins, wantGps } from "../app/location";
import { isMobile, native, openUrl, shareText, showPhone, tick, whatsapp } from "../app/native";
import { nearStations, rail } from "../app/rail";
import { inTab, iPhone, off } from "../app/offline";
import { sheet } from "../app/sheet";
import { go, here, locState, now, online, route, toast } from "../app/state";
import { clock, sun } from "../app/sun";
import { spotPath, toPath, type Spot } from "../app/types";
import { getWeather, SKY, weather } from "../app/weather";
import { dayNo } from "../core/days";
import { BANDS, towns, townsNear, type Band } from "../guide/data";
import { map, moved, panned } from "../map/map";
import { NextTrains } from "../trains";
import { likeNo, noAt } from "../trains/renum";
import { calledTo, ring } from "../trip/calls";
import { sayMB } from "../trip/files";
import { isSaved, toggleSaved } from "../trip/saved";
import { AddPlace } from "../trip/addto";
import { UpNext } from "../trip/ahead";
import { Btn, Chips, Empty, Field, Head, Icon, Row, Sect, Wait } from "../ui/kit";
import { CallNote, saidLine } from "./callnote";
import { catOf, GROUPS, kindOf, kindsFor } from "./cats";
import { find, loadPlaces, lookup, near, plain, type Found } from "./data";
import { DryNote, Listed } from "./drinks";
import { OnNow } from "./festivals";
import { Stn } from "./discover";
import { Dotc, Facts, hires } from "./parts";
import { Sign } from "../ui/sign";
import { Hero, Strip } from "./pics";
import "./places.css";

/** Where to measure from: you, or the middle of the map while GPS is off. */
const origin = () => here.value ?? (void moved.value, map.center);
const pinOf = (s: Spot, i: number) => ({ lat: s.lat, lon: s.lon, icon: catOf(s.cat).icon, color: catOf(s.cat).color, key: spotPath(s), label: s.name, rank: 100 - i });
const openSpot = (s: Spot) => { if (s.cat === "town" && s.town) go(`town/${s.town}`); else if (s.cat === "rail" && s.area) go(`trains/from/${s.area}`); else go(spotPath(s)); };
/** One place in a list: tap for its page, or straight to a call. */
export function SpotRow({ f, showKind = true, board }: { f: Found; showKind?: boolean; /** with its painted board, as in Discover */ board?: boolean }) {
  const s = f.spot, bits = [!origin() ? "" : s.rough ? (f.km < 3 ? "exact spot not known" : `about ${sayKm(f.km)}`) : `${sayKm(f.km)}${f.km < 4 ? `, ${sayMins(walkMins(f.km))} on foot` : ""}`, s.rents ? hires(s.rents) : showKind || s.word || s.lic ? kindOf(s) : "", f.note, s.central ? "booking line, not the house" : "", (s.price && s.price.length <= 40 ? s.price : undefined) ?? (f.km > 4 || s.cat === "rail" ? s.area : "")].filter(Boolean);
  return <><div class="pair"><Row lead={board ? <span class="mini"><Sign s={s} /></span> : <Dotc cat={s.cat} />} title={s.name} sub={<>{bits.join(" · ")}{saidLine(s)}{s.good?.length ? <span class="gd">{s.good.slice(0, 2).join(" · ")}</span> : null}{s.ok && <span class="okt"><Icon n="check" size={15} />Approved by Kerala Tourism</span>}</>} onTap={() => openSpot(s)} />{s.phone && <button type="button" class="side" aria-label={`Call ${s.name}`} onClick={() => { tick(); ring(s); }}><Icon n="phone" size={22} /></button>}</div><CallNote s={s} brief /></>;
}

/** Without the big files the map stays empty in a dead zone, so the first screen says so until they are here. */
function Unready() {
  const { step, have, total, map: whole } = off.value, n = total - have;
  if (whole || !["none", "part", "loading", "waiting", "error"].includes(step)) return null;
  const busy = step === "loading" || step === "waiting";
  return <Row lead={<Icon n="download-simple" />} title={busy ? `Fetching the map, ${sayMB(have)} of ${sayMB(total)}` : "The map is not on the phone yet"} sub={busy ? "Keep Safar open until it is done" : `Get it before you lose the network${n > 0 ? `, ${sayMB(n)}` : ""}`} end={<Icon n="caret-right" size={18} />} onTap={() => go("offline")} />;
}

/** What the app holds and where, said where nothing is listed. */
export const AREA = "Streets and places are here for the coast from Gokarna to Kanyakumari and for Bengaluru. Trains are here for all of India.";
const query = signal("");
/** The app's own pages, for someone who types what they want to do. */
const OWN: [path: string, icon: string, title: string, words: string][] = [
  ["go", "signpost", "Take me somewhere", "outing outings day trip ideas suggest where to go somewhere bored plan"], ["ticket", "ticket", "Put in a ticket", "ticket pnr booking irctc seat"], ["tickets", "ticket", "Unreserved tickets", "ticket unreserved uts general fare platform"], ["mystay", "bed", "My stay", "my stay hotel booking room address checkin"],
  ["plan", "flag", "Day by day", "plan itinerary schedule days"], ["reminders", "bell", "Reminders", "reminder reminders alarm notification"], ["money", "wallet", "Money", "money expense expenses spend budget cost rupees"], ["notes", "note-pencil", "Notes", "note notes diary journal"], ["story", "camera", "My journey", "story journey summary share picture memories recap"],
  ["words", "chat-circle-text", "Useful words", "words phrases malayalam kannada tamil language translate speak"], ["boats", "boat", "Boats, metro and buses", "boat ferry metro bus buses water"], ["help", "lifebuoy", "Emergency", "emergency help police ambulance sos 112 doctor lost"], ["offline", "download-simple", "Offline files", "offline download update version map files"], ["festivals", "calendar-blank", "Festivals", "festival festivals theyyam pooram event events"], ["drinks", "info", "Where drinks are sold", "alcohol liquor dry day bevco toddy bar beer rules"], ["record", "path", "Record a walk or ride", "record walk run ride track gps strava"], ["copy", "copy", "Your things in one file", "backup copy export import move phone"],
];
export const ownFor = (typed: string) => { const ws = plain(typed).split(" ").filter(Boolean); return !ws.length || ws.join("").length < 3 ? [] : OWN.filter(([, , t, w]) => { const has = `${plain(t)} ${w}`.split(" "); return ws.every((x) => has.some((h) => h.startsWith(x))); }).slice(0, 3); };
function Results({ q }: { q: string }) {
  const [r, set] = useState<Found[] | null>(null);
  useEffect(() => { let on = true; const t = setTimeout(() => void find(q, origin()).then((x) => on && set(x)), 90); return () => { on = false; clearTimeout(t); }; }, [q, rail.value?.stations.length, towns.value.length]);
  const k = plain(q), net = rail.value, trains = !net?.ready ? [] : /^\d{3,5}$/.test(k) ? likeNo(net, k).slice(0, 5) : k.length > 3 ? net.trains.filter((t) => t.of === undefined && plain(t.name).includes(k)).slice(0, 3) : [];
  if (!r) return <Wait text="Looking" />;
  const kinds = kindsFor(q), own = ownFor(q), first = /^\d/.test(k) ? 0 : r.findIndex((f) => f.spot.cat !== "town" && f.spot.cat !== "rail"), at = first < 0 ? r.length : first; // the town "Kannur" before the train "Kannur Express"
  if (!r.length && !trains.length && !kinds.length && !own.length) return <Empty title={`Nothing called "${q}"`} text="Try part of the name, a town, a station code or a train number. You can also paste a position such as 9.6012, 76.2990." />;
  const rows = (l: Found[]) => l.map((f) => <SpotRow key={spotPath(f.spot) + f.spot.cat} f={f} />);
  return <div>{own.map(([path, icon, t]) => <Row key={path} lead={<span class="tp-ic"><Icon n={icon} size={24} /></span>} title={t} sub="In Safar" end={<Icon n="caret-right" size={18} />} onTap={() => go(path)} />)}{kinds.map(({ cat, group }) => <Row key={cat} lead={<Dotc cat={cat} />} title={`${catOf(cat).many} nearby`} sub={here.value ? "All around you, the nearest first" : "Around the middle of the map, the nearest first"} end={<Icon n="caret-right" size={18} />} onTap={() => { kindNow.value = { ...kindNow.value, [group]: cat }; go(`find/${group}`); }} />)}{rows(r.slice(0, at))}{trains.map((t) => <Row key={t.no} lead={<span class="dotc" style={{ background: "var(--rail)", color: "var(--railink)" }}><Icon n="train" fill size={18} /></span>} title={t.name} sub={`Train ${noAt(net!, t, dayNo(now.value))}`} onTap={() => go(`train/${t.no}`)} />)}{rows(r.slice(at))}</div>;
}
export function HomeView() {
  const q = query.value, at = origin(), known = !!here.value, t = at ? townsNear(at, 45) : [], st = at ? nearStations(at, 1)[0] : undefined, [good, setGood] = useState<Found[] | null>(null), cell = at ? `${at.lat.toFixed(2)},${at.lon.toFixed(2)}` : "";
  useEffect(() => { map.onHold((p) => { tick("tap"); go(spotPath({ ...p, name: "Pinned place" })); }); return () => map.onHold(null); }, []);
  useEffect(() => { if (!at) return; void getWeather(at); }, [cell]);
  useEffect(() => { map.pins("near", good?.length && !q ? good.map((f, i) => pinOf(f.spot, i)) : null, (k) => go(k)); return () => map.pins("near", null); }, [good, q]);
  const w = weather.value, wOk = w && at && km(w, at) < 30 && now.value - w.at < 20 * 3600_000, s = at && sun(new Date(now.value), at.lat, at.lon);
  const name = t[0] && t[0].km < 9 ? t[0].t.name : st ? st.station.name : "";
  return <>
    <div class="home-top"><Field value={q} onInput={(v) => (query.value = v)} hint="Place, town, station or train" />{!q && <Chips label="Kinds of places" value={null} options={GROUPS.map((g) => ({ v: g.id, t: g.t, icon: g.icon }))} onChange={(v) => go(`find/${v}`)} />}</div>
    {q ? <Results q={q} /> : <>
      <div class="herenow"><span><h1>{name ? `${known ? "Near" : "Map at"} ${name}` : "Safar"}</h1><small>{s && `Sunset ${clock(s.set)}`}{wOk && ` · ${Math.round(w.temp)}°, ${SKY(w.code).toLowerCase()}`}{wOk && w.wave && ` · waves ${w.wave.h.toFixed(1)} m`}</small></span>{!known && <Btn kind="main" icon="crosshair-simple" onTap={wantGps}>{locState.value === "asking" ? "Looking" : "Use GPS"}</Btn>}</div>
      {locState.value === "denied" && <p class="note">Location is off for Safar. {!native && !muted.value ? "Tap Use GPS and allow it." : native || !iPhone ? HOW : `Safari does not ask again. ${HOW} That holds for every website. If Allow is chosen there already, look in Settings, Privacy & Security, Location Services, ${inTab ? "Safari Websites" : "Web"}.`} Until then the middle of the map counts as here.</p>}
      <Unready />
      <UpNext />
      {at && <button type="button" class="go-out" onClick={() => { tick("select"); go("go"); }}><Icon n="signpost" size={28} /><span><b>Take me somewhere</b><small>Outings by train, there and back</small></span><Icon n="caret-right" size={18} /></button>}
      {at && <NextTrains at={at} n={3} />}
      {at && <OnNow at={at} />}
      {t.length > 0 && <Sect title="Towns around here" end={<button type="button" onClick={() => go("guide")}>All towns</button>}>{t.slice(0, 3).map(({ t, km }) => <Row key={t.id} title={t.name} sub={t.tagline} end={sayKm(km)} onTap={() => go(`town/${t.id}`)} />)}</Sect>}
      {good && !good.length && !t.length && <p class="note" style="margin-top:14px">Nothing is listed within 9 km. {AREA}</p>}
      {at && <Strip at={at} title="Worth a look nearby" end={<button type="button" onClick={() => go("discover")}>On the map</button>} map={setGood} />}
      {wOk && <Sect title="Next hours"><div class="wx">{w.hours.filter((h) => h.t > now.value - 3600_000).slice(0, 14).map((h) => <div key={h.t}>{clock(new Date(h.t))}<b>{Math.round(h.temp)}°</b>{h.rain >= 10 ? `${h.rain}% rain` : "dry"}</div>)}</div><p class="note">Open-Meteo, fetched {clock(new Date(w.at))}. {w.wave ? `Highest waves today about ${w.wave.max.toFixed(1)} m. ` : ""}Ask people on the beach about currents before swimming.</p></Sect>}
      <p class="note" style="margin-top:22px">Hold a finger on the map to pin any spot.</p>
      {known && asksAnew.value && iPhone && !native && <p class="note" style="margin-top:10px">Does the iPhone ask for your location each time you open Safar? Settings, Apps, Safari, Location, Allow stops that, for every website in Safari.</p>}
    </>}
  </>;
}

const PARTS = ["Has a room", "", "Not asked yet", "Without a number: go and ask", "Full when you asked"], UNPRICED = ["Has a room", "", "Price not known: call and ask", "Price not known, and no number", "Full when you asked"], KNOWN = ["Looked up one by one", "Only listed on open maps: call first", "Only listed, without a number"];
const kindNow = signal<Record<string, string>>({}), byBest = signal(false), phoneOnly = signal(false), okOnly = signal(false), band = signal<Band | "">("");
const PAINTED = new Set(["stay", "eat", "drink", "beach", "see", "do", "ride"]);
export function FindView() {
  const id = route.value.parts[1] ?? "stay", g = GROUPS.find((x) => x.id === id) ?? GROUPS[0], kind = kindNow.value[g.id] ?? "all";
  const [centre, setCentre] = useState(() => { const o = origin(); return o ? { lat: o.lat, lon: o.lon, me: !!here.value } : null; }), [r, set] = useState<Found[] | null>(null), [err, setErr] = useState(false), [n, setN] = useState(40);
  const [auto, setAuto] = useState(true), follows = useRef(false), hand = useRef(0), me = here.value, price = g.id === "stay" ? band.value : ""; // auto: until you choose, GPS decides as soon as it answers
  // "Around you" stays true while you move: the distances at once, the order after 300 m, or after 3 km while you read further down
  useEffect(() => { if (me && (centre?.me ? km(me, centre) > (sheet.y < 160 ? 0.3 : 3) : auto)) { follows.current = !!centre?.me; setCentre({ lat: me.lat, lon: me.lon, me: true }); } else if (!centre && origin()) setCentre({ lat: origin()!.lat, lon: origin()!.lon, me: false }); }, [here.value, moved.value, auto]);
  useEffect(() => {
    if (!centre) return; let on = true; setErr(false); if (!follows.current) setN(40);
    const cats = kind === "all" ? g.cats.filter((c) => !["busstop", "fuel", "ayurveda"].includes(c)) : [kind];
    (async () => { let x: Found[] = []; for (const k of [3, 10, 30]) { x = await near(centre, { cats, km: k, limit: 160, by: byBest.value ? "best" : "near", ok: g.id === "stay" && okOnly.value }); if (x.length >= 12) break; } if (price) { const all = await near(centre, { cats, km: 30, limit: 9999, ok: okOnly.value }); x = [...all.filter((f) => f.spot.band === price), ...x.filter((f) => !f.spot.band)]; } return x; })().then((x) => on && set(x), () => on && setErr(true));
    return () => { on = false; };
  }, [centre, g.id, kind, byBest.value, okOnly.value, price, towns.value.length]);
  // those that have a room, then those you can ask, those without a number, and the full ones last
  const looked = g.id === "do" || g.id === "ride"; // here some were looked up on their own pages; those come first
  const part = (f: Found) => { if (looked) return f.spot.asof || f.spot.text ? 0 : f.spot.phone ? 1 : 2; const c = g.id === "stay" ? calledTo(f.spot, now.value)?.said : undefined; return c === "room" ? 0 : c === "full" ? 4 : price && f.spot.band === price ? 1 : g.id === "stay" && !f.spot.phone ? 3 : 2; };
  const list = (r ?? []).filter((f) => !phoneOnly.value || f.spot.phone).map((f) => (me && centre?.me ? { ...f, km: km(me, f.spot) } : f)).sort((a, b) => part(a) - part(b));
  const priced = price ? list.filter((f) => f.spot.band === price).length : 0;
  useEffect(() => { map.pins("find", list.length ? list.slice(0, 60).map((f, i) => pinOf(f.spot, i)) : null, (k) => go(k)); return () => map.pins("find", null); }, [r, phoneOnly.value]);
  useEffect(() => { const by = follows.current; follows.current = false; if (by && panned.peek() !== hand.current) return; hand.current = panned.peek(); if (r?.length && centre) map.fit([[centre.lat, centre.lon], ...list.slice(0, 12).map((f) => [f.spot.lat, f.spot.lon] as [number, number])], 16); }, [r]);
  const c = (void moved.value, map.center), away = c && centre && km(c, centre) > 1.5 && sheet.y < 700;
  return <>
    <Head title={g.t} sub={centre ? `${centre.me ? "Around you" : "Around the middle of the map"}${!r ? "" : price ? `, ${priced} at this price, ${list.length - priced} to ask` : `, ${list.length >= 160 ? "nearest 160" : `${list.length} found`}`}` : "Looking for where you are"} />
    {g.cats.length > 1 && <Chips label="Kind" value={kind} options={[{ v: "all", t: "All" }, ...g.cats.map((x) => ({ v: x, t: catOf(x).many }))]} onChange={(v) => (kindNow.value = { ...kindNow.value, [g.id]: v })} />}
    <div class="filters"><label class="chip pick"><span>{byBest.value ? "Best listed first" : "Nearest first"}</span><Icon n="caret-down" size={16} /><select aria-label="Order" value={byBest.value ? "best" : "near"} onChange={(e) => { tick("select"); byBest.value = e.currentTarget.value === "best"; }}><option value="near">Nearest first</option><option value="best">Best listed first</option></select></label>{g.id === "stay" && <label class={`chip pick${price ? " on" : ""}`}><span>{price ? BANDS[price] : "Any price"}</span><Icon n="caret-down" size={16} /><select aria-label="Price for two, one night" value={price} onChange={(e) => { tick("select"); band.value = e.currentTarget.value as Band | ""; }}><option value="">Any price</option>{(Object.keys(BANDS) as Band[]).map((b) => <option key={b} value={b}>{BANDS[b]}</option>)}</select></label>}{away && <button type="button" class="chip" onClick={() => { setAuto(false); setCentre({ lat: c.lat, lon: c.lon, me: false }); }}>Search here on the map</button>}{centre && !centre.me && here.value && <button type="button" class="chip" onClick={() => setCentre({ lat: here.value!.lat, lon: here.value!.lon, me: true })}>Around me</button>}{["stay", "eat", "drink", "do", "medical"].includes(g.id) && <button type="button" class="chip" aria-pressed={phoneOnly.value} onClick={() => (phoneOnly.value = !phoneOnly.value)}>With a phone</button>}{g.id === "stay" && <button type="button" class="chip" aria-pressed={okOnly.value} onClick={() => (okOnly.value = !okOnly.value)}>Approved by Kerala Tourism</button>}</div>
    {price && r && <p class="note" style="margin-top:10px">Few pages say what a night costs. {priced ? `Those within 30 km that ask ${BANDS[price].toLowerCase()} come first, then those you have to ask.` : `Nobody within 30 km is known to ask ${BANDS[price].toLowerCase()}. These you have to ask.`}</p>}
    {g.id === "move" && <><Row lead={<span class="dotc" style={{ background: "var(--need)" }}><Icon n="boat" fill size={18} /></span>} title="Public boat times" sub="Kochi Water Metro and backwater boats" end={<Icon n="caret-right" size={18} />} onTap={() => go("boats")} /><Row lead={<span class="dotc" style={{ background: "var(--need)" }}><Icon n="phone" fill size={18} /></span>} title="Bus stand numbers" sub="Ask for the next bus" end={<Icon n="caret-right" size={18} />} onTap={() => go("boats?show=stands")} /></>}
    {g.id === "drink" && <><DryNote at={centre} /><Row lead={<span class="dotc" style={{ background: "var(--drink)" }}><Icon n="info" fill size={18} /></span>} title="Rules, hours and dry days" sub="Legal age, what you may carry, the government’s lists" end={<Icon n="caret-right" size={18} />} onTap={() => go("drinks")} /></>}
    {g.id === "ride" && <Row lead={<span class="dotc" style={{ background: "var(--do)" }}><Icon n="info" fill size={18} /></span>} title="Before you hire" sub="Licence, helmet, the right number plate, auto fares" end={<Icon n="caret-right" size={18} />} onTap={() => go("ride")} />}
    {err || (failed.value.places && !r) ? <Empty title="The list of places did not load" text="It is part of the offline files." act="Try again" onTap={() => centre && setCentre({ ...centre })} /> : !r ? <Wait text="Looking around" /> : !list.length ? <Empty title={`No ${g.t.toLowerCase()} listed within 30 km`} text={`Move the map to another area and search there, or change the kind above. ${AREA}`} /> : <div>{list.slice(0, n).map((f, i) => { const p = part(f), head = i ? p !== part(list[i - 1]) : looked || !!price || p !== 2; return <Fragment key={spotPath(f.spot) + f.spot.cat}>{head && <h2 class="nonum">{looked ? KNOWN[p] : p === 1 && price ? BANDS[price] : (price ? UNPRICED : PARTS)[p]}</h2>}<SpotRow f={f} board={PAINTED.has(g.id)} showKind={g.cats.length > 1} /></Fragment>; })}{list.length > n && <Btn wide onTap={() => setN(n + 40)}>Show more</Btn>}</div>}
    <p class="note" style="margin-top:14px">From Overture Maps and OpenStreetMap{g.id === "stay" ? ", and Kerala Tourism’s own list of approved stays" : ""}. Nobody has phoned these places for this app: call before you go.</p>
  </>;
}

export function PlaceView() {
  const [ll = "", name = ""] = route.value.parts.slice(1), [lat, lon] = ll.split(",").map(Number);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return <><Head title="Place" /><Empty title="This link has no position in it" act="Go to the map" onTap={() => go("")} /></>;
  return <Place ll={ll} name={name} lat={lat} lon={lon} />;
}
function Place({ ll, name, lat, lon }: { ll: string; name: string; lat: number; lon: number }) {
  const [s, set] = useState<Spot>({ name, lat, lon, cat: name === "Pinned place" ? "pin" : "" }), [busy, setBusy] = useState(true);
  useEffect(() => { let on = true; setBusy(true); set({ name, lat, lon, cat: name === "Pinned place" ? "pin" : "" }); void lookup(lat, lon, name).then((x) => { if (on) { if (x) set(x); setBusy(false); } }).catch(() => on && setBusy(false)); map.fly(lat, lon, Math.max(15, map.center?.zoom ?? 15)); return () => { on = false; }; }, [ll, name]);
  useEffect(() => { const c = catOf(s.cat || "pin"); map.pins("one", [{ lat, lon, icon: c.icon, color: c.color, key: "one", label: s.name, rank: 9 }], undefined, "one"); return () => map.pins("one", null); }, [s]);
  const me = here.value, d = me ? km(me, s) : null, st = nearStations(s, 1)[0], sv = isSaved(s), g = encodeURIComponent(`${s.name} ${s.area ?? ""}`.trim()), stay = GROUPS[0].cats.includes(s.cat);
  const mine = me ? nearStations(me, 1)[0]?.station.code : undefined; // trains go there from the station near you
  const web = s.web ? (/^https?:/.test(s.web) ? s.web : `https://${s.web}`) : "", need = (u: string) => (online.value ? openUrl(u) : toast("That needs a network."));
  return <>
    <Head title={s.name} end={<Btn icon="bookmark-simple" kind={sv ? "main" : "quiet"} label={sv ? "Remove from saved" : "Save"} onTap={() => { toggleSaved(s); toast(sv ? "Removed from saved places" : "Saved. It is under Trip."); }} />} />
    <Hero s={s} />
    {s.local && <p class="pl-local" lang={tongue(s.local)}>{s.local}</p>}
    <p class="pl-kind">{[kindOf(s) === s.name ? "" : s.cat ? kindOf(s) : "", s.price && s.price.length <= 24 && !s.priced ? s.price : stay && s.band ? `${BANDS[s.band]}${s.price ? "" : ", ask the price"}` : stay && s.text ? "ask the price" : "", s.area].filter(Boolean).join(" · ")}</p>
    {s.text && <p class="pl-text">{s.text}</p>}
    {s.wiki && <p class="note pl-from">From <button type="button" onClick={() => need(`https://en.wikipedia.org/wiki/${encodeURIComponent(s.wiki!.replace(/ /g, "_"))}`)}>Wikipedia</button>, free to share under <button type="button" onClick={() => need("https://creativecommons.org/licenses/by-sa/4.0/")}>CC BY-SA 4.0</button>.</p>}
    {s.phone && <div class="acts"><Btn kind="main" icon="phone" onTap={() => ring(s)}>Call {showPhone(s.phone)}</Btn>{isMobile(s.phone) && !s.central && <Btn icon="whatsapp-logo" label="WhatsApp" onTap={() => whatsapp(s.phone!, stay ? "Hello, do you have a room for one person tonight? What is the price?" : "")} />}</div>}
    {s.phone && s.num && <p class="note pl-num">This number is {s.num}.{s.alt && ` Another page gives ${showPhone(s.alt)}.`}</p>}
    {stay && <CallNote s={s} />}
    {s.central && <p class="note" style="margin-top:8px">This is the booking line of a chain or agency with many houses, not the house itself. Say which one you mean.</p>}
    <h2 class="nonum pl-h">Directions{d !== null && <span>{sayKm(d)} in a straight line</span>}</h2>
    <div class="ways">{(["walk", "cycle", "drive"] as const).map((m) => { const k = d === null ? null : d * 1.3, t = k === null ? null : (k * 60) / (m === "walk" ? 4.7 : m === "cycle" ? 13 : 26); return <button type="button" key={m} onClick={() => { tick(); go(toPath(s, m)); }}><b>{t === null ? "Way" : t > 600 ? sayKm(k!) : `~${sayMins(t)}`}</b><span><Icon n={m === "walk" ? "person-simple-walk" : m === "cycle" ? "bicycle" : "motorcycle"} size={16} />{m === "walk" ? "on foot" : m === "cycle" ? "cycle" : "by road"}</span></button>; })}</div>
    {!busy && <AddPlace s={s} stay={stay} />}
    {(s.cat === "liquor" || s.cat === "toddy" || s.cat === "bar") && <DryNote at={s} toddy={s.cat === "toddy"} />}
    {s.doubt && <div class="warnbox"><Icon n="warning" /><span>Not confirmed. In December 2026 no page of its own showed that it still runs. {s.phone ? "Phone before you go." : "Ask in the town first."}</span></div>}
    {s.rough && <div class="warnbox"><Icon n="warning" /><span>Its exact spot is not known: the pin is only the middle of the area. Ask for directions {s.phone ? "on the phone" : "on the way"}.</span></div>}
    {s.single && !s.rough && <p class="note" style="margin-top:8px">Only one source gives its position. Ask on the way if you do not see it.</p>}
    {s.big && <p class="note" style="margin-top:8px">It covers a large area and the pin is its middle, not the entrance.</p>}
    {st && st.km > 0.4 && st.km < 30 && s.cat !== "rail" && <Stn still kind="rail" ask={`For this place, ${sayKm(st.km)} off`} n={{ name: st.station.name, code: st.station.code, at: 0 }} start={mine && mine !== st.station.code ? mine : st.station.code} />}
    {s.ok && <div class="okbox"><Icon n="check" /><span><b>Approved by Kerala Tourism</b>{s.ok[0] === "Approved" ? "Serviced villa" : s.ok[0]}, valid until {new Date(s.ok[1]).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}. The phone number is from their official list.{s.ok[2] && <small>{s.ok[2]}</small>}</span></div>}
    <Facts s={s} />
    {s.lic && <Listed s={s} />}
    {(s.good?.length || s.watch?.length) ? <ul class="pm">{s.good?.map((x) => <li class="g" key={x}><Icon n="check" />{x}</li>)}{s.watch?.map((x) => <li class="w" key={x}><Icon n="warning" />{x}</li>)}</ul> : null}
    {!s.text && !s.ok && !s.lic && !busy && s.cat && s.cat !== "pin" && <p class="note" style="margin-top:12px">Only its listing is known. {s.phone ? "Call before you go." : "Look it up when you have a network."}</p>}
    <Sect><div class="links">
      {s.hours && <Row lead={<Icon n="clock" />} title={s.hours} sub="Opening hours, as listed" />}
      {web && <Row lead={<Icon n="globe" />} title={s.web!.replace(/^https?:\/\/(www\.)?/, "")} sub="Website" onTap={() => need(web)} />}
      {stay && <Row lead={<Icon n="ticket" />} title="Rooms and prices" sub="Search on Booking.com" onTap={() => need(`https://www.booking.com/searchresults.html?ss=${g}`)} />}
      {s.cat !== "pin" && <Row lead={<Icon n="map-pin" />} title="Photos and reviews" sub="Google Maps" onTap={() => need(`https://www.google.com/maps/search/?api=1&query=${g}`)} />}
      {s.town && <Row lead={<Icon n="compass" />} title={towns.value.find((t) => t.id === s.town)?.name ?? "Town"} sub="Town guide" onTap={() => go(`town/${s.town}`)} />}
      <Row lead={<Icon n="share-network" />} title={`${lat.toFixed(5)}, ${lon.toFixed(5)}`} sub="Share this place" onTap={() => void shareText(`${s.name}\nhttps://maps.google.com/?q=${lat},${lon}`)} />
      {s.src && <Row lead={<Icon n="info" />} title={s.src.replace(/^https?:\/\/(www\.)?/, "").split("/")[0]} sub="Where this comes from" onTap={() => need(s.src!)} />}
    </div></Sect>
    {!native && !online.value && <p class="note">No network. Calls and directions still work.</p>}
  </>;
}
/** The language of a name in the local script, for the screen reader and the right letters. */
const tongue = (x: string) => (/[\u0d00-\u0d7f]/.test(x) ? "ml" : /[\u0c80-\u0cff]/.test(x) ? "kn" : "ta");
void loadPlaces;
