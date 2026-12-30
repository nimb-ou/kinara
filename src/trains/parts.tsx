// Small things the train pages share: words for times, towns at a station, the painted line of stops, lines on the map.
import { computed } from "@preact/signals";
import type { ComponentChildren } from "preact";
import { useEffect } from "preact/hooks";
import { failed } from "../app/data";
import { km } from "../app/location";
import { tick } from "../app/native";
import { loadRail, rail } from "../app/rail";
import { dayMs, minuteNo } from "../core/days";
import { fmtTime } from "../core/format";
import type { Network, Station, Train } from "../core/network";
import { towns, type Town } from "../guide/data";
import { map, type Dot, type LatLon } from "../map/map";
import { Board, Empty, Icon, Wait } from "../ui/kit";
import { DAY } from "./plan";

/** Now, in the planner's minutes (core/days.ts). */
export const weekMinute = minuteNo;
const NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], FULL = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const dayShort = (d: number) => NAMES[((d % 7) + 7) % 7];
export const dayFull = (d: number) => FULL[((d % 7) + 7) % 7];
/** "Fri 1" and "Friday 1 January" */
export const dayNum = (d: number) => `${dayShort(d)} ${new Date(dayMs(d) + 43_200_000).getUTCDate()}`;
export const dateFull = (d: number) => `${dayFull(d)} ${new Date(dayMs(d) + 43_200_000).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })}`;
/** "09:25", with the day when it is not the day of `ref`. */
export const clock = (m: number, ref: number) => fmtTime(m) + (Math.floor(m / DAY) === Math.floor(ref / DAY) ? "" : ` ${dayShort(Math.floor(m / DAY))}`);
/** "in 25 min", "in 4 h 48": short, for a narrow column. */
export const inShort = (mins: number) => { const m = Math.round(mins); return m < 60 ? `in ${m} min` : `in ${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60}` : ""}`; };
/** "today at 07:25", "tomorrow at 07:25", "on Friday at 07:25" */
export const dayAt = (m: number, today: number) => { const at = Math.floor(m / DAY), d = at - Math.floor(today / DAY); return `${d === 0 ? "today" : d === 1 ? "tomorrow" : d === -1 ? "yesterday" : `on ${d > 0 && d < 7 ? dayFull(at) : dateFull(at)}`} at ${fmtTime(m)}`; };

/** The end of a link to the trains page: from that moment on. Nothing when it is past, or beyond the week the page can show. */
export const from1 = (m: number, wk: number) => (m <= wk || Math.floor(m / DAY) - Math.floor(wk / DAY) > 6 ? "" : `?at=${fmtTime(m)}${Math.floor(m / DAY) === Math.floor(wk / DAY) ? "" : `&day=${((Math.floor(m / DAY) % 7) + 7) % 7}`}`);

export const shortName = (s: { name: string }) => s.name.replace(/^KSR /, "").replace(/ (Junction|Jn\.?|Central|Terminus|Sivagiri|Halt Station|Halt)$/i, "");
const townMap = computed(() => {
  const m = new Map<string, Town[]>();
  for (const t of towns.value) for (const c of t.stations) (m.get(c) ?? m.set(c, []).get(c)!).push(t);
  // the town whose own station this is comes first, then the nearest
  for (const [c, l] of m) { const s = rail.value?.stations.find((x) => x.code === c); if (s?.lat != null) l.sort((a, b) => Number(b.stations[0] === c) - Number(a.stations[0] === c) || km(a, s as { lat: number; lon: number }) - km(b, s as { lat: number; lon: number })); }
  return m;
});
/** Guide towns you reach from a station, its own first. */
export const townsAt = (code: string): Town[] => townMap.value.get(code) ?? [];
/** The town whose main station this is. A second station of a town (Karunagapalli, for Kayamkulam) goes by its own name. */
export const townOwn = (code: string) => townsAt(code).find((t) => t.stations[0] === code) ?? null;
/** "Mararikulam (Marari beach)" -> "Mararikulam", "Udupi and Malpe" -> "Udupi" */
export const townShort = (t: Town) => t.name.split(/ and | \(/)[0];

/** Loading and failure, the same on every train page. */
export function Need({ what = "timetable", children }: { what?: "timetable" | "stations"; children: () => ComponentChildren }) {
  const net = rail.value;
  if (net && (what === "stations" || net.ready)) return <>{children()}</>;
  if (failed.value.trains) return <Empty icon="warning" title="The timetable could not be opened" text="It is one of the app's own files. If you are online, try again; if not, download the files once from Trip, Offline files." act="Try again" onTap={() => void loadRail().catch(() => {})} />;
  return <Wait text="Opening the timetable" />;
}

// ---------------------------------------------------------------- the line of stops
/** What a stop is good for. When the town is some way from the station, its name and how far come first; festivals are not on every day. */
export function goodFor(t: Town, st: Station) {
  const k = t.known_for.filter((x) => !/festival|pooram|chariot/i.test(x)).slice(0, 2).join(" · ") || t.tagline, far = t.arrive.find((a) => a.station === st.code)?.km ?? (st.lat === null || st.lon === null ? 0 : km(t, st as { lat: number; lon: number }));
  return far > 5 ? `${townShort(t)}, ${Math.round(far)} km away: ${k}` : k;
}
export interface Stop { j: number; st: Station; time: ComponentChildren; under?: ComponentChildren; /** on the part you ride */ on: boolean; /** already passed */ past?: boolean; open?: boolean; body?: ComponentChildren }
/** A train as a painted line with the stops you can get off at. A stop with a guide town carries its yellow board. */
export function Line({ stops, onTap, you, label }: { stops: Stop[]; onTap?: (j: number) => void; /** you are between this halt and the one before it (0..1 of the way) */ you?: { before: number; f: number } | null; label: string }) {
  return <ol class="rly-tl" aria-label={label}>{stops.map((s, i) => {
    const ts = townsAt(s.st.code), t = ts[0], more = ts.slice(1).map(townShort);
    const inner = <><span class="rly-tm num">{s.time}</span><span class="rly-mk" aria-hidden="true" /><span class="rly-nm">
      {t ? <Board small name={s.st.name} code={s.st.code} /> : <span class="rly-n">{s.st.name}</span>}{s.st.local && <span class="rly-lo">{s.st.local}</span>}
      {t && <span class="rly-kn">{goodFor(t, s.st)}{more.length > 0 && <>. Also for {more.join(", ")}</>}</span>}{s.under && <span class="rly-un">{s.under}</span>}</span></>;
    return <li key={s.j} class={`${s.on ? "on" : ""}${s.on && stops[i + 1]?.on ? " go" : ""}${s.past ? " past" : ""}${t ? " town" : ""}${i === 0 ? " first" : ""}${i === stops.length - 1 ? " last" : ""}`}>
      {you?.before === s.j && <span class="rly-you" style={{ top: `${-34 + you.f * 34}px` }} aria-hidden="true" />}
      {onTap ? <button type="button" class="rly-stop" aria-expanded={!!s.open} onClick={() => { tick("select"); onTap(s.j); }}>{inner}<Icon n={s.open ? "caret-up" : "caret-down"} size={16} /></button> : <div class="rly-stop">{inner}</div>}
      {s.open && <div class="rly-sb">{s.body}</div>}
    </li>;
  })}</ol>;
}

// ---------------------------------------------------------------- on the map
/** The drawn line of a train between two of its halts. */
export function path(net: Network, t: Train, from: number, to: number): LatLon[] {
  const out: LatLon[] = [], a = t.km[from], b = t.km[to], g = t.geom;
  for (let i = 0; i < g.st.length; i++) if (g.km[i] >= a - 0.01 && g.km[i] <= b + 0.01) { const s = net.stations[g.st[i]]; out.push([s.lat!, s.lon!]); }
  return out;
}
const MAXL = 6;
/** Draw lines and stops while a page is open, and take them away after. `key` says when to look at the whole of it again. */
export function useDrawn(lines: { pts: LatLon[]; faint?: boolean }[], dots: Dot[], key: string, onTap?: (key: string) => void) {
  const sig = `${key}|${lines.length}|${dots.map((d) => `${d.key}${d.label ?? ""}${d.kind}`).join()}|${rail.value?.detailed}`;
  useEffect(() => {
    for (let i = 0; i < MAXL; i++) { const l = lines[i]; if (l && l.pts.length > 1) map.line(`tr${i}`, l.pts, { color: "--ink", width: l.faint ? 3 : 5, opacity: l.faint ? 0.35 : 1 }); else map.line(`tr${i}`, null); }
    map.dots("trd", dots.length ? dots : null, onTap);
  }, [sig]);
  useEffect(() => {
    const pts: LatLon[] = lines.some((l) => l.pts.length > 1) ? lines.filter((l) => !l.faint).flatMap((l) => l.pts) : dots.map((d) => [d.lat, d.lon]);
    if (!pts.length) return;
    // wait for the panel to come to rest: the map is centred in what it leaves free
    const w = setTimeout(() => map.fit(pts, 12), 160);
    return () => clearTimeout(w);
  }, [key, rail.value?.ready]);
  useEffect(() => () => { for (let i = 0; i < MAXL; i++) map.line(`tr${i}`, null); map.dots("trd", null); }, []);
}
export const dotAt = (s: Station, kind: Dot["kind"], label?: string): Dot | null => (s.lat === null || s.lon === null ? null : { lat: s.lat, lon: s.lon, kind, label, color: "--ink", key: s.code });
