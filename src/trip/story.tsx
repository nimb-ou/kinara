// The story of the journey: what you did, on one picture you can keep and share, and in a few lines for each day.
// The picture is the side of the coach: the coast through its barred window with your own line on it, and the numbers painted below.
import narrowUrl from "@fontsource-variable/anek-latin/files/anek-latin-latin-standard-normal.woff2?url";
import { signal } from "@preact/signals";
import { Map as GL } from "maplibre-gl";
import { useEffect, useMemo, useState } from "preact/hooks";
import { failed, forget } from "../app/data";
import { shareImage, shareText, tick } from "../app/native";
import { loadRail, rail } from "../app/rail";
import { sheet } from "../app/sheet";
import { go, now, toast } from "../app/state";
import { kept } from "../app/store";
import { dayLabel } from "../core/days";
import { loadGuide } from "../guide/data";
import { style } from "../map/style";
import { loadShore } from "../places/along";
import { measure } from "../record/meter";
import { open, placeAt, tracks } from "../record/rec";
import type { Saved } from "../record/words";
import { Btn, Chips, Empty, endsTyping, Head, Icon, Sect, Wait } from "../ui/kit";
import { rupees } from "./money";
import { spent } from "./moneyview";
import { notes } from "./notes";
import { placed } from "./plan";
import { thePlan } from "./plans";
import { hm, isoOf } from "./ride";
import { full, heading, numbers, meets, post, settle, sunsetOn, tell, type Big, type Box, type End, type Told } from "./tale";
import "./story.css";

type Pt = { lat: number; lon: number }; type Shape = "tall" | "short";
/** A recorded way as it is drawn, and the sunset it proves. */
interface Drawn { id: string; iso: string; foot: boolean; pieces: [number, number][][]; sun: (Pt & { t: number }) | null }
const chosen = signal(""), shape = kept<Shape>("story.shape", "tall"), names = kept<Record<string, string>>("story.names", {}), withMoney = signal(false), withNotes = signal(false);

