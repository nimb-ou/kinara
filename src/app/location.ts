// GPS and compass, from the iPhone app when it is there, else from the browser. Works without a network.
import { ask, hear, native } from "./native";
import { signal } from "@preact/signals";
import { heading, here, locState, toast, type Fix } from "./state";

let watch = 0;
function got(f: Fix) { here.value = f; locState.value = "on"; try { localStorage.setItem("k.lastfix", JSON.stringify(f)); localStorage.setItem("k.gps", "1"); } catch { /* full */ } }
/** The phone said no by itself, without a question. Safari does that after two refusals, also after a cold start (iOS 27). */
export const muted = signal(false);
let tell = false; // the tap that led here wants an answer
/** Where location is turned on again, in the phone's own words. After two refusals only this Safari setting helps (tried on iOS 27). */
export const HOW = `Turn it on in ${native ? "Settings, Privacy & Security, Location Services, Kinara." : /iPhone|iPad|iPod/.test(navigator.userAgent) ? "Settings, Apps, Safari, Location: choose Allow." : "your browser's settings for this page."}`;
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
  locState.value = "asking"; const t0 = Date.now();
  watch = navigator.geolocation.watchPosition(
    ({ coords: c, timestamp }) => got({ t: timestamp, lat: c.latitude, lon: c.longitude, acc: c.accuracy, alt: c.altitude, speed: c.speed, course: c.heading }),
    (e) => { if (e.code === 1) { muted.value = Date.now() - t0 < 500; locState.value = "denied"; localStorage.removeItem("k.gps"); navigator.geolocation.clearWatch(watch); watch = 0; if (tell && muted.value) toast(`Location is off. ${HOW}`); tell = false; } else if (!here.value) locState.value = "error"; },
    { enableHighAccuracy: true, maximumAge: 4000, timeout: 30_000 },
  );
}
/** For a tap on "Use GPS". After a "no", a browser asks again, or looks at its setting again, only on a fresh page: so it opens one. */
export function wantGps() {
  if (locState.value !== "denied") return void locate();
  if (native) return toast(`Location is off. ${HOW}`);
  sessionStorage.setItem("k.again", "1"); location.reload();
}
let turning = false;
/** The compass. On iPhone browsers this must be called from a tap, and it asks a question of its own: only call it where the direction matters. */
export async function compass() {
  if (native) return void ask("heading", { on: true });
  if (turning) return;
  const D = DeviceOrientationEvent as any;
  try { if (D.requestPermission && (await D.requestPermission()) !== "granted") return toast("The compass was not allowed. The direction shows only while you move."); } catch { return; }
  turning = true;
  addEventListener("deviceorientation", (e: any) => { if (typeof e.webkitCompassHeading === "number") heading.value = e.webkitCompassHeading; });
}
hear("loc", got);
hear("locstate", (p) => { if (p.state === "denied") locState.value = "denied"; });
hear("heading", (p) => (heading.value = p.deg));
/** Where you last were, for a sensible first screen before GPS answers. */
export function lastFix(): Fix | null { try { return JSON.parse(localStorage.getItem("k.lastfix") ?? "null"); } catch { return null; } }
/** On opening: GPS starts by itself when it was on the last time. An iPhone forgets the permission each time the app was closed and
 *  asks anew, so this saves the extra tap; after a "no" it waits until you want it. */
export async function resumeLocation() {
  if (native) return locate();
  const before = !!localStorage.getItem("k.gps"), again = !!sessionStorage.getItem("k.again"), free = await allowed();
  sessionStorage.removeItem("k.again"); asksAnew.value = before && !free;
  // back from Settings, where location was turned on
  document.addEventListener("visibilitychange", () => void (document.hidden || locState.value !== "denied" || allowed().then((yes) => yes && wantGps())));
  if (before || free || again) { tell = again; void locate(); }
}
const allowed = async () => { try { return (await navigator.permissions.query({ name: "geolocation" })).state === "granted"; } catch { return false; } };
/** GPS was on before, yet the phone asks for it again. */
export const asksAnew = signal(false);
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
