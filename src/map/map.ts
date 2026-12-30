// The one map under every page. Pages ask for lines, dots and pins by name and remove them when they leave.
import { effect, signal, untracked } from "@preact/signals";
import { addProtocol, AttributionControl, LngLatBounds, Map as GL, setWorkerUrl, type GeoJSONSource, type MapMouseEvent } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { json, lazy } from "../app/data";
import { lastFix } from "../app/location";
import { rail } from "../app/rail";
import { sheetTop, wide } from "../app/sheet";
import { dark, go, heading, here, route } from "../app/state";
import { SOLID } from "../ui/icons";
import { style } from "./style";
import { outline, tile } from "./tiles";
setWorkerUrl(workerUrl);
for (const [name, get] of [["k", tile], ["i", outline]] as const) addProtocol(name, async ({ url }, abort) => { const [z, x, y] = url.slice(4).split("/").map(Number); return { data: await get(z, x, y, abort.signal) }; });

export type LatLon = [lat: number, lon: number];
export interface Dot { lat: number; lon: number; label?: string; /** stop: on a line · town: larger, always named · end: start or finish · small */ kind?: "stop" | "town" | "end" | "small"; color?: string; key?: string }
export interface Pin { lat: number; lon: number; icon: string; color: string; key: string; label?: string; /** higher is drawn first when crowded */ rank?: number }
let gl: GL | null = null, styled = false, touched = false, wanted: (() => void) | null = null; // wanted: a move asked for before the map existed
export const mapReady = signal(false);
/** Counts up after every move of the map; read it to react to panning. */
export const moved = signal(0);
/** follow: the map stays on you · turn: and turns with you */
export const follow = signal<"off" | "follow" | "turn">("off");
type Draw = () => void;
const keepers = new Map<string, Draw>(); // redrawn after a day/night change
const taps = new Map<string, (key: string) => void>([["stations", (code) => go(`trains/from/${code}`)]]);
let holdFn: ((p: { lat: number; lon: number }) => void) | null = null, tapFn: ((p: { lat: number; lon: number }) => void) | null = null;
const css = (v: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || "#0a6a75";
const color = (c?: string) => (!c ? css("--sea") : c.startsWith("--") ? css(c) : c);
const pad = () => ({ top: 70, bottom: wide.value ? 40 : Math.max(40, sheetTop.value + 24), left: 34, right: 64 });

export function startMap(node: HTMLElement) {
  const at = here.value ?? lastFix();
  const view = JSON.parse(localStorage.getItem("k.view") ?? "null") ?? (at ? [at.lon, at.lat, 13] : [76.2, 10.2, 6.4]);
  gl = new GL({ container: node, style: style(dark.value), center: [view[0], view[1]], zoom: view[2], minZoom: 4, maxZoom: 19, attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false, fadeDuration: 120, maxTileCacheSize: 120, renderWorldCopies: false });
  gl.addControl(new AttributionControl({ compact: true }), "top-left");
  gl.on("style.load", () => { styled = true; rails(); for (const d of keepers.values()) d(); me(); });
  gl.on("load", () => { mapReady.value = true; });
  gl.on("moveend", () => { const c = gl!.getCenter(); localStorage.setItem("k.view", JSON.stringify([+c.lng.toFixed(5), +c.lat.toFixed(5), +gl!.getZoom().toFixed(2)])); moved.value = moved.peek() + 1; });
  gl.on("dragstart", () => { follow.value = "off"; touched = true; });
  if (wanted) { const w = wanted; wanted = null; w(); }
  gl.on("click", (e: MapMouseEvent) => {
    const ids = [...taps.keys()].flatMap((k) => [`${k}-pin`, `${k}-dot`]).filter((l) => gl!.getLayer(l));
    const b = 14, hit = ids.length ? gl!.queryRenderedFeatures([[e.point.x - b, e.point.y - b], [e.point.x + b, e.point.y + b]], { layers: ids }) : [];
    hit.sort((p, q) => dist(p, e) - dist(q, e));
    const f = hit.find((h) => h.properties.key);
    if (f) taps.get(f.layer.id.replace(/-(pin|dot)$/, ""))?.(f.properties.key); else tapFn?.({ lat: e.lngLat.lat, lon: e.lngLat.lng });
  });
  gl.on("contextmenu", (e) => holdFn?.({ lat: e.lngLat.lat, lon: e.lngLat.lng }));
  let press = 0; const c = gl.getCanvasContainer();
  c.addEventListener("touchstart", (e) => { clearTimeout(press); if (e.touches.length !== 1) return; const r = c.getBoundingClientRect(), t = e.touches[0], p = gl!.unproject([t.clientX - r.left, t.clientY - r.top]); press = window.setTimeout(() => holdFn?.({ lat: p.lat, lon: p.lng }), 550); }, { passive: true });
  for (const ev of ["touchmove", "touchend", "touchcancel"]) c.addEventListener(ev, () => clearTimeout(press), { passive: true });
  let was = dark.peek(); effect(() => { const d = dark.value; if (d === was) return; was = d; styled = false; gl!.setStyle(style(d), { diff: false }); });
  effect(() => { if (rail.value) rails(); });
  let first = true; effect(() => { const f = here.value; if (!f || !first) return; first = false; untracked(() => { if (!touched && !route.value.parts.length) { gl!.jumpTo({ center: [f.lon, f.lat], zoom: Math.max(13.5, Math.min(16, gl!.getZoom())), padding: pad() }); follow.value = "follow"; } }); });
  effect(() => { const f = here.value, m = follow.value; void heading.value; if (!f) return; untracked(() => { me(); if (m !== "off") gl!.easeTo({ center: [f.lon, f.lat], bearing: m === "turn" ? (heading.peek() ?? f.course ?? 0) : gl!.getBearing(), padding: pad(), duration: 700, easing: (t) => t }); }); });
}
const dist = (f: any, e: MapMouseEvent) => { const p = gl!.project(f.geometry.coordinates); return (p.x - e.point.x) ** 2 + (p.y - e.point.y) ** 2; };
const whenStyled = (id: string, d: Draw | null) => { if (d) { keepers.set(id, d); if (styled) d(); } else keepers.delete(id); };
const geo = (id: string, data: any) => { const s = gl!.getSource(id) as GeoJSONSource | undefined; if (s) s.setData(data); else gl!.addSource(id, { type: "geojson", data }); };
const fc = (features: any[]) => ({ type: "FeatureCollection", features });
const pt = (o: { lat: number; lon: number }, properties: any) => ({ type: "Feature", properties, geometry: { type: "Point", coordinates: [o.lon, o.lat] } });
const drop = (ids: string[], src: string) => { if (!gl || !styled) return; for (const l of ids) if (gl.getLayer(l)) gl.removeLayer(l); if (gl.getSource(src)) gl.removeSource(src); };

function badge(icon: string, col: string, big: boolean) {
  const id = `p:${icon}:${col}:${big ? 1 : 0}`;
  if (gl!.hasImage(id)) return id;
  const s = big ? 40 : 28, r = 3, c = document.createElement("canvas"); c.width = c.height = s * r;
  const x = c.getContext("2d")!; x.scale(r, r);
  const isDark = dark.peek();
  x.beginPath(); x.arc(s / 2, s / 2, s / 2 - 1.5, 0, 7); x.fillStyle = col; x.fill(); x.lineWidth = 2; x.strokeStyle = isDark ? "#0c1b1e" : "#ffffff"; x.stroke();
  const d = SOLID[icon]?.match(/ d="([^"]+)"/)?.[1];
  if (d) { const k = (s * 0.56) / 256; x.translate(s / 2 - 128 * k, s / 2 - 128 * k); x.scale(k, k); x.fillStyle = isDark ? "#0c1b1e" : "#ffffff"; x.fill(new Path2D(d)); }
  gl!.addImage(id, x.getImageData(0, 0, c.width, c.height), { pixelRatio: r });
  return id;
}
function me() {
  const f = here.peek(); if (!gl || !f || !styled) return;
  const h = heading.peek() ?? (f.speed && f.speed > 1.2 ? f.course : null), you = css("--you");
  geo("me", fc([pt(f, { acc: Math.min(f.acc, 900), h: h ?? 0, has: h !== null })]));
  if (gl.getLayer("me-dot")) return;
  if (!gl.hasImage("beam")) { const c = document.createElement("canvas"); c.width = c.height = 192; const x = c.getContext("2d")!; const g = x.createRadialGradient(96, 96, 10, 96, 96, 92); g.addColorStop(0, `${you}cc`); g.addColorStop(1, `${you}00`); x.fillStyle = g; x.beginPath(); x.moveTo(96, 96); x.arc(96, 96, 92, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5); x.fill(); gl.addImage("beam", x.getImageData(0, 0, 192, 192), { pixelRatio: 2 }); }
  gl.addLayer({ id: "me-acc", type: "circle", source: "me", paint: { "circle-color": you, "circle-opacity": 0.12, "circle-pitch-alignment": "map", "circle-radius": ["interpolate", ["exponential", 2], ["zoom"], 8, 0, 20, ["*", ["get", "acc"], 6.8]] } });
  gl.addLayer({ id: "me-beam", type: "symbol", source: "me", filter: ["get", "has"], layout: { "icon-image": "beam", "icon-rotate": ["get", "h"], "icon-rotation-alignment": "map", "icon-allow-overlap": true, "icon-ignore-placement": true } });
  gl.addLayer({ id: "me-dot", type: "circle", source: "me", paint: { "circle-radius": 8, "circle-color": you, "circle-stroke-width": 3, "circle-stroke-color": "#ffffff" } });
}
/** Every railway line and station, always on the map. The lines are for zoom under 11.5; closer in the basemap has each track. */
let railFor: unknown = null, stationData: any = null, lineData: any = null;
const railLines = () => lazy("lines", async () => { const rows = await json<number[][]>("rail/lines.json.gz"); lineData = { type: "Feature", properties: {}, geometry: { type: "MultiLineString", coordinates: rows.map((r) => { const out: number[][] = []; let x = 0, y = 0; for (let i = 0; i < r.length; i += 2) out.push([(x += r[i]) / 1e4, (y += r[i + 1]) / 1e4]); return out; }) } }; rails(); });
function rails() {
  const net = rail.peek(); if (!gl || !styled || !net) return;
  if (railFor !== net.stations) { railFor = net.stations; stationData = fc(net.stations.filter((s) => s.lat !== null && s.halts > 0).map((s) => pt(s as { lat: number; lon: number }, { key: s.code, name: s.name, halts: s.halts }))); }
  if (!lineData) { void railLines().catch(() => {}); lineData = fc([]); }
  geo("rails", lineData); if (!gl.getSource("stations")) geo("stations", stationData);
  if (gl.getLayer("rails-line")) return;
  const isDark = dark.peek(), over = gl.getStyle().layers.find((l) => l.type === "symbol")?.id;
  gl.addLayer({ id: "rails-line", type: "line", source: "rails", maxzoom: 11.5, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": isDark ? "#a9bdbd" : "#2c3f42", "line-width": ["interpolate", ["linear"], ["zoom"], 4, 0.4, 7, 1.1, 11, 2.2], "line-opacity": ["interpolate", ["linear"], ["zoom"], 4, 0.4, 7, 0.75, 10.8, 0.75, 11.4, 0] } }, over);
  gl.addLayer({ id: "stations-dot", type: "circle", source: "stations", minzoom: 7.5, filter: ["step", ["zoom"], [">=", ["get", "halts"], 60], 9, [">=", ["get", "halts"], 14], 10.5, true] as any, paint: { "circle-color": "#ffc81f", "circle-stroke-color": "#191500", "circle-stroke-width": 1.4, "circle-radius": ["interpolate", ["linear"], ["zoom"], 7.5, 2.4, 11, 4, 15, 6] } }, under());
  if (!gl.hasImage("board")) { const c = document.createElement("canvas"); c.width = 60; c.height = 48; const x = c.getContext("2d")!; x.fillStyle = "#ffc81f"; x.beginPath(); x.roundRect(0, 0, 60, 48, 9); x.fill(); x.strokeStyle = "#191500"; x.lineWidth = 3; x.beginPath(); x.roundRect(4.5, 4.5, 51, 39, 5); x.stroke(); gl.addImage("board", x.getImageData(0, 0, 60, 48), { pixelRatio: 3, stretchX: [[14, 46]], stretchY: [[14, 34]], content: [10, 7, 50, 41] }); }
  gl.addLayer({ id: "stations-pin", type: "symbol", source: "stations", minzoom: 10.8, layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Medium"], "text-size": ["interpolate", ["linear"], ["zoom"], 11, 11, 15, 13.5], "text-max-width": 12, "icon-image": "board", "icon-text-fit": "both", "icon-text-fit-padding": [1, 3, 0, 3], "text-anchor": "bottom", "text-offset": [0, -0.95], "symbol-sort-key": ["-", 0, ["get", "halts"]] }, paint: { "text-color": "#191500" } }, under());
}
const under = () => (gl!.getLayer("me-acc") ? "me-acc" : undefined);

export const map = {
  get center() { const c = gl?.getCenter(); return c ? { lat: c.lat, lon: c.lng, zoom: gl!.getZoom() } : null; },
  /** What the map shows above the panel: [south, west, north, east] */
  get box(): [number, number, number, number] | null { if (!gl) return null; const h = gl.getContainer().clientHeight, w = gl.getContainer().clientWidth, a = gl.unproject([0, h - (wide.value ? 0 : sheetTop.value)]), b = gl.unproject([w, 0]); return [a.lat, a.lng, b.lat, b.lng]; },
  fly(lat: number, lon: number, zoom?: number) { follow.value = "off"; if (!gl) { wanted = () => map.fly(lat, lon, zoom); return; } touched = true; gl.easeTo({ center: [lon, lat], zoom: zoom ?? Math.max(gl.getZoom(), 14), padding: pad(), duration: 600 }); },
  fit(points: LatLon[], max = 15) { if (!points.length) return; if (!gl) { wanted = () => map.fit(points, max); return; } follow.value = "off"; touched = true; const b = new LngLatBounds(); for (const [a, o] of points) b.extend([o, a]); gl.fitBounds(b, { padding: pad(), absolutePadding: true, maxZoom: max, duration: 600 }); },
  /** A line on the map, or null to remove it. */
  line(id: string, points: LatLon[] | null, o: { color?: string; width?: number; dash?: boolean; opacity?: number } = {}) {
    if (!points) { whenStyled(`l:${id}`, null); drop([`${id}-line`, `${id}-case`], `l:${id}`); return; }
    whenStyled(`l:${id}`, () => {
      geo(`l:${id}`, { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: points.map(([a, b]) => [b, a]) } });
      const w = o.width ?? 5, layout = { "line-cap": "round" as const, "line-join": "round" as const };
      if (!gl!.getLayer(`${id}-line`)) { gl!.addLayer({ id: `${id}-case`, type: "line", source: `l:${id}`, layout, paint: {} }, under()); gl!.addLayer({ id: `${id}-line`, type: "line", source: `l:${id}`, layout, paint: {} }, under()); }
      gl!.setPaintProperty(`${id}-case`, "line-color", dark.peek() ? "#0c1b1e" : "#ffffff"); gl!.setPaintProperty(`${id}-case`, "line-width", w + 4); gl!.setPaintProperty(`${id}-case`, "line-opacity", (o.opacity ?? 1) * 0.9);
      gl!.setPaintProperty(`${id}-line`, "line-color", color(o.color)); gl!.setPaintProperty(`${id}-line`, "line-width", w); gl!.setPaintProperty(`${id}-line`, "line-opacity", o.opacity ?? 1); gl!.setPaintProperty(`${id}-line`, "line-dasharray", o.dash ? [0.2, 1.8] : undefined);
    });
  },
  /** Round marks with names: stops, towns, start and finish. Null removes them. */
  dots(id: string, dots: Dot[] | null, onTap?: (key: string) => void) {
    if (!dots) { taps.delete(id); whenStyled(`d:${id}`, null); drop([`${id}-name`, `${id}-dot`], `d:${id}`); return; }
    if (onTap) taps.set(id, onTap); else taps.delete(id);
    whenStyled(`d:${id}`, () => {
      const R = { stop: 5, town: 7, end: 8, small: 3.5 };
      geo(`d:${id}`, fc(dots.map((d) => pt(d, { key: d.key ?? "", label: d.label ?? "", r: R[d.kind ?? "stop"], c: color(d.color), big: d.kind === "town" || d.kind === "end" ? 1 : 0 }))));
      if (gl!.getLayer(`${id}-dot`)) return;
      const isDark = dark.peek();
      gl!.addLayer({ id: `${id}-dot`, type: "circle", source: `d:${id}`, paint: { "circle-radius": ["get", "r"], "circle-color": isDark ? "#0c1b1e" : "#ffffff", "circle-stroke-width": 3, "circle-stroke-color": ["get", "c"] } }, under());
      gl!.addLayer({ id: `${id}-name`, type: "symbol", source: `d:${id}`, filter: ["!=", ["get", "label"], ""], layout: { "text-field": ["get", "label"], "text-font": ["Noto Sans Medium"], "text-size": ["case", ["==", ["get", "big"], 1], 14.5, 12.5], "text-variable-anchor": ["left", "right", "top", "bottom"], "text-radial-offset": 0.8, "text-justify": "auto", "text-max-width": 9, "symbol-sort-key": ["-", 1, ["get", "big"]] }, paint: { "text-color": isDark ? "#e9f2f1" : "#0f2629", "text-halo-color": isDark ? "#0c1b1e" : "#ffffff", "text-halo-width": 1.8 } }, under());
    });
  },
  /** Places with a picture in a round badge. `on` is the chosen one, drawn larger. Null removes them. */
  pins(id: string, pins: Pin[] | null, onTap?: (key: string) => void, on?: string) {
    if (!pins) { taps.delete(id); whenStyled(`p:${id}`, null); drop([`${id}-pin`], `p:${id}`); return; }
    if (onTap) taps.set(id, onTap);
    whenStyled(`p:${id}`, () => {
      geo(`p:${id}`, fc(pins.map((p) => pt(p, { key: p.key, label: p.label ?? "", img: badge(p.icon, color(p.color), p.key === on), sort: p.key === on ? -1e6 : -(p.rank ?? 0) }))));
      if (gl!.getLayer(`${id}-pin`)) return;
      const isDark = dark.peek();
      gl!.addLayer({ id: `${id}-pin`, type: "symbol", source: `p:${id}`, layout: { "icon-image": ["get", "img"], "icon-padding": 0, "icon-allow-overlap": ["step", ["zoom"], false, 16.8, true] as any, "symbol-sort-key": ["get", "sort"], "text-field": ["step", ["zoom"], "", 13.5, ["get", "label"]], "text-font": ["Noto Sans Medium"], "text-size": 12.5, "text-variable-anchor": ["left", "right", "bottom"], "text-radial-offset": 1.35, "text-justify": "auto", "text-optional": true, "text-max-width": 8 }, paint: { "text-color": isDark ? "#e9f2f1" : "#0f2629", "text-halo-color": isDark ? "#0c1b1e" : "#ffffff", "text-halo-width": 1.8 } }, under());
    });
  },
  /** A finger held on the map, and a plain tap that hit nothing. */
  onHold(fn: typeof holdFn) { holdFn = fn; }, onTap(fn: typeof tapFn) { tapFn = fn; },
  resize() { gl?.resize(); },
};