// ---- the picture
const W = 1080, INK = "#131c33", COACH = "#1d3f8f", BAND = "#a9cdf0", RAIL = "#ffc81f", SEA = "#6accc7", LAND = "#f2f2df", SAND = "#fbe9b0", SUN = "#e4572e";
// Safari does not take a width in a canvas font: the narrow letters are the same file under a name of their own, held at its narrow end
const face = (px: number, w = 800, narrow = true) => `${w} ${px}px ${narrow ? '"Anek Narrow", ' : ""}"Anek Latin Variable", "Anek Malayalam", system-ui, sans-serif`;
let letters: Promise<unknown> | null = null;
const loadLetters = (title: string) => Promise.all([(letters ??= new FontFace("Anek Narrow", `url(${narrowUrl})`, { weight: "100 800", stretch: "75%" }).load().then((f) => document.fonts.add(f)).catch(() => (letters = null))), document.fonts.load(face(24, 500, false), title), document.fonts.load('600 30px "Anek Malayalam"', "കൊല്ലം")]);
type Ctx = CanvasRenderingContext2D;
const wide = (c: Ctx, t: string, font: string) => { c.font = font; return c.measureText(t).width; };
/** The largest letters in which the words fit into so many lines. */
function fit(c: Ctx, text: string, w: number, tries: [lines: number, from: number, to: number][]) {
  const words = text.split(/\s+/).filter(Boolean); let last = { px: 40, lines: [text] };
  for (const [n, from, to] of tries) for (let px = from; px >= to; px -= 2) {
    const lines = [""]; for (const x of words) { const l = lines.at(-1)!, t = l ? `${l} ${x}` : x; if (!l || wide(c, t, face(px)) <= w) lines[lines.length - 1] = t; else lines.push(x); }
    last = { px, lines }; if (lines.length <= n && lines.every((l) => wide(c, l, face(px)) <= w)) { // the lines about as long as each other
      let room = w; for (let r = w; r > w / 2; r -= 12) { const at = [""]; for (const x of words) { const l = at.at(-1)!, t = l ? `${l} ${x}` : x; if (!l || wide(c, t, face(px)) <= r) at[at.length - 1] = t; else at.push(x); } if (at.length !== lines.length || at.some((l) => wide(c, l, face(px)) > r)) break; room = r; last = { px, lines: at }; } void room; return last; }
  }
  return last;
}
const mx = (lon: number) => lon / 360 + 0.5, my = (lat: number) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);
interface View { s: number; x: number; y: number }
/** The part of the world that holds all of it, with room for the boards around it. */
function look(pts: Pt[], w: number, h: number): View {
  const xs = pts.map((p) => mx(p.lon)), ys = pts.map((p) => my(p.lat)), [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], dx = x1 - x0, dy = y1 - y0;
  const s = Math.min((w - 340) / Math.max(dx, 1e-9), (h - 190) / Math.max(dy, 1e-9), 1024 * 2 ** 14.2);
  return { s, x: (x0 + x1) / 2 - w / 2 / s - 40 / s, y: (y0 + y1) / 2 - h / 2 / s };
}
/** The land and the water of the app's own map, or the plain shore where the map cannot be drawn. */
let had: { key: string; c: HTMLCanvasElement } | null = null;
async function ground(v: View, w: number, h: number): Promise<HTMLCanvasElement> {
  const key = [v.s, v.x, v.y, w, h].join(); if (had?.key === key) return had.c;
  const out = document.createElement("canvas"), c = out.getContext("2d")!; out.width = w; out.height = h;
  const box = document.createElement("div"); box.style.cssText = `position:fixed;left:-9999px;top:0;width:${w / 2}px;height:${h / 2}px`; document.body.append(box);
  let gl: GL | null = null; const st = style(false), near = v.s > 1024 * 2 ** 12; // close by the lanes belong to it
  try {
    gl = new GL({ container: box, style: { ...st, layers: st.layers.filter((l) => /^(i_)?(background|earth|water|water_river)$/.test(l.id) || (near && l.type === "line" && /^roads_(?!rail)/.test(l.id))) }, center: [(v.x + w / 2 / v.s - 0.5) * 360, (Math.atan(Math.sinh(Math.PI * (1 - 2 * (v.y + h / 2 / v.s)))) * 180) / Math.PI], zoom: Math.log2(v.s / 1024), interactive: false, attributionControl: false, fadeDuration: 0, pixelRatio: 2, canvasContextAttributes: { preserveDrawingBuffer: true } });
    await new Promise<void>((ok, no) => { let t = 0; const late = () => { if (document.hidden) t = window.setTimeout(late, 2000); else no(new Error("slow")); }; t = window.setTimeout(late, 9000); /* nothing is drawn while the app is out of sight */ gl!.once("idle", () => { clearTimeout(t); ok(); }); gl!.on("error", (e) => { clearTimeout(t); no(e.error); }); });
    c.drawImage(gl.getCanvas(), 0, 0, w, h); beach(c, w, h); had = { key, c: out };
  } catch (e) {
    console.warn("picture without the map", e); const shore = await loadShore().catch(() => [] as Pt[]);
    c.fillStyle = shore.length ? SEA : LAND; c.fillRect(0, 0, w, h); if (shore.length) { c.beginPath(); for (const p of shore) c.lineTo((mx(p.lon) - v.x) * v.s, (my(p.lat) - v.y) * v.s); for (const [a, o] of [[8.5, 78.13], [9.28, 79.2], [10.3, 79.86], [11.9, 79.83], [13.1, 80.3], [15.5, 80.2], [15.5, 74]]) c.lineTo((mx(o) - v.x) * v.s, (my(a) - v.y) * v.s); /* the other coast, roughly */ c.closePath(); c.fillStyle = LAND; c.fill(); c.strokeStyle = SAND; c.lineWidth = 8; c.stroke(); }
  } finally { gl?.remove(); box.remove(); }
  return out;
}
/** Sand where the land meets the open sea, on every side: water at least 130 points wide, so that lakes and rivers have none. */
function beach(c: Ctx, w: number, h: number) {
  const img = c.getImageData(0, 0, w, h), px = new Uint32Array(img.data.buffer), was = px.slice(), wet = (i: number) => (was[i] & 0xff) < 0xa8, sand = 0xffb0e9fb;
  const row = (from: number, step: number, n: number) => { let run = 0; for (let k = 0, i = from; k < n; k++, i += step) { if (wet(i)) { run++; continue; } if (run >= 130 && k + 9 < n) for (let q = 0; q < 9 && !wet(i + q * step); q++) px[i + q * step] = sand; run = 0; } };
  for (let y = 0; y < h; y++) { row(y * w, 1, w); row(y * w + w - 1, -1, w); } for (let x = 0; x < w; x++) { row(x, w, h); row((h - 1) * w + x, -w, h); }
  c.putImageData(img, 0, 0);
}
/** Numbers in painted letters, each with its two small lines beside it. */
function paint(c: Ctx, l: Big[], x: number, y: number, w: number, cap: number, spread: boolean) {
  const K = 0.66, gap = (n: number) => n * 0.5; let size = cap / K;
  const part = (b: Big, s: number) => { const a = wide(c, b.n, face(s)), u = Math.max(...b.u.map((t) => wide(c, t, face(s * 0.4, 650)))); return { a, all: a + s * 0.1 + u }; }, sum = (s: number) => l.reduce((k, b) => k + part(b, s).all, 0) + gap(s) * (l.length - 1);
  while (sum(size) > w) size *= 0.97; const h = size * K, free = l.length > 1 && spread ? Math.min(size * 0.6, (w - sum(size)) / (l.length - 1)) : 0;
  for (const b of l) {
    const p = part(b, size), drop = Math.max(3, Math.round(size * 0.035)); c.font = face(size); c.textAlign = "left"; c.textBaseline = "alphabetic";
    c.fillStyle = INK; for (let d = 1; d <= drop; d++) c.fillText(b.n, x + d, y + h + d); c.fillStyle = b.rail ? RAIL : "#ffffff"; c.fillText(b.n, x, y + h);
    c.font = face(size * 0.4, 650); c.fillStyle = BAND; c.fillText(b.u[0], x + p.a + size * 0.1, y + h * 0.42); c.fillText(b.u[1], x + p.a + size * 0.1, y + h); x += p.all + gap(size) + free;
  }
  return h;
}
const range = (a: string, b: string) => { const y = (i: string) => i.slice(0, 4), d = (i: string) => dayLabel(i).slice(4), [m, n] = [d(a), d(b)]; return a === b ? `${dayLabel(a)} ${y(a)}` : y(a) !== y(b) ? `${m} ${y(a)} to ${n} ${y(b)}` : a.slice(5, 7) === b.slice(5, 7) ? `${m.split(" ")[0]} to ${n} ${y(b)}` : `${m} to ${n} ${y(b)}`; };

