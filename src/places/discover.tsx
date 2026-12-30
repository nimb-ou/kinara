// Discover: follow a railway, the shore or a road and see what lies along it, or look around one piece of the map.
// The map stays above and the list runs below it; each shows what the other is at. Yellow boards say where to get off the train.
import { signal } from "@preact/signals";
import { failed, forget } from "../app/data";
import { Fragment, type ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { km, sayKm, sayMins, walkMins } from "../app/location";
import { showPhone, tick } from "../app/native";
import { loadRail, nearStations, rail, stationBy } from "../app/rail";
import { EDGES, sheet, sheetAt } from "../app/sheet";
import { back, go, here, now, route, seg } from "../app/state";
import { spotPath, type Spot } from "../app/types";
import { loadGuide, towns, townsNear } from "../guide/data";
import { map, mapReady, moved, panned, type LatLon } from "../map/map";
import type { P } from "../core/along";
import type { Network } from "../core/network";
import type { Mode } from "../route/graph";
import { isOld } from "../trains/change";
import { clock, shortName, townShort, weekMinute } from "../trains/parts";
import { board, DAY } from "../trains/plan";
import { PickStation } from "../trains/pick";
import { Btn, Chips, Empty, Icon, Row, Sect, Wait } from "../ui/kit";
import { paintOf } from "../ui/sign";
import { alongLine, byStop, HOP, type Node, type Stop } from "./along";
import { catOf, GROUPS, kindOf, WORTH } from "./cats";
import { boxAround, collect, type Box } from "./data";
import { DryNote, stateAt } from "./drinks";
import { coastLine, railLine, roadLine, shoreTowns, type Kind, type Line } from "./follow";
import { hires } from "./parts";
import { loadPhotos, photoOf, worthIt } from "./photos";
import { Pic } from "./pics";
import "./discover.css";

/** What stands on the map above the list: the name of the line. */
export const onMap = signal<ComponentChildren>(null);
const of = (id: string) => GROUPS.find((g) => g.id === id)!.cats;
const SHOW = [
  { id: "", t: "Worth a stop", ask: "For any of these", none: "Nothing worth a stop is listed", cats: WORTH }, { id: "beach", t: "Beaches", ask: "For a beach", none: "No beach is listed", cats: of("beach") }, { id: "see", t: "Sights", ask: "To see these", none: "No sight is listed", cats: of("see") },
  { id: "do", t: "Things to do", ask: "For these", none: "No activity is listed", cats: of("do").filter((c) => c !== "ayurveda") }, { id: "drink", t: "Toddy and bars", ask: "For a drink", none: "No bar, toddy shop or liquor shop is listed", cats: of("drink") }, { id: "eat", t: "Food", ask: "To eat", none: "No place to eat is listed", cats: of("eat") },
  { id: "stay", t: "Stay", ask: "To sleep", none: "No place to stay is listed", cats: of("stay") }, { id: "ride", t: "Bikes to hire", ask: "To hire a bike", none: "Nobody who hires out bikes is listed", cats: of("ride") },
];
type Show = (typeof SHOW)[number];
const calm = (): ScrollBehavior => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth");

/** The first sentence, or what else is known in a few words. */
function about(s: Spot) {
  const t = s.text?.match(/^.{12,}?[.!?](?=\s|$)/)?.[0] ?? s.text; if (t) return t;
  return [s.rents ? hires(s.rents) : kindOf(s) === s.name ? "" : kindOf(s), s.price && s.price.length < 40 ? s.price : "", s.ok ? "approved by Kerala Tourism" : "", s.area && !s.name.includes(s.area) ? s.area : ""].filter(Boolean).join(", ");
}
const DRINK = new Set(["toddy", "bar", "liquor"]);
function Card({ s, facts, on }: { s: Spot; facts: ComponentChildren; on: boolean }) {
  return <button type="button" class={`pcard${on ? " on" : ""}`} data-k={spotPath(s)} aria-current={on ? "true" : undefined} onClick={() => { tick("select"); go(spotPath(s)); }}><Pic s={s} small={DRINK.has(s.cat) && s.phone ? showPhone(s.phone) : undefined} /><span class="pc-t"><b>{s.name}<i class="vh">. </i></b><span class="pc-x">{about(s)}<i class="vh"> </i></span>{s.doubt && <span class="pc-d">Not confirmed, phone first</span>}<span class="pc-f">{facts}</span></span></button>;
}
const CHIPS = 57, STICK = 122; // what stays at the top of the list: the filters, and the board where a line is followed
const scroller = () => document.querySelector<HTMLElement>(".scroller")!;
/** The card at the top of the list, and a way to bring one there. */
function useTop(sig: string, stick = STICK): { cur: string; hand: boolean; jump: (k: string, /** to its stop, with the next train there */ stop?: boolean) => void } {
  const [cur, set] = useState(""), [hand, setHand] = useState(false); // hand: the list was moved, so the map may follow
  useEffect(() => {
    const box = scroller(); let raf = 0; if (!box) return;
    const read = () => { raf = 0; const y = box.getBoundingClientRect().top + stick + 50; let k = ""; for (const el of box.querySelectorAll<HTMLElement>("[data-k]")) if (el.getBoundingClientRect().bottom > y) { k = el.dataset.k!; break; } set(k); };
    const on = () => { setHand(true); raf ||= requestAnimationFrame(read); }; read(); box.addEventListener("scroll", on, { passive: true });
    const size = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => { raf ||= requestAnimationFrame(read); }); if (box.firstElementChild) size?.observe(box.firstElementChild); // something above the cards came later
    return () => { box.removeEventListener("scroll", on); size?.disconnect(); cancelAnimationFrame(raf); };
  }, [sig]);
  return { cur, hand, jump: (k, stop) => { const box = scroller(), card = box?.querySelector<HTMLElement>(`[data-k="${CSS.escape(k)}"]`), el = stop ? card?.closest("section") : card; if (el) box.scrollTo({ top: box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top - (stop ? CHIPS : stick) + 2, behavior: calm() }); else go(k); } };
}
/** Marks the places on the map with their painted boards; where boards would cover each other a dot stays. The one the list is at has a red frame and its name. */
function useMarks(list: Spot[], cur: Spot | undefined, jump: (k: string) => void) {
  const sig = list.map((s) => spotPath(s)).join(), key = cur ? spotPath(cur) : "", [ready, set] = useState(false), pin = (s: Spot, i: number) => ({ lat: s.lat, lon: s.lon, icon: catOf(s.cat).icon, color: catOf(s.cat).color, key: spotPath(s), sign: paintOf(s), rank: 500 - i });
  useEffect(() => { let on = true; void Promise.all([document.fonts.load('800 14px "Anek Latin Variable"'), document.fonts.load('600 14px "Anek Malayalam"', "കള്ള്")]).catch(() => {}).then(() => on && set(true)); return () => { on = false; }; }, []);
  useEffect(() => { map.dots("dd", list.map((s) => ({ lat: s.lat, lon: s.lon, kind: "small", color: "--ink", key: spotPath(s) })), jump); }, [sig]);
  useEffect(() => { if (ready) map.pins("dp", list.filter((s) => spotPath(s) !== key).map(pin), jump); }, [sig, key, ready]);
  useEffect(() => { if (ready) map.pins("dsel", cur ? [{ ...pin(cur, 0), label: cur.name }] : null, (k) => go(k), key, true); }, [sig, key, ready]);
  useEffect(() => () => { map.dots("dd", null); map.pins("dp", null); map.pins("dsel", null); map.line("dleg", null); }, []);
}
/** The next unreserved train from one station to each stop it reaches without a change, within a day. */
function nextTo(net: Network, from: string, at: number) {
  const i = net.stations.findIndex((s) => s.code === from), out = new Map<string, { dep: number; arr: number; old: boolean }>();
  if (i >= 0) for (const l of board(net, i, at, true)) for (let k = l.j + 1; k < l.train.st.length; k++) {
    if (l.train.arr[k] < 0) continue; const c = net.stations[l.train.st[k]].code, arr = l.dep + l.train.arr[k] - l.train.dep[l.j], had = out.get(c);
    if (!had || arr < had.arr) out.set(c, { dep: l.dep, arr, old: isOld(net, [l.train], Math.floor(l.dep / DAY)) });
  }
  return out;
}
const Filters = ({ show, path }: { show: Show; path: string }) => <div class="d-top"><Chips label="Show" value={show.id} options={SHOW.map((s) => ({ v: s.id, t: s.t }))} onChange={(id) => { go(link(path, id), true); sheet.y = 0; }} /></div>;
const link = (path: string, show: string) => { const [p, q = ""] = path.split("?"), x = new URLSearchParams(q); if (show) x.set("show", show); else x.delete("show"); return `${p}${x.size ? `?${x}` : ""}`; };

