// GPS and compass, from the iPhone app when it is there, else from the browser. Works without a network.
import { ask, hear, native } from "./native";
import { heading, here, locState, type Fix } from "./state";

let watch = 0;
function got(f: Fix) { here.value = f; locState.value = "on"; try { localStorage.setItem("k.lastfix", JSON.stringify(f)); } catch { /* full */ } }
/** Turn GPS on. Safe to call again. `precise` for recording and directions. */
export async function locate(precise = false) {
  if (native) {
    if (locState.value !== "on") locState.value = "asking";
    const r = await ask("loc", { on: true, precise });
    if (r?.state === "denied") locState.value = "denied";
    return;
  }
  if (watch) return;
  if (!navigator.geolocation) { locState.value = "error"; return; }
  locState.value = "asking";
  watch = navigator.geolocation.watchPosition(
    ({ coords: c, timestamp }) => got({ t: timestamp, lat: c.latitude, lon: c.longitude, acc: c.accuracy, alt: c.altitude, speed: c.speed, course: c.heading }),
    (e) => { if (e.code === 1) { locState.value = "denied"; navigator.geolocation.clearWatch(watch); watch = 0; } else if (!here.value) locState.value = "error"; },
    { enableHighAccuracy: true, maximumAge: 4000, timeout: 30_000 },
  );
}
/** The compass. On iPhone browsers this must be called from a tap. */
export async function compass() {
  if (native) return void ask("heading", { on: true });
  const D = DeviceOrientationEvent as any;
  try { if (D.requestPermission && (await D.requestPermission()) !== "granted") return; } catch { return; }
  addEventListener("deviceorientation", (e: any) => { if (typeof e.webkitCompassHeading === "number") heading.value = e.webkitCompassHeading; });
}
hear("loc", got);
hear("locstate", (p) => { if (p.state === "denied") locState.value = "denied"; });
hear("heading", (p) => (heading.value = p.deg));
/** Where you last were, for a sensible first screen before GPS answers. */
export function lastFix(): Fix | null { try { return JSON.parse(localStorage.getItem("k.lastfix") ?? "null"); } catch { return null; } }
/** Start without asking when permission was given before. */
export async function resumeLocation() {
  if (native) return locate();
  try { const p = await navigator.permissions.query({ name: "geolocation" }); if (p.state === "granted") void locate(); } catch { /* wait for a tap */ }
}
const R = 6371.0088, rad = Math.PI / 180;
/** Straight-line kilometres. */
export function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const x = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
export function bearing(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const y = Math.sin((b.lon - a.lon) * rad) * Math.cos(b.lat * rad);
  const x = Math.cos(a.lat * rad) * Math.sin(b.lat * rad) - Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lon - a.lon) * rad);
  return ((Math.atan2(y, x) / rad) + 360) % 360;
}
export const sayKm = (k: number) => (k < 0.095 ? `${Math.max(5, Math.round(k * 200) * 5)} m` : k < 0.975 ? `${Math.round(k * 20) * 50} m` : k < 10 ? `${k.toFixed(1)} km` : `${Math.round(k)} km`);
export const sayMins = (mins: number) => { const m = Math.max(1, Math.round(mins)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`; };
/** Walking time for lists, before real directions are worked out: streets are about 1.3 times the straight line. */
export const walkMins = (straightKm: number) => (straightKm * 1.3 * 60) / 4.7;