async function draw(days: Told[], ways: Drawn[], title: string, form: Shape): Promise<Blob> {
  const H = form === "tall" ? 1920 : 1350, tall = form === "tall", el = document.createElement("canvas"), c = el.getContext("2d")!; el.width = W; el.height = H;
  const rides = days.flatMap((d) => d.rides), suns = ways.flatMap((x) => (x.sun ? [x.sun] : [])), nums = numbers(days, new Set(ways.filter((x) => x.sun).map((x) => x.iso)).size);
  const ends = new Map<string, End>(); for (const r of rides) for (const e of [r.from, r.to]) if (e) ends.set(e.code, e);
  await loadLetters(title);
  const M = 64; c.fillStyle = COACH; c.fillRect(0, 0, W, H);
  // the white stripes at the end of a coach say that nobody needs a reservation: only when one of the trains was like that
  const stripes = rides.some((r) => r.open); if (stripes) { c.fillStyle = "#ffffff"; const y = tall ? 56 : 48, h = tall ? 92 : 84; for (let i = 0; i < 3; i++) { const x = W - M - 44 - h * 0.62 - (2 - i) * 82; c.beginPath(); c.moveTo(x, y + h); c.lineTo(x + h * 0.62, y); c.lineTo(x + h * 0.62 + 44, y); c.lineTo(x + 44, y + h); c.closePath(); c.fill(); } }
  const t = fit(c, title, tall ? W - 2 * M : W - 2 * M - (stripes ? 270 : 0), tall ? [[1, 156, 112], [2, 118, 80], [3, 80, 48]] : [[1, 112, 78], [2, 78, 48]]); let y = tall ? (stripes ? 192 : 150) : 48;
  c.fillStyle = "#ffffff"; c.textBaseline = "alphabetic"; c.font = face(t.px); for (const l of t.lines) { y += t.px * 0.68; c.fillText(l, M, y); y += t.px * 0.24; }
  const dated = days.filter((d) => d.iso); if (dated.length) { c.font = face(tall ? 48 : 40, 600); c.fillStyle = BAND; y += tall ? 32 : 24; c.fillText(range(dated[0].iso, dated.at(-1)!.iso), M, y + 8); y += 8; }
  // from below: the credit, the smaller numbers, the large one
  const top = Math.round(y + (tall ? 44 : 34)), rest = nums.slice(1, tall ? 5 : 4), cap = tall ? 176 : 118, cap2 = tall ? 86 : 60; let foot = H - 40;
  c.font = face(24, 500, false); c.fillStyle = BAND; c.fillText("Map © OpenStreetMap, Overture", M, foot); c.textAlign = "right"; c.font = face(34, 750); c.fillText("Safar", W - M, foot); c.textAlign = "left"; foot -= tall ? 70 : 58;
  if (rest.length) { foot -= cap2; paint(c, rest, M, foot, W - 2 * M, cap2, rest.length > 2); foot -= tall ? 52 : 38; }
  if (nums.length) { foot -= cap; paint(c, nums.slice(0, 1), M, foot, W - 2 * M, cap, false); foot -= tall ? 54 : 40; } foot = Math.round(foot);
  // the pale band with the window in it, and the edges of the next ones
  const spots = days.flatMap((d) => d.places.filter(placed)), edge = 20, pad = tall ? 44 : 34, win = { x: 78, y: top + pad, w: W - 156, h: foot - top - 2 * pad }; c.fillStyle = BAND; c.fillRect(0, top, W, foot - top); c.fillStyle = INK; for (const x of [0, W - 26]) c.fillRect(x, win.y, 26, win.h); c.fillRect(win.x, win.y, win.w, win.h);
  const g = { x: win.x + edge, y: win.y + edge, w: win.w - 2 * edge, h: win.h - 2 * edge }, pts: Pt[] = [...rides.flatMap((r) => r.line), ...spots, ...ways.flatMap((x) => x.pieces.flat().map(([lat, lon]) => ({ lat, lon })))], v = pts.length ? look(pts, g.w, g.h) : null;
  c.save(); c.beginPath(); c.rect(g.x, g.y, g.w, g.h); c.clip(); c.fillStyle = SEA; c.fillRect(g.x, g.y, g.w, g.h);
  const px = (p: Pt): [number, number] => [g.x + (mx(p.lon) - v!.x) * v!.s, g.y + (my(p.lat) - v!.y) * v!.s], busy: [number, number][] = [], sky: Box[] = [];
  const line = (l: [number, number][], paints: [string, number, number[]?][]) => { for (const [color, w, dash] of paints) { c.beginPath(); for (const q of l) c.lineTo(...q); c.lineJoin = c.lineCap = "round"; c.setLineDash(dash ?? []); c.strokeStyle = color; c.lineWidth = w; c.stroke(); } c.setLineDash([]); for (let i = 1; i < l.length; i++) { const [a, b] = [l[i - 1], l[i]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 14); for (let k = 0; k < n; k++) busy.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); } };
  const bars = () => { c.fillStyle = INK; for (let i = 1, n = tall ? 4 : 3; i <= n; i++) c.fillRect(g.x, Math.round(g.y + (g.h * i) / (n + 1)) - 5, g.w, 10); }; // of an unreserved coach; what is written hangs in front of them
  if (!v) bars(); else {
    c.drawImage(await ground(v, g.w, g.h), g.x, g.y);
    for (const r of rides) line(r.line.map(px), [[INK, 22], [RAIL, 12]]);
    // a place, or a way too short to draw, is a ring; it stands beside the square of a station, not under it
    const rings: [number, number][] = [], ring = (q: [number, number], push: boolean) => { for (const e of ends.values()) { const [x, y] = px(e), n = Math.hypot(q[0] - x, q[1] - y); if (n < 30) { if (!push) return; const k = n > 1 ? 30 / n : 0; q = k ? [x + (q[0] - x) * k, y + (q[1] - y) * k] : [x - 30, y]; } } if (rings.some((o) => Math.hypot(o[0] - q[0], o[1] - q[1]) < 24)) return; rings.push(q); busy.push(q); c.beginPath(); c.arc(...q, 9, 0, 7); c.fillStyle = "#ffffff"; c.fill(); c.lineWidth = 6; c.strokeStyle = INK; c.stroke(); };
    for (const x of ways) for (const p of x.pieces) { const l = p.map(([lat, lon]) => px({ lat, lon })), far = Math.max(...l.map((q) => Math.hypot(q[0] - l[0][0], q[1] - l[0][1]))); if (far < 44) ring(l[0], true); else line(l, x.foot ? [["#ffffff", 13], [INK, 8, [0.1, 14]]] : [["#ffffff", 13], [INK, 7]]); }
    for (const p of spots) ring(px(p), false);
    for (const p of suns) { const [x, yy] = px(p); sky.push({ x: x - 118, y: yy - 40, w: 80, h: 84 }); }
    // where the way begins, where it ends and where you spent a night stand on large boards in both scripts, the others on small ones; without a train the places you ticked off have white boards
    const town = ends.size > 0, l: End[] = town ? [...ends.values()] : spots.slice(0, 8).map((p) => ({ code: p.id, name: p.name, local: "", lat: p.lat, lon: p.lon })), first = rides[0]?.from?.code, last = rides.at(-1)?.to?.code, at = l.map(px), slept = new Set(rides.flatMap((r, i) => (r.to && rides[i + 1] && isoOf(rides[i + 1].dep) > isoOf(r.arr) ? [r.to.code] : [])));
    const tops = l.map((e) => (e.code === first ? 90 : e.code === last ? 80 : slept.has(e.code) ? 40 : 10)); let best: { n: number; put: (Box | null)[]; s: number[]; two: boolean[] } | null = null;
    for (const [large, small, both] of [[l.length > 5 ? 40 : 46, l.length > 5 ? 32 : 46, true], [38, 30, false], [30, 30, false]] as const) {
      const s = tops.map((t) => (t > 10 ? large : small)), two = l.map((e, i) => both && !!e.local && s[i] === large), put = settle(l.map((e, i) => ({ x: at[i][0], y: at[i][1], w: Math.max(wide(c, e.name, face(s[i])), two[i] ? wide(c, e.local, face(s[i] * 0.68, 600)) : 0) + s[i] * 0.8, h: s[i] * (two[i] ? 2.05 : 1.32), top: tops[i] })), { x: g.x + 14, y: g.y + 14, w: g.w - 28, h: g.h - 28 }, busy, [...sky, ...rings.map(([x, y]) => ({ x: x - 13, y: y - 13, w: 26, h: 26 }))]), n = put.filter(Boolean).length;
      if (!best || n > best.n) best = { n, put, s, two }; if (n === l.length) break;
    }
    const { put, s, two } = best ?? { put: [], s: [], two: [] };
    // the sun stands in the sea where you saw it go down, further out when a board is in the way
    const up: Box[] = []; for (const q of sky) for (let k = 0; k < 84; k++) { const b = { ...q, x: q.x - (k % 12) * 20, y: q.y + [0, -34, 34, -68, 68, -100, 100][Math.floor(k / 12)] }; if (b.x < g.x + 8 || up.some((u) => meets({ x: u.x + 40, y: u.y + 40 }, u, b)) || rings.some(([x, y]) => x > b.x - 12 && x < b.x + 92 && y > b.y - 6 && y < b.y + 84) || put.some((o, i) => o && meets({ x: at[i][0], y: at[i][1] }, o, b))) continue; up.push(b); const a = b.x + 40, yy = b.y + 40; c.fillStyle = SUN; c.beginPath(); c.arc(a, yy, 34, Math.PI, 0); c.fill(); for (const [i, w] of [[0, 52], [1, 34], [2, 16]]) c.fillRect(a - w / 2, yy + 9 + i * 12, w, 5); break; }
    bars();
    put.forEach((b, i) => { if (!b) return; c.strokeStyle = INK; c.lineWidth = 6; c.lineCap = "butt"; c.beginPath(); c.moveTo(...at[i]); c.lineTo(...post({ x: at[i][0], y: at[i][1] }, b)); c.stroke(); });
    if (town) at.forEach(([x, yy]) => { c.fillStyle = INK; c.fillRect(x - 15, yy - 15, 30, 30); c.fillStyle = RAIL; c.fillRect(x - 9, yy - 9, 18, 18); });
    put.forEach((b, i) => { if (!b) return; const e = l[i], z = s[i]; c.fillStyle = INK; c.fillRect(b.x - 3, b.y - 3, b.w + 6, b.h + 6); c.fillStyle = town ? RAIL : "#ffffff"; c.fillRect(b.x, b.y, b.w, b.h); if (two[i]) { c.strokeStyle = "#191500"; c.lineWidth = 2.5; c.strokeRect(b.x + 6, b.y + 6, b.w - 12, b.h - 12); } c.fillStyle = "#191500"; c.textAlign = "center"; c.font = face(z); c.fillText(e.name, b.x + b.w / 2, b.y + z * (two[i] ? 0.98 : 0.95)); if (two[i]) { c.font = face(z * 0.68, 600); c.fillText(e.local, b.x + b.w / 2, b.y + z * 1.72); } }); c.textAlign = "left";
  }
  c.restore();
  return new Promise((ok, no) => el.toBlob((b) => (b ? ok(b) : no(new Error("no picture"))), "image/png"));
}

