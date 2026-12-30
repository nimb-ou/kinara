// The guides: the coast as one line of towns, and a page for each town in the order a tired arrival needs it.
import { signal } from "@preact/signals";
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { sayKm, wantGps } from "../app/location";
import { call, isMobile, openUrl, showPhone, tick, whatsapp } from "../app/native";
import { CallNote } from "../places/callnote";
import { TownFestivals } from "../places/festivals";
import { townShort } from "../trains/parts";
import { Strip as Pictures } from "../places/pics";
import { ring } from "../trip/calls";
import { rail, stationBy } from "../app/rail";
import { sheet, wide } from "../app/sheet";
import { go, here, locState, route, toast } from "../app/state";
import { aroundPath, spotPath, toPath, type Spot } from "../app/types";
import { map, mapReady, type LatLon, type Pin } from "../map/map";
import { catOf, GROUPS } from "../places/cats";
import { fromGuide, near, type Found } from "../places/data";
import { NextTrains } from "../trains";
import { straight } from "../trip/plan";
import { isSaved, toggleSaved } from "../trip/saved";
import { Board, Btn, Chips, Empty, Field, Head, Icon, Row, Sect, Wait } from "../ui/kit";
import { BANDS, loadGuide, numberIs, townById, towns, type Item, type Town } from "./data";
import "./guide.css";
import { answers, host, link, onStrip, plain, said, search, strip, wants, type Key, type StripStop } from "./logic";

const LoadState = ({ bad, again }: { bad: boolean; again: () => void }) => (bad ? <Empty icon="warning" title="The guide did not load" text="It is part of the app's files. If this is the first time you open Safar, it needs a network once." act="Try again" onTap={again} /> : <Wait text="Opening the guide" />);
function useGuide() {
  const [bad, setBad] = useState(false);
  const again = () => { setBad(false); loadGuide().catch(() => setBad(true)); };
  useEffect(() => { if (!towns.peek().length) again(); }, []);
  return { ok: towns.value.length > 0, bad, again };
}
const query = signal(""), want = signal(""); // kept while you look at a town and come back
const kmHere = (t: { lat: number; lon: number }) => (here.value ? sayKm(straight(here.value, t)) : null);

