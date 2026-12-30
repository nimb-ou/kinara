// Map underneath, panel over it, tabs at the bottom. Each page says which tab it belongs to and how far the panel opens.
import type { ComponentType } from "preact";
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import { GuideView, TownView } from "../guide";
import { follow, map, startMap } from "../map/map";
import { MovesView, TicketsView, WordsView } from "../more";
import { FindView, HomeView, PlaceView } from "../places";
import { DrinksView } from "../places/drinks";
import { DiscoverView, onMap } from "../places/discover";
import { FestivalsView } from "../places/festivals";
import { RideRulesView } from "../places/ride";
import { RecordView, TrackView, recording } from "../record";
import { DirectionsView } from "../route";
import { RidingView, TrainView, TrainsView } from "../trains";
import { OutingsView } from "../trains/outings";
import { AboutView, CopyView, HelpView, MoneyView, MyStayView, NotesView, OfflineView, PlanView, RemindersView, SavedView, TicketView, TripView } from "../trip";
import { StoryView } from "../trip/story";
import { Icon } from "../ui/kit";
import { compass, locate, sayKm, wantGps } from "./location";
import { tick } from "./native";
import { edge, EDGES, sheet, sheetAt, stops, wide, type At } from "./sheet";
import { go, here, locState, route, toast, toastMsg } from "./state";