// ---- the page
const DID: Record<Saved["kind"], string> = { walk: "Walked", run: "Ran", ride: "Rode", paddle: "Paddled", travel: "Travelled" };
const kms = (k: number) => `${k < 10 ? (Math.round(k * 10) / 10).toFixed(1).replace(/\.0$/, "") : Math.round(k).toLocaleString("en-IN")} km`, mins = (ms: number) => { const m = Math.round(ms / 60_000), h = Math.floor(m / 60); return !h ? `${m} min` : `${h} h${m % 60 ? ` ${m % 60} min` : ""}`; };
type Mark = "train" | "way" | "ring" | "none";
/** A day in lines, from facts only. */
function lines(d: Told, sun: { t: number } | null): { m: Mark; t: string }[] {
  const at: [number, Mark, string][] = [], ways = new Map<Saved["kind"], { km: number; at: number }>(); for (const t of d.tracks) { const w = ways.get(t.kind); if (w) w.km += t.km; else ways.set(t.kind, { km: t.km, at: t.started }); }
  for (const r of d.rides) at.push([r.dep, "train", `${hm(r.dep)} train from ${r.fromName} to ${r.toName}, ${r.km ? `${kms(r.km)} in ` : ""}${mins(r.arr - r.dep)}`]);
  for (const [k, w] of ways) if (w.km >= 0.05) at.push([w.at, "way", `${DID[k]} ${kms(w.km)}`]);
  if (sun) at.push([sun.t, "ring", `At the sea when the sun went down, ${hm(sun.t)}`]);
  if (withNotes.value) for (const n of d.notes) at.push([n.at, "none", `${hm(n.at)}: ${n.text}`]);
  const out = at.sort((a, b) => a[0] - b[0]).map(([, m, t]) => ({ m, t })); for (const p of d.places) out.push({ m: "ring", t: p.name });
  if (d.slept) { const near = d.slept.still && d.slept.at ? placeAt(d.slept.at) : null; if (!d.slept.still) out.push({ m: "ring", t: `Slept at ${d.slept.name}` }); else if (near) out.push({ m: "ring", t: `Slept in ${near}` }); } else if (d.onTrain) out.push({ m: "train", t: "Slept on the train" });
  if (withMoney.value && d.rs) out.push({ m: "none", t: `Spent ${rupees(d.rs)}` });
  return out;
}
const nameOf = (d: Told) => (d.iso ? dayLabel(d.iso) : "Without a date");