export function DiscoverView() {
  const r = route.value, show = SHOW.find((s) => s.id === (r.q.get("show") ?? "")) ?? SHOW[0], k = r.parts[1];
  useEffect(() => () => { onMap.value = null; }, []);
  if (k === "pick") return <Choose />;
  return k === "rail" || k === "coast" || k === "road" ? <Along key={r.path.split("?")[0]} show={show} /> : <Around key={r.q.get("at") ?? ""} show={show} at={r.q.get("at") ?? ""} />;
}
function useTitle(node: ComponentChildren, sig: string) { useEffect(() => { onMap.value = node; }, [sig]); }

// ---------------------------------------------------------------- along a line
/** The last lines and what lies along them, so that coming back from a place finds the list where it was. */
const kept = { line: new Map<string, Line>(), stops: new Map<string, Stop[]>(), open: new Map<string, ReadonlySet<number>>(), /** made while a file was missing */ part: new Set<string>() };
const keep = <T,>(m: Map<string, T>, k: string, v: T) => { m.delete(k); m.set(k, v); if (m.size > 6) m.delete(m.keys().next().value!); };
/** The line the address names; a text says why there is none, and `LOST` that a file did not load. */
const LOST = "This line did not load";
function useLine(): [Line | string | null, again: () => void] {
  const { parts: [, kind, a = "", b = ""], q } = route.value, net = rail.value, ready = !!net?.ready, key = `${kind}/${a}/${b}?${q.get("by")}${q.get("from")}`, [got, set] = useState<{ key: string; v: Line | string } | null>(() => (kept.line.has(key) ? { key, v: kept.line.get(key)! } : null)), [turn, setTurn] = useState(0), lost = failed.value;
  useEffect(() => {
    if (got?.key === key && typeof got.v !== "string") return;
    let on = true; const put = (v: Line | string | null) => { if (!on) return; if (v && typeof v !== "string") keep(kept.line, key, v); set({ key, v: v ?? "No such line is in the app." }); };
    if (kind === "rail") { if (lost.trains) put(LOST); else if (ready && (towns.value.length || lost.guide)) put(railLine(net!, a, b) ?? "No trains run between these two stations in the timetable."); }
    else if (kind === "coast") { if (lost.guide) put(LOST); else if (towns.value.length) void coastLine(a, b).then(put, () => put(LOST)); }
    else { const to = a.split(",").map(Number), f = q.get("from")?.split(","), me = here.peek(), from = f ? { lat: +f[0], lon: +f[1], name: f.slice(2).join(",") || "the start" } : me ? { lat: me.lat, lon: me.lon, name: "here" } : null; if (!from) put("Turn on GPS, or open the way to a place and tap Places along this way."); else void roadLine(from, { lat: to[0], lon: to[1], name: b || "the place" }, (q.get("by") as Mode) ?? "cycle").then((v) => put(typeof v === "string" ? "No way was found between the two." : v), () => put(LOST)); }
    return () => { on = false; };
  }, [key, ready, towns.value.length, lost.trains, lost.guide, turn]);
  return [got?.key === key ? got.v : null, () => { forget("trains", "guide", "shore"); set(null); setTurn(turn + 1); void loadRail().catch(() => {}); void loadGuide().catch(() => {}); }];
}
const NONE: ReadonlySet<number> = new Set();
const BYROAD = { walk: "On foot", cycle: "By cycle", drive: "By road" };
function Along({ show }: { show: Show }) {
  const r = route.value, [line, lineAgain] = useLine(), kind = r.parts[1] as Kind, ok = line && typeof line !== "string" ? line : null, id = `${r.path.split("?")[0]}|${r.q.get("by")}|${r.q.get("from")}|${show.id}`, [, redraw] = useState(0), [bad, setBad] = useState(0), [again, setAgain] = useState(0), all = kept.stops.get(id) ?? null, open = kept.open.get(id) ?? NONE;
  const listAgain = () => { forget(...LISTS); kept.stops.delete(id); kept.part.delete(id); setBad(0); setAgain(again + 1); };
  const setOpen = (o: ReadonlySet<number>) => { keep(kept.open, id, o); redraw((n) => n + 1); };
  useState(() => { if (kept.part.delete(id)) kept.stops.delete(id); }); // a short list is not kept for the next visit
  useEffect(() => { if (!ok || kept.stops.has(id)) return; let on = true; setBad(0); Promise.all([alongLine(ok.f, show.cats), loadPhotos().catch(() => {})]).then(([x]) => { if (on) { keep(kept.stops, id, show.id ? x : x.filter((s) => worthIt(s.spot))); if (missing()) kept.part.add(id); redraw((n) => n + 1); } }, () => on && setBad((n) => n + 1)); return () => { on = false; }; }, [ok, id, again]);
  const groups = useMemo(() => (ok && all ? byStop(all, ok.f.nodes, 3, open).map((g) => (kind === "road" ? { ...g, off: [] as Stop[] } : { ...g, best: g.best.filter((x) => x.from <= HOP), off: g.best.filter((x) => x.from > HOP) })) : []), [all, open, ok]), rows = groups.flatMap((g) => [...g.best, ...g.off]), sig = rows.map((x) => spotPath(x.spot)).join();
  const top = useTop(sig), len = ok ? Math.round(ok.f.way.len) : 0, turn = () => go(link(`discover/${kind}/${r.parts[3]}/${r.parts[2]}`, show.id), true);
  useTitle(<Crest title={ok ? heading(ok) : typeof line === "string" ? "Follow a line" : "Finding the line"} sub={!ok ? "" : `${kind === "rail" ? "Railway" : kind === "coast" ? "Along the shore" : BYROAD[(r.q.get("by") as Mode) ?? "cycle"]}, ${len} km`} onBack onTurn={ok && kind !== "road" ? turn : undefined} />, `${ok?.from}${ok?.to}${len}${line}${show.id}`);
  const net = rail.value, wk = weekMinute(now.value), mine = here.value ? nearStations(here.value, 1, 3)[0]?.station : undefined, first = ok?.f.nodes[0], start = !ok || kind !== "rail" ? undefined : here.value && first && km(here.value, first) < 4 ? first : (ok.f.nodes.find((n) => n.code === mine?.code) ?? first), // you may be nearer to a halt than to the big station the line begins at
    next = useMemo(() => (net?.ready && start?.code ? nextTo(net, start.code, wk) : null), [net, start?.code, wk]);
  const whole = () => map.fit(ok!.f.way.pts.map((p): LatLon => [p.lat, p.lon]), 13, 34);
  // the line, and the boards of the stops that have something
  useEffect(() => { if (!ok || !mapReady.value) return; const pts = ok.f.way.pts.map((p): LatLon => [p.lat, p.lon]); map.line("dl", pts, { color: "--ink", width: 5, far: kind === "rail" }); const t = setTimeout(whole, 160); return () => { clearTimeout(t); map.line("dl", null); }; }, [ok, mapReady.value]);
  const stops = groups.map((g) => g.node), cur = rows.find((x) => spotPath(x.spot) === top.cur) ?? rows[0], node = cur && ok ? ok.f.nodes[cur.node] : null;
  useMarks(rows.map((x) => x.spot), cur?.spot, (k) => top.jump(k));
  useEffect(() => { if (kind === "road") return; map.boards("db", stops.length ? stops.map((n) => ({ lat: n.lat, lon: n.lon, name: shortName(n), key: n.code ?? n.town ?? n.name, on: n === node })) : null, (k) => { const g = groups.find((g) => (g.node.code ?? g.node.town ?? g.node.name) === k); if (g) top.jump(spotPath((g.best[0] ?? g.off[0]).spot), true); }); }, [sig, node]);
  useEffect(() => () => map.boards("db", null), []);
  // the chosen place, tied to its stop; the map moves only when the list was moved, and at its top, also after another kind was chosen, it shows the whole line
  useEffect(() => {
    if (!cur || !node) { map.line("dleg", null); return; }
    const p: LatLon = [cur.spot.lat, cur.spot.lon], n: LatLon = kind === "road" ? (({ lat, lon }): LatLon => [lat, lon])(ok!.f.way.point(cur.at)) : [node.lat, node.lon];
    const t = setTimeout(() => { map.line("dleg", cur.from > 0.3 ? [n, p] : null, { color: "--mark", width: 3.5, dash: true }); if (!top.hand) return; if (sheetAt.peek() === "peek") whole(); else map.fit([n, p], kind === "road" ? 14.5 : 12.6, 34); }, 170);
    return () => clearTimeout(t);
  }, [top.cur, sig, top.hand]);
  if (typeof line === "string") return <><h1 class="vh">Discover</h1>{line === LOST ? <Empty title={line} text="It is part of the offline files." act="Try again" onTap={lineAgain} /> : <Empty title={line} act="Choose another line" onTap={() => go("discover/pick", true)} />}</>;
  return <>
    <h1 class="vh">{ok ? heading(ok) : "Discover"}</h1>
    <Filters show={show} path={r.path} />
    {!ok || (!all && !bad) ? <Wait text={ok ? "Looking along the line" : "Finding the line"} /> : bad && !all ? <Empty title="The list of places did not load" text="It is part of the offline files." act="Try again" onTap={listAgain} /> : <>{kept.part.has(id) && <Missing onTap={listAgain} />}{!groups.length ? <Empty title={`${show.none} beside this line`} text="Other kinds may be: choose one above." act={show.id ? "Show what is worth a stop" : undefined} onTap={() => go(link(r.path, ""), true)} /> : <>
      {show.id === "drink" && <DryNote at={inKerala(rows.map((x) => x.spot))} />}
      {groups.map((g) => <section key={g.i}><Stn n={g.node} kind={kind} ask={show.ask} start={start?.code} />
        {next && start && g.node.code && g.node.code !== start.code && <NextRow n={next.get(g.node.code)} from={start} to={g.node.code} at={wk} />}
        {[g.best, g.off].map((l, i) => <Fragment key={i}>{i === 1 && l.length > 0 && <h3 class="d-off">Further off, by road from {shortName(g.node)}</h3>}{l.map((x) => <Card key={spotPath(x.spot)} s={x.spot} on={spotPath(x.spot) === spotPath(cur!.spot)} facts={far(x, ok)} />)}</Fragment>)}
        {g.more > 0 && <button type="button" class="d-more" onClick={(e) => grow(e.currentTarget.parentElement!, () => setOpen(new Set([...open, g.i])))}>{g.more} more {kind === "road" ? "on this stretch" : `near ${shortName(g.node)}`}<Icon n="caret-down" size={18} /></button>}</section>)}
      <p class="note d-end">Up to {ok.f.way.reach} km off the line. Nobody has phoned these places for this app: call before you go far. <button type="button" onClick={() => go("about")}>Where this comes from</button></p></>}</>}
  </>;
}
/** The next train to this stop, on its way to all of them. */
function NextRow({ n, from, to, at }: { n?: { dep: number; arr: number; old: boolean }; from: Pick<Node, "name" | "code">; to: string; at: number }) {
  return <button type="button" class="d-next" onClick={() => { tick("select"); go(`trains/go/${from.code}/${to}`); }}><Icon n="train" fill size={18} /><span>{n ? <>Next train <b>{clock(n.dep, at)}</b> from {shortName(from)}, there <b>{clock(n.arr, at)}</b>{n.old ? ", by December’s times" : ""}</> : `No unreserved train without a change from ${shortName(from)} in the next 24 hours`}</span><Icon n="caret-right" size={18} /></button>;
}
/** "Alappuzha to Kollam"; "From here to Cherai Beach". */
const heading = (l: Line) => `${l.from === "here" ? "From here" : l.from} to ${l.to}`;
/** How far from the stop; along a road how far along, how far off, and on which side: the sea or the land. */
function far(x: Stop, l: Line) {
  if (l.kind !== "road") return x.spot.rough ? <>exact spot not known</> : <><b>{sayKm(x.from)}</b> from {l.kind === "rail" ? "the station" : "the town"}{x.from < 4 ? `, ${sayMins(walkMins(x.from))} on foot` : x.from > HOP ? " in a straight line, more by road" : ""}</>;
  if (x.out && !x.spot.rough) return <><b>{sayKm(x.off)}</b> {x.at < 0.01 ? "from the start" : "past the end"}</>;
  const p = l.f.way.point(x.at), up = x.spot.lat - p.lat, right = (x.spot.lon - p.lon) * Math.cos((p.lat * Math.PI) / 180);
  const way = Math.abs(up) > Math.abs(right) ? (up > 0 ? "to the north" : "to the south") : l.f.shore?.find(p) ? (right < 0 ? "on the sea side" : "on the land side") : right < 0 ? "to the west" : "to the east";
  return <><b>{sayKm(x.at)}</b> along, {x.spot.rough ? "exact spot not known" : x.off < 0.15 ? "right beside it" : <><b>{sayKm(x.off)}</b> {way}</>}</>;
}
/** A stop on its board: yellow for a station, sea green for a town on the shore, dark for a stretch of road. */
export function Stn({ n, kind, ask, start, still }: { /** not one of a list */ still?: boolean; n: Pick<Node, "name" | "code" | "town" | "at">; kind: Kind; ask: string; /** where the line begins */ start?: string }) {
  const name = kind === "road" ? n.name : shortName(n), st = kind === "rail" && n.code ? stationBy(n.code) : null, to = kind === "rail" ? (n.code === start ? `trains/from/${n.code}` : `trains/go/${start}/${n.code}`) : n.town ? `town/${n.town}` : "";
  const inner = <><small><span>{kind === "rail" ? (n.code === start && !still ? "Before you leave" : `${ask}, get off at`) : kind === "coast" ? "Near" : "On the way"}</span>{st?.local && st.local.length < 24 && <span lang={/[\u0d00-\u0d7f]/.test(st.local) ? "ml" : undefined}>{st.local.split(" ")[0]}</span>}</small><b style={{ "--n": String(Math.max(9, name.length)) }}>{name.toUpperCase()}</b></>;
  return <h2 class={`stn ${kind}${still ? " still" : ""}`}>{to ? <button type="button" aria-label={kind === "rail" ? `${name}: trains there` : `${name}: town guide`} onClick={() => { tick("select"); go(to); }}>{inner}</button> : <span>{inner}</span>}</h2>;
}
/** The name of what is followed, on a white board over the map. */
function Crest({ title, sub, onBack, onTurn, still }: { title: string; sub: string; onBack?: boolean; onTurn?: () => void; /** only a name, nothing to tap */ still?: boolean }) {
  return <div class="crest">{onBack && <button type="button" class="cr-b" aria-label="Back" onClick={() => back("discover")}><Icon n="caret-left" size={22} /></button>}{still ? <div class="cr-t"><b>{title}</b><span>{sub}</span></div> : <button type="button" class="cr-t" onClick={() => go("discover/pick")}><b>{title}</b><span>{sub || "Follow another line"}<Icon n="caret-down" size={15} /></span></button>}{onTurn && <button type="button" class="cr-b" aria-label="The other way round" onClick={() => { tick("select"); onTurn(); }}><Icon n="arrows-down-up" size={20} /></button>}</div>;
}