const TABS = [["", "Map", "map-trifold"], ["trains", "Trains", "train"], ["discover", "Discover", "compass"], ["record", "Record", "path"], ["trip", "Trip", "backpack"]] as const;
const PAGES: Record<string, { tab: string; view: ComponentType; /** split: the map above, the page's own list below it */ at: At | "split" }> = {
  "": { tab: "", view: HomeView, at: "low" }, find: { tab: "", view: FindView, at: "half" }, place: { tab: "", view: PlaceView, at: "half" }, drinks: { tab: "", view: DrinksView, at: "full" }, ride: { tab: "", view: RideRulesView, at: "full" }, festivals: { tab: "discover", view: FestivalsView, at: "full" }, to: { tab: "", view: DirectionsView, at: "half" },
  trains: { tab: "trains", view: TrainsView, at: "full" }, train: { tab: "trains", view: TrainView, at: "half" }, riding: { tab: "trains", view: RidingView, at: "half" }, tickets: { tab: "trains", view: TicketsView, at: "full" }, go: { tab: "", view: OutingsView, at: "full" },
  discover: { tab: "discover", view: DiscoverView, at: "split" }, guide: { tab: "discover", view: GuideView, at: "half" }, town: { tab: "discover", view: TownView, at: "half" },
  record: { tab: "record", view: RecordView, at: "half" }, track: { tab: "record", view: TrackView, at: "half" },
  trip: { tab: "trip", view: TripView, at: "full" }, saved: { tab: "trip", view: SavedView, at: "half" }, plan: { tab: "trip", view: PlanView, at: "half" }, ticket: { tab: "trip", view: TicketView, at: "full" }, mystay: { tab: "trip", view: MyStayView, at: "half" }, reminders: { tab: "trip", view: RemindersView, at: "full" }, money: { tab: "trip", view: MoneyView, at: "full" }, story: { tab: "trip", view: StoryView, at: "full" }, notes: { tab: "trip", view: NotesView, at: "full" }, help: { tab: "trip", view: HelpView, at: "full" }, offline: { tab: "trip", view: OfflineView, at: "full" }, about: { tab: "trip", view: AboutView, at: "full" }, copy: { tab: "trip", view: CopyView, at: "full" }, words: { tab: "trip", view: WordsView, at: "full" }, boats: { tab: "trip", view: MovesView, at: "full" },
};
/** The edge between map and list: pull it, or tap it for a larger list. */
function Grip() {
  const from = useRef<{ y: number; f: number; far: boolean } | null>(null);
  const set = (f: number) => sheet.share(Math.max(EDGES[0], Math.min(EDGES[2], f)));
  return <button type="button" class="grip" aria-label={edge.value! < 0.3 ? "Larger map" : "Larger list"} onClick={(e) => { if (e.detail === 0) set(edge.peek()! < 0.3 ? EDGES[1] : EDGES[0]); }}
    onPointerDown={(e) => { from.current = { y: e.clientY, f: edge.peek()!, far: false }; e.currentTarget.setPointerCapture(e.pointerId); }}
    onPointerMove={(e) => { const s = from.current; if (!s) return; const d = e.clientY - s.y; if (Math.abs(d) > 5) s.far = true; if (s.far) set(s.f + d / innerHeight); }}
    onPointerUp={() => { const s = from.current; from.current = null; if (!s) return; const f = edge.peek()!; set(s.far ? EDGES.reduce((a, b) => (Math.abs(b - f) < Math.abs(a - f) ? b : a)) : f < 0.3 ? EDGES[1] : EDGES[0]); tick("select"); }} onPointerCancel={() => { from.current = null; }} />;
}
const place = new Map<string, number>(); // where each page was scrolled to, for going back
const lastIn: Record<string, string> = {}; // the page each tab was left on
let was: string | null = null; // the page before this one
const LOOSE = new Set(["place", "to", "find", "drinks", "ride", "go"]); // pages that belong to the tab they were opened from
const tabOf = new Map<string, string>(); let under = "";
export function Shell() {
  const mapRef = useRef<HTMLDivElement>(null), box = useRef<HTMLDivElement>(null);
  const r = route.value, page = PAGES[r.parts[0] ?? ""] ?? PAGES[""], View = page.view, key = r.path.split("?")[0], loose = LOOSE.has(r.parts[0]);
  if (loose && (!r.back || !tabOf.has(key))) tabOf.set(key, under);
  const tab = (under = loose ? tabOf.get(key)! : page.tab);
  useLayoutEffect(() => { sheet.attach(box.current); startMap(mapRef.current!); }, []);
  useEffect(() => map.resize(), [wide.value]);
  lastIn[tab] = r.path; // with its day, time and filters
  useLayoutEffect(() => {
    if (was === key && box.current) return;
    was = key;
    const y = r.back ? place.get(key) : undefined, split = page.at === "split";
    if (split !== (edge.peek() !== null)) sheet.share(split ? EDGES[1] : null);
    if (wide.peek() || page.at === "split") { sheet.y = y ?? 0; return; }
    if (y !== undefined) sheet.y = y; else sheet.to(page.at, true);
  }, [key]);
  // a screen reader hears where it is after each step, and the title is that of the page
  const said = useRef(false);
  useEffect(() => {
    const name = () => { const h = box.current?.querySelector("h1"); document.title = r.parts[0] && h?.textContent ? `${h.textContent}, Safar` : "Safar"; return h; };
    const h = name(); if (said.current && h && !document.activeElement?.closest("input, textarea, dialog")) { h.tabIndex = -1; h.focus({ preventScroll: true }); } said.current = true;
    const t = setTimeout(name, 700); return () => clearTimeout(t); // names that come with the data
  }, [key]);
  useEffect(() => { const el = box.current!; const f = () => place.set(route.peek().path.split("?")[0], el.scrollTop); el.addEventListener("scrollend", f); return () => el.removeEventListener("scrollend", f); }, []);
  const s = stops(), on = follow.value;
  const locateTap = () => {
    tick("select");
    if (locState.value === "denied") return wantGps();
    void locate(); if (on === "follow") void compass(); // the next step turns the map with the phone
    if (!here.value) toast("Looking for GPS. Under open sky it takes a few seconds.");
    follow.value = on === "off" ? "follow" : on === "follow" ? "turn" : "follow";
    if (here.value && on === "off") map.fly(here.value.lat, here.value.lon, Math.max(map.center?.zoom ?? 14, 14)), (follow.value = "follow");
  };
  const rec = recording.value, split = edge.value !== null && !wide.value;
  return <>
    <div id="map" ref={mapRef} />
    {edge.value !== null && <div class="onmap">{onMap.value}</div>}
    <div class="maptools" style={wide.value ? { bottom: "24px" } : { top: "calc(var(--top) + 12px)" }}>
      <button type="button" aria-label="Show where I am" aria-pressed={on !== "off"} onClick={locateTap}><Icon n={on === "turn" ? "compass" : on === "follow" ? "navigation-arrow" : "crosshair-simple"} size={22} fill={on !== "off"} /></button>
    </div>
    <div class={`over${split ? " split" : ""}`}>{split && <Grip />}<div class="scroller" ref={box}><i class="snap" style="top:0" />{page.at === "low" && <i class="snap" style={`top:${s.low}px`} />}<i class="snap" style={`top:${s.half}px`} /><i class="snap" style={`top:${s.full}px`} /><div class="gap" /><main class="sheet"><View key={r.parts[0] ?? ""} /></main></div></div>
    {rec && r.parts[0] !== "record" && <button type="button" class="recbar" style={{ bottom: "calc(var(--tabs) + 8px)" }} onClick={() => go("record")}><i class={rec.paused ? "" : "live"} />{rec.paused ? "Paused" : "Recording"} · {sayKm(rec.km)}</button>}
    <nav class="tabs" aria-label="Main">{TABS.map(([id, t, icon]) => <button type="button" key={id} aria-current={tab === id ? "page" : undefined} onClick={() => { tick("select"); const same = tab === id; under = id; go(same ? id : (lastIn[id] ?? id)); if (same && key === id) sheet.to(sheetAt.peek() === "peek" ? "half" : "peek"); }}><Icon n={icon} size={24} fill={tab === id} />{t}</button>)}</nav>
    {toastMsg.value && <div class="toast" role="status" key={toastMsg.value.id}><span>{toastMsg.value.text}</span>{toastMsg.value.act && <button type="button" onClick={() => { toastMsg.value?.run?.(); toastMsg.value = null; }}>{toastMsg.value.act}</button>}</div>}
  </>;
}