export function GuideView() {
  const { ok, bad, again } = useGuide(), all = towns.value, q = query.value.trim(), w = want.value, f = here.value;
  const list = useMemo(() => (w ? all.filter((t) => answers(t, w).length) : all), [all, w]);
  const hits = useMemo(() => (q ? search(all, q) : []), [all, q]);
  const shown = q ? [...new Set(hits.map((h) => h.t))] : list, sig = shown.map((t) => t.id).join();
  const first = useRef(true);
  useEffect(() => {
    if (!ok || !mapReady.value) return;
    map.dots("guide", shown.map((t) => ({ lat: t.lat, lon: t.lon, label: t.name, kind: "town", key: t.id })), (k) => go(`town/${k}`));
    const t = setTimeout(() => map.fit(shown.map((s): LatLon => [s.lat, s.lon]), 11), first.current ? 120 : 350); first.current = false;
    return () => clearTimeout(t);
  }, [ok, sig, mapReady.value]);
  useEffect(() => () => map.dots("guide", null), []);
  if (!ok) return <><Head title="Towns" home="discover" /><LoadState bad={bad} again={again} /></>;
  const areas = [...new Set(list.map((t) => t.area ?? ""))], opts = wants(all);
  const spot = f ? onStrip(strip(all), f) : null;
  return <>
    <Head title="Towns" sub={`${all.length} guides, north to south`} home="discover" />
    <Field value={query.value} onInput={(v) => (query.value = v)} hint="Town, beach, stay or food" />
    {!q && opts.length > 0 && <div class="g-wants"><Chips label="Only towns with" value={w || null} options={opts.map((o) => ({ v: o.id, t: o.t, icon: o.icon }))} onChange={(v) => (want.value = v === w ? "" : v)} /></div>}
    {q ? <Hits q={q} hits={hits} /> : <>
      {w ? <p class="note g-count" role="status">{list.length === 1 ? "1 town" : `${list.length} towns`}<button type="button" onClick={() => (want.value = "")}>Show all</button></p>
        : spot && f ? <Sect title="Nearest to you">{[...all].sort((a, b) => straight(f, a) - straight(f, b)).slice(0, 3).map((t) => <Row key={t.id} title={t.name} sub={t.tagline} end={straight(f, t) < 2 ? "You are here" : kmHere(t)} onTap={() => go(`town/${t.id}`)} />)}</Sect>
        : f ? <p class="note g-count">You are not near these towns now. The nearest is {sayKm(Math.min(...all.map((t) => straight(f, t))))} away.</p>
        : <Row lead={<Icon n="crosshair-simple" />} title={locState.value === "asking" ? "Looking for GPS" : "Show where I am on the line"} sub={locState.value === "denied" ? "Location is off now. Tap to allow it." : undefined} onTap={wantGps} />}
      {areas.map((a) => <Strip key={a} name={areas.length > 1 ? a || "Karwar to Kanyakumari" : spot && !w ? "All towns, north to south" : ""} towns={list.filter((t) => (t.area ?? "") === a)} want={w} />)}
    </>}
  </>;
}
function Strip({ name, towns, want: w }: { name: string; towns: Town[]; want: string }) {
  const stops = useMemo(() => strip(towns), [towns]), f = here.value, me = f && !w ? onStrip(stops, f) : null;
  const You = () => <li class="g-you"><span class="g-km" /><span class="g-line"><i /></span><span class="g-t">You are here</span></li>;
  let state = "";
  return <section>{name && <h2 class="g-area">{name}</h2>}<ol class="strip">
    {me?.after === -1 && <You />}
    {stops.map((s, i) => { const head = s.t.state !== state && (state = s.t.state); return <Stop key={s.t.id} s={s} head={head || ""} first={i === 0} last={i === stops.length - 1} want={w} you={me?.after === i ? <You /> : null} />; })}
  </ol></section>;
}
function Stop({ s, head, first, last, want: w, you }: { s: StripStop; head: string; first: boolean; last: boolean; want: string; you: ComponentChildren }) {
  const t = s.t, got = w ? answers(t, w) : [], away = kmHere(t);
  return <>
    {s.km !== null && <li class="g-gap" style={{ height: `${Math.round(14 + Math.min(s.km, 70) * 0.3)}px` }} aria-hidden="true"><span class="g-km">{sayKm(s.km)}</span><span class="g-line" /></li>}
    {head && <li class={`g-state${first ? " first" : ""}`}><span class="g-km" /><span class="g-line" /><span>{head}</span></li>}
    <li class={`${s.aside !== undefined ? "aside" : ""}${first ? " first" : ""}${last && !you ? " last" : ""}`}><button type="button" class="g-stop" onClick={() => { tick("select"); go(`town/${t.id}`); }}>
      <span class="g-km">{s.aside !== undefined ? <>{sayKm(s.aside)}<br />inland</> : ""}</span><span class="g-line"><i /></span>
      <span class="g-t"><b>{t.name}</b><small>{got.length ? got.slice(0, 3).join(", ") : t.tagline}</small></span>{away && <span class="g-away">{away}</span>}
    </button></li>
    {you}
  </>;
}
const WORD: Record<Key, string> = { do: "Things to do", eat: "Food", drink: "Drinks", stay: "Stay", beaches: "Beach" };
function Hits({ q, hits }: { q: string; hits: ReturnType<typeof search> }) {
  if (!hits.length) return <Empty title={`Nothing in the guide for “${q}”`} text="The guide covers a few entries per town. The Map tab searches every listed place." act="Search all places" onTap={() => go("")} />;
  return <div role="list" class="g-hits">{hits.map((h) => { const s = h.item && h.key ? fromGuide(h.t, h.key, h.item) : null, c = catOf(s?.cat ?? "town"); return <Row key={`${h.t.id}${h.key}${h.item?.name}`} lead={<span class="dotc" style={{ background: `var(${c.color})` }}><Icon n={c.icon} fill size={18} /></span>} title={h.item?.name ?? h.t.name} sub={h.item ? `${WORD[h.key!]}, ${h.t.name}` : h.t.tagline} end={kmHere(s ?? h.t)} onTap={() => go(s ? spotPath(s) : `town/${h.t.id}`)} />; })}</div>;
}

