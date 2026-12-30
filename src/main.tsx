import { render } from "preact";
import "maplibre-gl/dist/maplibre-gl.css";
import "./ui/base.css";
import { resumeLocation } from "./app/location";
import { ask, native } from "./app/native";
import { loadRail } from "./app/rail";
import { Shell } from "./app/shell";
import { dark } from "./app/state";
import { loadGuide } from "./guide/data";
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => (dark.value = e.matches));
render(<Shell />, document.getElementById("app")!);
// Two fingers zoom the map and never the page: iPhone Safari would push the tabs off the screen. (Its own text size, under aA, still works.)
document.addEventListener("gesturestart", (e) => e.preventDefault());
void resumeLocation();
void loadGuide().catch(() => {});
void loadRail().catch(() => {});
if (native) requestAnimationFrame(() => void ask("ready"));
else if ("serviceWorker" in navigator && import.meta.env.PROD) void navigator.serviceWorker.register("./sw.js");
void navigator.storage?.persist?.();