// ---------------------------------------------------------------- around one piece of the map
/** The piece of the map a list is made for: around you, where your hand moved the map, around a town or station it was opened from, or what the map happens to show. */
interface Area { by: "me" | "hand" | "at" | "map"; box: Box; /** where you were then */ me: P | null }
interface Kept extends Area { show: string; at: string; list: Spot[]; /** a file did not load */ part: boolean; view?: { lat: number; lon: number; zoom: number } | null }
const areaKept = signal<Kept | null>(null); // kept while you look at a place and come back, not when you have moved on
const SIDE = 16, MOVED = 4; // kilometres: to each side when it opens; after which it looks again around you
const movedOn = (k: Area, me: P | null) => !!me && (k.by === "map" || (k.by !== "at" && !!k.me && km(k.me, me) > (k.by === "me" ? MOVED : 25)));
const midOf = (b: Box): P => ({ lat: (b[0] + b[2]) / 2, lon: (b[1] + b[3]) / 2 });
/** Where it opens: around what was asked for, where your hand has just left the map, or around you. */
function opening(spot: P | null, me: P | null): Area | null {
  if (spot) return { by: "at", box: boxAround(spot, SIDE), me };
  const c = map.hand, b = c && map.box; if (c && b && (!me || km(c, me) > 12)) return { by: "hand", box: (b[2] - b[0]) * 111 < 12 ? boxAround(c, 8) : b, me };
  return me && { by: "me", box: boxAround(me, SIDE), me };
}
function Around({ show, at }: { show: Show; /** "lat,lon,name" of a town or station */ at: string }) {
  const r = route.value, fix = here.value, me = fix && { lat: fix.lat, lon: fix.lon }, ready = mapReady.value, [la, lo, ...rest] = at.split(","), spot = at && Number.isFinite(+la) && Number.isFinite(+lo) ? { lat: +la, lon: +lo } : null, label = rest.join(",");
  const [area, setArea] = useState<Area | null>(() => { const k = areaKept.peek(); if (k && k.at === at && !k.part && !movedOn(k, me)) return { by: k.by, box: k.box, me: k.me }; areaKept.value = null; return opening(spot, me); });
  const had = areaKept.value, kept = had && had.show === show.id && had.at === at ? had : null, seen = useRef(panned.peek()), [n, setN] = useState(20), [bad, setBad] = useState(false);
  const still = useRef(kept || area?.by === "hand" ? -1 : panned.peek()), kind = useRef(show.id); // unless you come back or moved the map yourself, it goes to where the best of the list can be seen
  // without GPS: what the map shows. As soon as GPS answers, and when you have travelled on: around you; not while you read further down
  useEffect(() => {
    if (me && (!area || (movedOn(area, me) && area.by !== "hand" && sheet.y < 60))) { still.current = panned.peek(); setArea({ by: "me", box: boxAround(me, SIDE), me }); return; }
    if (area || !ready) return; const t = setTimeout(() => { const b = map.box; if (b) setArea({ by: "map", box: b, me: null }); }, 500); return () => clearTimeout(t);
  }, [area, ready, fix]);
  // your hand moves the map: the list follows
  useEffect(() => { if (!ready || panned.value <= seen.current) return; const t = setTimeout(() => { const b = map.box; if (b) { seen.current = panned.peek(); setArea({ by: "hand", box: b, me }); } }, 250); return () => clearTimeout(t); }, [ready, panned.value]);
  useEffect(() => { if (kind.current !== show.id) { kind.current = show.id; if (area && area.by !== "hand") still.current = panned.peek(); } if (!area || (kept && kept.box === area.box)) return; let on = true; const { box } = area, mid = midOf(box), most = show.id === "" || show.id === "beach" || show.id === "see" ? 1.2 : 0.35, b: Box = [Math.max(box[0], mid.lat - most), Math.max(box[1], mid.lon - most), Math.min(box[2], mid.lat + most), Math.min(box[3], mid.lon + most)], size = Math.max(2, km({ lat: b[0], lon: b[1] }, { lat: b[2], lon: b[3] }) / 2);
    setN(20); setBad(false); const good = (s: Spot) => (s.score ?? 0) + (s.id ? 0.2 : 0) + (photoOf(s.id) ? 0.25 : 0) + (s.phone ? 0.05 : 0) - (km(s, mid) / size) * 0.5 - (s.rough ? 0.5 : 0) - (s.single ? 0.3 : 0);
    Promise.all([collect(show.cats, b, () => true), loadPhotos().catch(() => {})]).then(([l]) => { if (on) areaKept.value = { ...area, show: show.id, at, part: missing(), list: l.filter((s) => show.id || worthIt(s)).map((s) => [good(s), s] as const).sort((p, q) => q[0] - p[0]).slice(0, 80).map((x) => x[1]) }; }, () => on && setBad(true)); return () => { on = false; }; }, [area, show.id]);
  useEffect(() => { if (!kept || still.current !== panned.peek()) return; still.current = -1; const l = kept.list.slice(0, 5), m = midOf(kept.box); if (!l.length) map.fly(m.lat, m.lon, 10.8); else map.fit([...l.map((s): LatLon => [s.lat, s.lon]), ...(me && km(me, l[0]) < 15 ? [[me.lat, me.lon] as LatLon] : [])], 14.5, 34); }, [kept]);
  // a place moves the map to itself; back here it shows what it did before
  useEffect(() => { const v = kept?.view, t = v ? setTimeout(() => map.fly(v.lat, v.lon, v.zoom), 160) : 0; return () => { clearTimeout(t); const k = areaKept.peek(); if (k) areaKept.value = { ...k, view: map.center }; }; }, []);
  const again = () => { forget(...LISTS); setBad(false); areaKept.value = null; setArea((a) => a && { ...a, box: [...a.box] }); };
  const list = (kept?.list ?? []).slice(0, n), sig = list.map(spotPath).join(), top = useTop(sig, CHIPS), cur = list.find((s) => spotPath(s) === top.cur) ?? list[0], c = (void moved.value, map.center), near = c && c.zoom > 9 ? townsNear(c, 14)[0]?.t : undefined, name = area?.by === "at" && label ? label : near ? townShort(near) : c && c.zoom > 9 ? nearStations(c, 1, 14).map((s) => shortName(s.station))[0] : undefined;
  const from = spot && area?.by === "at" && !(me && km(me, spot) < 30) ? spot : me; // far from the town you look at, "412 km away" says nothing
  // going down the list, the map brings into view what it does not show; it never moves under your finger
  useEffect(() => { if (!cur || !top.hand || sheetAt.peek() === "peek") return; const t = setTimeout(() => { const b = map.box; if (b && !(cur.lat > b[0] && cur.lat < b[2] && cur.lon > b[1] && cur.lon < b[3])) map.fit([...(from && km(from, cur) < 40 ? [[from.lat, from.lon] as LatLon] : []), [cur.lat, cur.lon]], 13, 34); }, 170); return () => clearTimeout(t); }, [top.cur, top.hand]);
  useTitle(<Crest title={name ? `Around ${name}` : "This part of the map"} sub="Or follow a line" />, `${name}`);
  useMarks(list, cur, (k) => top.jump(k));
  return <>
    <h1 class="vh">Discover</h1>
    <Filters show={show} path={r.path} />
    <Suggest at={spot ?? me ?? (c && c.zoom > 9 ? c : null)} />
    {bad ? <Empty title="The list of places did not load" text="It is part of the offline files." act="Try again" onTap={again} /> : !kept ? <Wait text="Looking around" /> : <>
      {kept.part && <Missing onTap={again} />}
      {!list.length ? <Empty title={`${show.none} in this part of the map`} text="Move the map, or make it show more. Places are here for the coast from Gokarna to Kanyakumari and for Bengaluru." /> : <>
        {show.id === "drink" && <DryNote at={inKerala(list)} />}
        {list.map((s) => { const d = from && km(from, s); return <Card key={spotPath(s)} s={s} on={s === cur} facts={d === null ? (s.area ?? kindOf(s)) : s.rough ? "exact spot not known" : from === spot ? <><b>{sayKm(d)}</b> from {label || "there"}</> : <><b>{sayKm(d)}</b> away{d < 4 ? `, ${sayMins(walkMins(d))} on foot` : ""}</>} />; })}
        {kept.list.length > n && <button type="button" class="d-more" onClick={(e) => grow(e.currentTarget.parentElement!, () => setN(n + 20))}>Show more<Icon n="caret-down" size={18} /></button>}</>}</>}
    <Sect><Row lead={<Icon n="map-pin" />} title="Towns along the coast" sub={`${towns.value.length || 36} guides: stay, food, trains, tips`} end={<Icon n="caret-right" size={18} />} onTap={() => go("guide")} /><Row lead={<Icon n="confetti" />} title="Festivals" sub="What is on, and the crowds that come with it" end={<Icon n="caret-right" size={18} />} onTap={() => go("festivals")} /></Sect>
    <p class="note d-end">Move the map and the list follows. Photographs come from Wikimedia Commons while there is a network; those you have seen stay on the phone.</p>
  </>;
}
/** The files the lists are joined from. When one fails, the list is short, and says so. */
const LISTS = ["guide", "sights", "things", "photos"], missing = () => LISTS.some((k) => failed.peek()[k]);
const Missing = ({ onTap }: { onTap: () => void }) => <div class="warnbox"><Icon n="warning" /><span>A part of the list did not load, so some places are missing here. <button type="button" onClick={onTap}>Try again</button></span></div>;
/** A place of the list in Kerala, whose dry days are known. The line may begin in another state. */
const inKerala = (l: Spot[]) => l.find((s) => stateAt(s) === "Kerala") ?? null;
/** Shows more cards and moves the keyboard and the screen reader to the first new one. */
function grow(box: Element, more: () => void) {
  const all = () => [...box.querySelectorAll<HTMLElement>("[data-k]")], had = new Set(all().map((e) => e.dataset.k)); more();
  requestAnimationFrame(() => requestAnimationFrame(() => all().find((e) => !had.has(e.dataset.k))?.focus({ preventScroll: true })));
}
type Idea = { kind: Kind; t: string; path: string };
/** Lines that begin where you are: the towns that most trains go to from here, and a stretch of the shore both ways. */
function useIdeas(at: { lat: number; lon: number } | null | undefined): Idea[] {
  const [l, set] = useState<Idea[]>([]), net = rail.value, cell = at ? `${at.lat.toFixed(1)},${at.lon.toFixed(1)}` : "";
  useEffect(() => { let on = true; void shoreTowns().then((all) => {
    if (!on || !all.length || !net?.ready) return; const p = at ?? { lat: 9.97, lon: 76.29 }, i = all.reduce((m, t, j) => (km(t, p) < km(all[m], p) ? j : m), 0), far = km(all[i], p) > 60, out: Idea[] = [], a = nearStations(p, 1, 14)[0]?.station.code ?? all[i].stations[0];
    const go = direct(net, a), best = (side: (typeof all)[number][]) => side.flatMap((t) => { const s = stationBy(t.stations[0] ?? ""), d = km(t, p); return s?.lat && km(t, { lat: s.lat, lon: s.lon! }) < 6 && (far || (d > 45 && d < 130)) && go.get(s.code) ? [{ s, n: go.get(s.code)! }] : []; }).sort((x, y) => y.n - x.n)[0]?.s;
    for (const b of [best(all.slice(i + 1)), best(all.slice(0, i))]) if (b && b.code !== a && stationBy(a)) out.push({ kind: "rail", t: `${shortName(stationBy(a)!)} to ${shortName(b)}`, path: `discover/rail/${a}/${b.code}` });
    for (const side of [all.slice(i + 1), all.slice(0, i).reverse()]) { const t = side.find((t) => km(t, all[i]) > 30) ?? side.at(-1); if (t) out.push({ kind: "coast", t: `${townShort(all[i])} to ${townShort(t)}`, path: `discover/coast/${all[i].id}/${t.id}` }); }
    set(out);
  }).catch(() => {}); return () => { on = false; }; }, [cell, net?.ready, towns.value.length]);
  return l;
}
/** How many trains go from a station to each other one without a change. */
function direct(net: Network, code: string) {
  const at = net.stations.findIndex((s) => s.code === code), out = new Map<string, number>();
  for (const t of net.trains) { const j = t.st.indexOf(at); if (j >= 0) for (let k = j + 1; k < t.st.length; k++) { const c = net.stations[t.st[k]].code; out.set(c, (out.get(c) ?? 0) + 1); } }
  return out;
}
const LINE = { rail: ["Railway", "train"], coast: ["Shore", "island"], road: ["Road", "path"] } as const;
function Suggest({ at }: { at: { lat: number; lon: number } | null | undefined }) {
  const l = useIdeas(at); if (!l.length) return null;
  return <div class="d-lines" role="group" aria-label="Follow a line">{l.map((x) => <button type="button" key={x.path} class={x.kind} onClick={() => { tick("select"); go(x.path); }}><small><Icon n={LINE[x.kind][1]} fill size={14} />{LINE[x.kind][0]}</small><b>{x.t}</b></button>)}<button type="button" class="road" onClick={() => go("discover/pick")}><small><Icon n="path" size={14} />Any line</small><b>Choose your own</b></button></div>;
}
function Choose() {
  const [kind, setKind] = useState<Kind>("rail"), [a, setA] = useState(""), [b, setB] = useState(""), [ask, setAsk] = useState<"a" | "b" | null>(null), [shore, setShore] = useState<{ id: string; name: string }[]>([]), ideas = useIdeas(here.value), c = here.value ?? map.center;
  useTitle(ask ? null : <Crest title="Follow a line" sub="A railway, the shore or a road" onBack still />, `pick${!!ask}`);
  useEffect(() => { sheet.share(EDGES[ask ? 0 : 1]); }, [ask]);
  useEffect(() => { void shoreTowns().then((l) => setShore(l.map((t) => ({ id: t.id, name: townShort(t) })))).catch(() => {}); }, [towns.value.length]);
  useEffect(() => { if (kind === "rail" && !a && c) { const s = nearStations(c, 1)[0]; if (s) setA(s.station.code); } }, [rail.value?.stations.length, kind, !!c]);
  if (ask) return <PickStation to={ask === "b"} onPick={(code) => { (ask === "a" ? setA : setB)(code); setAsk(null); }} onBack={() => setAsk(null)} />;
  const name = (code: string) => stationBy(code)?.name ?? "", go2 = () => go(kind === "rail" ? `discover/rail/${a}/${b}` : `discover/coast/${a}/${b}`);
  const Town = ({ v, on, t }: { v: string; on: (x: string) => void; t: string }) => <label class="d-pick"><span>{t}</span><select value={v} onChange={(e) => on(e.currentTarget.value)}><option value="">Choose a town</option>{shore.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select><Icon n="caret-down" size={18} /></label>;
  return <>
    <h1 class="vh">Follow a line</h1>
    <div class="d-top"><Chips label="What to follow" value={kind} options={[{ v: "rail", t: "Railway", icon: "train" }, { v: "coast", t: "Shore", icon: "island" }, { v: "road", t: "Road or path", icon: "path" }]} onChange={(v) => { setKind(v); setA(""); setB(""); }} /></div>
    {kind === "rail" ? <><button type="button" class="d-pick" onClick={() => setAsk("a")}><span>From</span><b>{name(a) || "Choose a station"}</b><Icon n="caret-right" size={18} /></button><button type="button" class="d-pick" onClick={() => setAsk("b")}><span>To</span><b>{name(b) || "Choose a station"}</b><Icon n="caret-right" size={18} /></button></> : kind === "coast" ? <><Town t="From" v={a} on={setA} /><Town t="To" v={b} on={setB} /></> : <p class="d-how">Open the place you want to go to, tap the way on foot, by cycle or by road, and there <b>Places along this way</b>.</p>}
    <div class="acts">{kind === "road" ? <Btn kind="main" icon="magnifying-glass" onTap={() => go("")}>Search a place</Btn> : <Btn kind="main" disabled={!a || !b || a === b} onTap={go2}>Show what lies along it</Btn>}</div>
    {ideas.length > 0 && <Sect title="From here">{ideas.map((x) => <Row key={x.path} lead={<Icon n={LINE[x.kind][1]} fill />} title={x.t} sub={LINE[x.kind][0]} end={<Icon n="caret-right" size={18} />} onTap={() => go(x.path)} />)}</Sect>}
  </>;
}
/** The way to this page for a road: from the directions. */
export const alongRoad = (to: string, name: string, by: Mode, from: { lat: number; lon: number; name?: string } | null) => `discover/road/${to}/${seg(name)}?by=${by}${from ? `&from=${encodeURIComponent(`${from.lat.toFixed(5)},${from.lon.toFixed(5)},${from.name ?? ""}`)}` : ""}`;