// ---- one town
const PRICES = { ...BANDS, ask: "Ask the price" } as const;
type Price = keyof typeof PRICES;
const bandOf = (s: Item): Price => s.band || "ask";
const bandPick = signal<Record<string, Price | "all">>({});
/** From you when you are near the town, else from its middle, and it says which. */
const awayIn = (t: Town, s: { lat: number; lon: number }) => { const me = here.value; return me && straight(me, t) < 30 ? `${sayKm(straight(me, s))} away` : `${sayKm(straight(s, t))} from the middle of town`; };
const KEYS: Key[] = ["stay", "eat", "drink", "do", "beaches"];
type Sec = "about" | "arrive" | Key | "around" | "trains" | "tips" | "src";

export function TownView() {
  const { ok, bad, again } = useGuide(), id = route.value.parts[1] ?? "", t = townById(id);
  if (!ok) return <><Head title="Town" home="guide" /><LoadState bad={bad} again={again} /></>;
  if (!t) return <><Head title="Town not found" home="guide" /><Empty title="There is no guide for this town" act="Open the guide" onTap={() => go("guide", true)} /></>;
  return <TownPage key={id} t={t} />;
}
function TownPage({ t }: { t: Town }) {
  const top = useRef<HTMLDivElement>(null), [sec, setSec] = useState<Sec>("about"), [only, setOnly] = useState<Key | null>(null), busy = useRef(false);
  const self: Spot = { name: t.name, cat: "town", lat: t.lat, lon: t.lon, town: t.id, area: t.state, text: t.tagline }, sv = isSaved(self);
  const secs = ([["about", "About", 1], ["arrive", "Getting here", t.arrive.length], ["stay", "Stay", 1], ["eat", "Food", t.eat.length], ["drink", "Drinks", t.drink?.length], ["do", "Do", t.do.length], ["beaches", "Beaches", t.beaches?.length], ["around", "Getting around", t.around.length], ["trains", "Trains", t.stations.length], ["tips", "Tips", t.tips.length], ["src", "Sources", t.src.length]] as [Sec, string, number | undefined][]).filter((s) => s[2]);
  const scroller = () => top.current?.closest<HTMLElement>(".scroller");
  const place = (s: Sec) => top.current?.parentElement?.querySelector<HTMLElement>(`[data-sec="${s}"]`);
  // which section is under the chips
  useEffect(() => {
    const box = scroller(); let raf = 0; if (!box) return;
    const read = () => { raf = 0; if (busy.current || !top.current) return; const line = top.current.getBoundingClientRect().bottom + 48; const cur = secs.map((s) => s[0]).filter((s) => (place(s)?.getBoundingClientRect().top ?? 1e9) <= line).at(-1) ?? "about"; setSec(cur); };
    const on = () => { raf ||= requestAnimationFrame(read); }, end = () => { busy.current = false; on(); };
    box.addEventListener("scroll", on, { passive: true }); box.addEventListener("scrollend", end);
    return () => { box.removeEventListener("scroll", on); box.removeEventListener("scrollend", end); cancelAnimationFrame(raf); };
  }, [t]);
  useEffect(() => { const row = top.current?.querySelector<HTMLElement>(".chips"), chip = row?.querySelector<HTMLElement>('[aria-pressed="true"]'); if (row && chip) row.scrollTo({ left: chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2, behavior: calm() }); }, [sec]);
  const jump = (s: Sec) => {
    const box = scroller(), el = place(s); if (!box || !el || !top.current) return;
    setOnly(null); setSec(s); busy.current = true; setTimeout(() => (busy.current = false), 900);
    // the chips stick to the top once the page has moved that far
    const y = box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top - top.current.offsetHeight - 14;
    box.scrollTo({ top: s === "about" ? box.scrollTop + top.current.parentElement!.getBoundingClientRect().top - box.getBoundingClientRect().top : y, behavior: calm() });
  };
  // the map: everything in the guide, or only what the page is showing
  const view: Key | null = only ?? (KEYS.includes(sec as Key) ? (sec as Key) : null), net = rail.value;
  const st = t.stations.map(stationBy).find((s) => s?.lat != null && s.lon != null);
  useEffect(() => {
    if (!mapReady.value) return;
    const pins: Pin[] = (view ? [view] : KEYS).flatMap((k) => (t[k] ?? []).flatMap((i, n) => { if (!i.lat || !i.lon) return []; const c = catOf(fromGuide(t, k, i).cat); return [{ lat: i.lat, lon: i.lon, icon: c.icon, color: c.color, key: `${k}:${n}`, label: i.name, rank: k === "stay" ? 2 : 1 }]; }));
    map.pins("town", pins, (key) => { const [k, n] = key.split(":"), i = t[k as Key]?.[+n]; if (i) go(spotPath(fromGuide(t, k as Key, i))); });
    map.dots("town", [{ lat: t.lat, lon: t.lon, label: t.name, kind: "town", color: "--mark" }]);
    const close = pins.filter((p) => straight(p, t) < 15).map((p): LatLon => [p.lat, p.lon]);
    const wait = setTimeout(() => map.fit(close.length ? (view ? close : [[t.lat, t.lon], ...close]) : [[t.lat, t.lon]], 14), 120);
    return () => clearTimeout(wait);
  }, [t, view, mapReady.value]);
  useEffect(() => () => { map.pins("town", null); map.dots("town", null); }, []);
  const onMap = (k: Key) => { setOnly(k); setSec("about"); sheet.to("half"); };
  const bring = (k: Key) => (!wide.value && (t[k] ?? []).some((i) => i.lat && i.lon) ? <button type="button" onClick={() => onMap(k)}>On the map</button> : null);
  const S = ({ s, title, end, children }: { s: Sec; title: string; end?: ComponentChildren; children: ComponentChildren }) => <div data-sec={s}><Sect title={title} end={end}>{children}</Sect></div>;
  return <div class="town">
    <div class="g-top" ref={top}>
      <Head title={t.name} sub={t.tagline} home="guide" end={<Btn icon="bookmark-simple" kind={sv ? "main" : "quiet"} label={sv ? "Remove from saved" : "Save this town"} onTap={() => { toggleSaved(self); toast(sv ? "Removed from saved places" : "Saved. It is under Trip."); }} />} />
      <Chips label="Go to" value={sec} options={secs.map(([v, x]) => ({ v, t: x }))} onChange={jump} />
    </div>
    <div data-sec="about"><p class="g-about">{said(t.about)}</p>{t.known_for.length > 0 && <p class="g-known">Known for: {t.known_for.join(", ")}</p>}{here.value && <p class="note">{straight(here.value, t) < 1.5 ? `You are in ${townShort(t)} now` : `${kmHere(t)} from you in a straight line`}</p>}</div>
    <Pictures at={t} km={10} title="Worth a look" say={(f) => awayIn(t, f.spot)} end={<button type="button" onClick={() => go(aroundPath(t, townShort(t)))}>On the map</button>} />
    {t.arrive.length > 0 && S({ s: "arrive", title: "Getting here", children: <>
      {t.arrive.map((a, i) => { const s = a.station ? stationBy(a.station) : null; return <div key={i} class="g-arrive">{a.station && <p class="g-from"><Board small name={s?.name ?? a.station} code={a.station} onTap={() => go(`trains/from/${a.station}`)} />{a.km ? <span>{a.km} km</span> : null}</p>}<p>{said(a.text)}</p></div>; })}
      <Btn kind="main" wide icon="navigation-arrow" onTap={() => go(toPath(t))}>Directions to {t.name}</Btn>
    </> })}
    {S({ s: "stay", title: "Where to stay", end: bring("stay"), children: <Stays t={t} /> })}
    {t.eat.length > 0 && S({ s: "eat", title: "Food", end: bring("eat"), children: t.eat.map((i, n) => <Entry key={n} t={t} k="eat" i={i} />) })}
    {!!t.drink?.length && S({ s: "drink", title: "Drinks", end: bring("drink"), children: t.drink.map((i, n) => <Entry key={n} t={t} k="drink" i={i} />) })}
    {t.do.length > 0 && S({ s: "do", title: "Things to do", end: bring("do"), children: t.do.map((i, n) => <Entry key={n} t={t} k="do" i={i} />) })}
    {!!t.beaches?.length && S({ s: "beaches", title: "Beaches", end: bring("beaches"), children: <>{t.beaches.map((i, n) => <Entry key={n} t={t} k="beaches" i={i} />)}<p class="note">The sea changes by the day. Red flags, lifeguards and local fishermen know more than this page.</p></> })}
    <TownFestivals id={t.id} />
    {t.around.length > 0 && S({ s: "around", title: "Getting around", children: <Lines list={t.around} /> })}
    {t.stations.length > 0 && S({ s: "trains", title: "Next trains from here", children: <>{st && net?.ready && <NextTrains at={{ lat: st.lat!, lon: st.lon! }} n={5} away={here.value && straight(here.value, t) < 30 ? sayKm(straight(here.value, { lat: st.lat!, lon: st.lon! })) : ""} />}{t.stations.map((c) => <Row key={c} lead={<Icon n="train" fill />} title={`All trains from ${stationBy(c)?.name ?? c}`} end={<Icon n="caret-right" size={18} />} onTap={() => go(`trains/from/${c}`)} />)}</> })}
    {t.tips.length > 0 && S({ s: "tips", title: "Good to know", children: <Lines list={t.tips} /> })}
    {t.src.length > 0 && S({ s: "src", title: "Where this comes from", children: <><p class="note">Written from the pages below and from open map listings. Prices and numbers change: call before you go.</p>{[...new Set(t.src.map(link).filter((u): u is string => !!u))].map((u) => <Row key={u} title={host(u)} sub={<span class="g-url">{u.replace(/^https?:\/\/[^/]+/, "") || "/"}</span>} end={<Icon n="arrow-up-right" size={18} />} onTap={() => openUrl(u)} />)}</> })}
  </div>;
}
const calm = (): ScrollBehavior => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth");
const Lines = ({ list }: { list: string[] }) => <ul class="g-lines">{list.map((x) => <li key={x}>{said(x)}</li>)}</ul>;
const Number_ = ({ i }: { i: Item }) => (i.phone ? <span class="num">{showPhone(i.phone)}{numberIs(i) && `, ${numberIs(i)}`}{i.alt && `. Another page gives ${showPhone(i.alt)}`}</span> : null);

