// Photographs of places, and the painted boards that stand where there is none.
import { useEffect, useState } from "preact/hooks";
import { sayKm } from "../app/location";
import { tick } from "../app/native";
import { go, online } from "../app/state";
import { spotPath, type Spot } from "../app/types";
import { towns } from "../guide/data";
import { Sect } from "../ui/kit";
import { Sign } from "../ui/sign";
import { WORTH } from "./cats";
import { near, type Found } from "./data";
import { web } from "./parts";
import { loadPhotos, photoOf } from "./photos";
import { sights } from "./sights";
/** The photograph of a place, or its board where there is none or no network. */
export function Pic({ s, small }: { s: Spot; small?: string }) {
  useEffect(() => { void loadPhotos().catch(() => {}); }, []);
  const p = photoOf(s.id), [seen, set] = useState("");
  return <span class="pic"><Sign s={s} small={small} />{p && <img key={p.list} src={p.list} alt="" loading="lazy" decoding="async" crossorigin="anonymous" referrerpolicy="no-referrer" class={seen === p.list ? "on" : ""} onLoad={() => set(p.list)} />}</span>;
}
/** The large photograph on a place's own page, with who took it. A toddy shop shows its board instead: that is what to look for. */
export function Hero({ s }: { s: Spot }) {
  useEffect(() => { void loadPhotos().catch(() => {}); }, []);
  const p = photoOf(s.id), [state, set] = useState<{ of: string; ok: boolean } | null>(null), st = state?.of === p?.large ? state : null;
  const [whole, setWhole] = useState(false);
  if (p && st?.ok !== false && (online.value || st)) return <figure class={`hero${whole ? " whole" : ""}`} style={{ "--r": String(p.shape) }}><button type="button" aria-label={whole ? "Show less of the photo" : "Show the whole photo"} onClick={() => { tick("select"); setWhole(!whole); }}><img src={p.large} alt={s.name} crossorigin="anonymous" referrerpolicy="no-referrer" class={st ? "on" : ""} onLoad={() => set({ of: p.large, ok: true })} onError={() => set({ of: p.large, ok: false })} /></button><figcaption><button type="button" onClick={() => web(p.page)}>Photo: {p.by || "unknown"}, {p.lic}</button></figcaption></figure>;
  return s.cat === "toddy" ? <div class="lookfor"><span class="pic"><Sign s={s} /></span><p>Look for this word on its board. It says toddy.</p></div> : null;
}
/** The best near a point in pictures, in a row that scrolls sideways. */
export function Strip({ at, km: r = 9, title, say, end, map }: { at: { lat: number; lon: number }; km?: number; title: string; /** how far it is, in words; else the distance from `at` */ say?: (f: Found) => string; end?: preact.ComponentChildren; /** tells the page what is shown */ map?: (l: Found[]) => void }) {
  const [l, set] = useState<Found[] | null>(null), cell = `${at.lat.toFixed(2)},${at.lon.toFixed(2)}`;
  useEffect(() => { let on = true; const t = setTimeout(() => void Promise.all([near(at, { cats: WORTH, km: r, limit: 24, by: "best" }), loadPhotos().catch(() => {})]).then(([all]) => { if (!on) return; const x = [...all.filter((f) => photoOf(f.spot.id)), ...all.filter((f) => !photoOf(f.spot.id))].slice(0, 12); set(x); map?.(x); }).catch(() => {}), 300); return () => { on = false; clearTimeout(t); }; }, [cell, towns.value.length, sights.value.length]);
  if (!l?.length) return null;
  return <Sect title={title} end={end}><div class="strip-p">{l.map((f) => <button type="button" key={spotPath(f.spot)} onClick={() => go(spotPath(f.spot))}><Pic s={f.spot} /><b>{f.spot.name}</b><small>{f.spot.rough ? "exact spot not known" : say ? say(f) : sayKm(f.km)}</small></button>)}</div></Sect>;
}