export function StoryView() {
  const net = rail.value, ready = net?.ready ? net : null, plan = thePlan(), minute = Math.floor(now.value / 60_000), wrong = failed.value.trains;
  useEffect(() => { void loadRail().catch(() => {}); void loadGuide().catch(() => {}); }, []);
  const all = useMemo(() => (ready ? tell({ plan, tracks: tracks.value, spent: spent.value, notes: notes.value, net: ready, now: now.value }) : null), [ready, plan, tracks.value, spent.value, notes.value, minute]);
  const told = all?.filter(full) ?? [], one = told.find((d) => (d.iso || "-") === chosen.value), days = one ? [one] : told, ids = days.flatMap((d) => d.tracks.map((t) => t.id)).join();
  const [ways, setWays] = useState<{ ids: string; l: Drawn[] } | null>(null), [pic, setPic] = useState<{ url: string; blob: Blob; facts: string } | null>(null), [bad, setBad] = useState(false), [again, setAgain] = useState(0);
  useEffect(() => { let on = true; if (!all) return; void Promise.all([loadShore().catch(() => [] as Pt[]), Promise.all(days.flatMap((d) => d.tracks.map((t) => open(t.id).catch(() => null).then((f) => ({ d, t, f })))))]).then(([shore, l]) => { if (on) setWays({ ids, l: l.flatMap(({ d, t, f }) => (f ? [{ id: t.id, iso: d.iso, foot: t.kind === "walk" || t.kind === "run", pieces: measure(t.kind, f.points, f.pauses).pieces().filter((p) => p.length > 1).map((p) => { const n = Math.ceil(p.length / 1200); return p.filter((_, i) => i % n === 0 || i === p.length - 1); }), sun: t.kind === "travel" ? null : sunsetOn(f.points, shore) }] : [])) }); }); return () => { on = false; }; }, [ids, !all]);
  const many = told.flatMap((d) => d.tracks).length > 1, own = heading(days, (t) => { const at = ways?.l.find((x) => x.id === t.id)?.pieces[0]?.[0], near = many && at ? placeAt({ lat: at[0], lon: at[1] }) : null; return near ? `Around ${near}` : t.name; });
  const key = `${plan?.id ?? ""}/${one?.iso ?? told[0]?.iso ?? ""}`, title = names.value[key]?.trim() || (!one && plan && !/^(my (plan|trip)|plan \d+)$/i.test(plan.name.trim()) && told.some((d) => d.rides.length || d.places.length) ? plan.name : own), facts = JSON.stringify([title, shape.value, days.map((d) => [d.iso, d.rides.map((r) => r.id + r.km), d.places.map((p) => p.id), d.tracks.map((t) => t.km), d.slept?.name, d.onTrain])]);
  useEffect(() => {
    if (!days.length || ways?.ids !== ids) return; let on = true; const form = shape.value;
    const t = setTimeout(() => { setBad(false); draw(days, ways.l, title, form).then((blob) => { if (on) setPic((p) => { if (p) URL.revokeObjectURL(p.url); return { url: URL.createObjectURL(blob), blob, facts }; }); }, (e) => { console.warn("picture", e); if (on) setBad(true); }); }, pic ? 300 : 0); return () => { on = false; clearTimeout(t); };
  }, [facts, ways, again]);
  const head = <Head title="My journey" home="trip" />;
  if (wrong) return <>{head}<Empty icon="warning" title="The timetable did not load" text="Your trip and your tracks are safe." act="Try again" onTap={() => { forget("trains"); void loadRail().catch(() => {}); }} /></>;
  if (!all) return <>{head}<Wait text="Looking up what you did" /></>;
  if (!told.length) { const next = plan?.days.flatMap((d) => d.stops).flatMap((s) => (s.ride && s.ride.arr > now.value ? [s.ride] : [])).sort((a, b) => a.arr - b.arr)[0]; return <>{head}<Empty title="Nothing to tell yet" text={<>{next ? `Your first train arrives on ${dayLabel(isoOf(next.arr))} at ${hm(next.arr)}. After that` : "After your first train, a recorded walk or a place you ticked off,"} there will be a picture here to send to a friend: the coast through the window of the coach, your own way on it, and what you did each day.</>} act={next ? "See your trip" : "Add a train"} onTap={() => go(next ? "trip" : "trains")} /></>; }
  const suns = new Map(ways?.l.flatMap((x) => (x.sun ? [[x.iso, x.sun] as const] : []))), money = days.some((d) => d.rs), wrote = days.some((d) => d.notes.length), said = days.map((d) => ({ d, l: lines(d, suns.get(d.iso) ?? null) })), numb = numbers(days, new Set(suns.keys()).size);
  const share = async () => { if (!pic) return; const r = await shareImage("my-journey.png", pic.blob); if (r === "saved") toast("Saved to your downloads"); else if (r === "failed") toast("The picture could not be shared. Hold your finger on it to save it."); };
  const text = () => { const sum = numb.map((b) => `${b.n} ${b.u.join(" ")}`).join(", "); void shareText([title, sum, ...said.map(({ d, l }) => `${nameOf(d)}\n${l.map((x) => x.t).join("\n")}`)].join("\n\n")); };
  return <>
    {head}
    {told.length > 1 && <Chips label="Which days" value={one ? one.iso || "-" : ""} options={[{ v: "", t: "Whole trip" }, ...told.map((d) => ({ v: d.iso || "-", t: nameOf(d) }))]} onChange={(v) => (chosen.value = v)} />}
    <div class={`st-pic ${shape.value}`}>{pic ? <img src={pic.url} class={pic.facts === facts ? "" : "old"} alt={`${title}. ${numb.map((b) => `${b.n} ${b.u.join(" ")}`).join(", ")}.`} /> : bad ? <Empty title="The picture could not be drawn" act="Try again" onTap={() => setAgain(again + 1)} /> : <Wait text="Drawing the picture" />}</div>
    <Btn kind="main" wide icon="share-network" disabled={pic?.facts !== facts} onTap={() => void share()}>Share the picture</Btn>
    <div class="st-set"><div class="st-shape" role="group" aria-label="Shape of the picture">{([["tall", "Upright"], ["short", "Shorter"]] as const).map(([k, t]) => <button type="button" key={k} class="chip" aria-pressed={shape.value === k} onClick={() => { tick("select"); shape.value = k; }}><i class={k} />{t}</button>)}</div>
      <label class="field"><Icon n="pencil-simple" size={18} /><input type="text" aria-label="Name on the picture" placeholder={own} maxLength={60} autocomplete="off" enterkeyhint="done" value={names.value[key] ?? ""} onFocus={() => sheet.open("full", true)} onKeyDown={endsTyping} onInput={(e) => { const { [key]: _, ...rest } = names.value, v = e.currentTarget.value; names.value = v ? { ...rest, [key]: v } : rest; }} /></label></div>
    {said.map(({ d, l }) => <Sect key={d.iso} title={nameOf(d)}><ol class="st-day">{l.map((x, i) => <li key={i} class={x.m}><span>{x.t}</span></li>)}</ol></Sect>)}
    {(money || wrote) && <div class="chips st-end" role="group" aria-label="What else to tell">{money && <button type="button" class="chip" aria-pressed={withMoney.value} onClick={() => { tick("select"); withMoney.value = !withMoney.value; }}>With money</button>}{wrote && <button type="button" class="chip" aria-pressed={withNotes.value} onClick={() => { tick("select"); withNotes.value = !withNotes.value; }}>With notes</button>}</div>}
    <Btn wide icon="chat-circle-text" onTap={text}>Share as text</Btn>
    <p class="note st-note">Trains with the times of the timetable, ways as you recorded them.{money || wrote ? " Money and notes are never on the picture." : ""}</p>
  </>;
}