function Stays({ t }: { t: Town }) {
  const all = t.stay, bands = (Object.keys(PRICES) as Price[]).filter((b) => all.some((s) => bandOf(s) === b)), pick = bandPick.value[t.id] ?? "all";
  const list = pick === "all" || !bands.includes(pick) ? all : all.filter((s) => bandOf(s) === pick);
  const more = <Listed t={t} known={all.map((s) => plain(s.name))} />;
  if (!all.length) return <><p class="note">No stay in {t.name} is written up yet.</p>{more}</>;
  return <>
    {bands.length > 1 && all.length > 2 && <Chips label="Price for two, one night" value={pick} options={[{ v: "all" as const, t: `All ${all.length}` }, ...bands.map((b) => ({ v: b, t: PRICES[b] }))]} onChange={(v) => (bandPick.value = { ...bandPick.value, [t.id]: v })} />}
    {list.map((s) => <Stay key={s.name} t={t} i={s} />)}
    {more}
  </>;
}
/** Stays from the open listings around the town, when the guide's own are not enough. */
function Listed({ t, known }: { t: Town; known: string[] }) {
  const [open, setOpen] = useState(!t.stay.length), [list, set] = useState<Found[] | null>(null), [bad, setBad] = useState(false), [n, setN] = useState(10);
  const load = () => { setBad(false); near(t, { cats: GROUPS[0].cats, km: 6, limit: 60, by: "best" }).then((x) => set(x.filter((f) => !known.includes(plain(f.spot.name)))), () => setBad(true)); };
  useEffect(() => { if (open && !list) load(); }, [open]);
  if (!open) return <Row lead={<Icon n="bed" fill />} title="More stays listed near here" sub="From open maps and Kerala Tourism" end={<Icon n="caret-down" size={18} />} onTap={() => setOpen(true)} />;
  return <div class="g-listed"><p class="note">Listed within 6 km. Those marked approved are on Kerala Tourism’s own list; the rest come from open maps and were not checked.</p>
    {bad ? <Empty title="The list of places did not load" act="Try again" onTap={load} /> : !list ? <Wait text="Looking around" /> : !list.length ? <p class="note">None listed.</p> : <>
      {list.slice(0, n).map(({ spot: s, km }) => <div class="g-entry" key={spotPath(s)}><button type="button" class="g-open" onClick={() => { tick("select"); go(spotPath(s)); }}><span class="g-mid"><b>{s.name}</b><span class="g-facts">{catOf(s.cat).t}, {sayKm(km)} from the middle of town{s.phone ? <><br />{showPhone(s.phone)}</> : ", no number listed"}{s.ok && <><br /><b>Approved by Kerala Tourism</b></>}</span></span></button>{s.phone && <Btn icon="phone" label={`Call ${s.name}`} onTap={() => ring(s)} />}</div>)}
      {list.length > n && <Btn wide onTap={() => setN(n + 20)}>Show more</Btn>}</>}
  </div>;
}
function Stay({ t, i }: { t: Town; i: Item }) {
  const s = fromGuide(t, "stay", i), sv = isSaved(s), price = i.price ? said(i.price) : i.band ? `${BANDS[i.band]}, ask the price` : "Ask the price";
  return <article class="g-stay">
    <button type="button" class="g-open" onClick={() => { tick("select"); go(spotPath(s)); }}><b>{i.name}</b><span>{catOf(s.cat).t} · {price}</span>{i.text && <p>{said(i.text)}</p>}</button>
    {!!(i.good?.length || i.watch?.length) && <ul class="g-pm">{i.good?.map((g) => <li key={g} class="g"><Icon n="check" size={17} /><span>{said(g)}</span></li>)}{i.watch?.map((g) => <li key={g} class="w"><Icon n="warning" size={17} /><span>{said(g)}</span></li>)}</ul>}
    {i.phone && <p class="note"><Number_ i={i} /></p>}
    <div class="acts">
      {i.phone && <Btn icon="phone" onTap={() => ring(s)}>Call</Btn>}
      {i.phone && isMobile(i.phone) && <Btn icon="whatsapp-logo" onTap={() => whatsapp(i.phone!, `Hello, is a room free at ${i.name}? For how much a night?`)}>WhatsApp</Btn>}
      {!i.phone && i.web && <Btn icon="globe" onTap={() => openUrl(/^https?:/.test(i.web!) ? i.web! : `https://${i.web}`)}>Website</Btn>}
      <Btn icon="navigation-arrow" label={`Directions to ${i.name}`} onTap={() => go(toPath(s))} />
      <Btn icon={sv ? "check" : "bookmark-simple"} label={sv ? `Remove ${i.name} from saved` : `Save ${i.name}`} kind={sv ? "main" : "quiet"} onTap={() => { toggleSaved(s); toast(sv ? "Removed from saved places" : "Saved. It is under Trip."); }} />
    </div>
    <CallNote s={s} />
  </article>;
}
const SWIM = { ok: ["check", "People swim here in calm weather", "good"], care: ["warning", "Swim with care", "care"], no: ["x", "Do not swim here", "bad"], "": ["info", "Not known if swimming is safe. Ask a lifeguard or local people.", ""] } as const;
const VEG = { veg: "vegetarian", both: "veg and non-veg", nonveg: "non-veg" };
function Entry({ t, k, i }: { t: Town; k: Key; i: Item }) {
  const s = fromGuide(t, k, i), c = catOf(s.cat), sw = k === "beaches" ? SWIM[i.swim ?? ""] : null;
  const facts = [k === "drink" || k === "do" ? c.t : "", i.doubt ? "not confirmed, phone first" : "", i.veg ? VEG[i.veg] : "", i.price ? said(i.price) : "", i.hours ? said(i.hours) : "", i.lat ? awayIn(t, s) : ""].filter(Boolean).join(", ");
  return <div class="g-entry">
    <button type="button" class="g-open" onClick={() => { tick("select"); go(spotPath(s)); }}><span class="dotc" style={{ background: `var(${c.color})` }}><Icon n={c.icon} fill size={18} /></span><span class="g-mid"><b>{i.name}</b>{facts && <span class="g-facts">{facts[0].toUpperCase() + facts.slice(1)}</span>}{sw && <span class={`g-swim ${sw[2]}`}><Icon n={sw[0]} size={17} />{sw[1]}</span>}{i.text && <p>{said(i.text)}</p>}{i.phone && <span class="note"><Number_ i={i} /></span>}</span></button>
    {i.phone && <Btn icon="phone" label={`Call ${i.name}`} onTap={() => call(i.phone!)} />}
  </div>;
}
