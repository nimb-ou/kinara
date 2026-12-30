// The basemap's colours: pale land, clear water, roads you can still see in the sun. Yellow is kept for the railway.
import { layers, namedFlavor, type Flavor } from "@protomaps/basemaps";
import type { LayerSpecification, StyleSpecification } from "maplibre-gl";
const day: Partial<Flavor> = {
  background: "#6accc7", earth: "#f2f2df", water: "#6accc7", park_a: "#dcebd3", park_b: "#cfe4c4", wood_a: "#dcebd3", wood_b: "#cbe1bf", scrub_a: "#e4eeda", scrub_b: "#d9e8cc", sand: "#f6e7bd", beach: "#fbe9b0", hospital: "#f6e0db", school: "#ece9dc", industrial: "#e7e9e4", pedestrian: "#ebe9de", aerodrome: "#e4e8e8", runway: "#d3dadb", zoo: "#dcebd3", military: "#e5e4da",
  buildings: "#dfdfc9", minor_service_casing: "#cfd6d1", minor_casing: "#c6cfca", link_casing: "#bcc6c1", major_casing_early: "#bcc6c1", major_casing_late: "#bcc6c1", highway_casing_early: "#c79a7c", highway_casing_late: "#c79a7c", other: "#ffffff", minor_service: "#ffffff", minor_a: "#ffffff", minor_b: "#ffffff", link: "#ffffff", major: "#ffffff", highway: "#fbdcc5", railway: "#2c3f42", boundaries: "#93a3a1", pier: "#ffffff",
  bridges_other: "#ffffff", bridges_minor: "#ffffff", bridges_link: "#ffffff", bridges_major: "#ffffff", bridges_highway: "#fbdcc5", bridges_other_casing: "#aab7b3", bridges_minor_casing: "#aab7b3", bridges_link_casing: "#aab7b3", bridges_major_casing: "#aab7b3", bridges_highway_casing: "#c79a7c", tunnel_other: "#eceee8", tunnel_minor: "#eceee8", tunnel_link: "#eceee8", tunnel_major: "#eceee8", tunnel_highway: "#f6e4d6",
  roads_label_minor: "#4d5f5f", roads_label_minor_halo: "#ffffff", roads_label_major: "#3b4d4d", roads_label_major_halo: "#ffffff", ocean_label: "#0a4750", subplace_label: "#566766", subplace_label_halo: "#f2f2df", city_label: "#17302f", city_label_halo: "#f2f2df", state_label: "#6d7f7d", state_label_halo: "#f2f2df", country_label: "#6d7f7d",
  landcover: { grassland: "#e4ecd0", barren: "#f5ecd2", urban_area: "#ececdb", farmland: "#e8eed2", glacier: "#ffffff", scrub: "#e4eeda", forest: "#d6e8cb" },
};
const night: Partial<Flavor> = {
  background: "#0d4650", earth: "#131c2f", water: "#0d4650", park_a: "#17342f", park_b: "#19392f", wood_a: "#17342f", wood_b: "#19392f", scrub_a: "#17322f", scrub_b: "#183630", sand: "#3a3a2a", beach: "#4a452c", hospital: "#33282b", school: "#1c2435", industrial: "#192134", pedestrian: "#1c2437", aerodrome: "#192236", runway: "#26314b", zoo: "#17342f", military: "#1c3131",
  buildings: "#1e2840", minor_service_casing: "#131c2f", minor_casing: "#131c2f", link_casing: "#131c2f", major_casing_early: "#131c2f", major_casing_late: "#131c2f", highway_casing_early: "#131c2f", highway_casing_late: "#131c2f", other: "#333e57", minor_service: "#2e3951", minor_a: "#39445e", minor_b: "#39445e", link: "#4c556a", major: "#515b71", highway: "#77675a", railway: "#aaafbc", boundaries: "#565e71", pier: "#333e57",
  bridges_other: "#333e57", bridges_minor: "#39445e", bridges_link: "#4c556a", bridges_major: "#515b71", bridges_highway: "#77675a", bridges_other_casing: "#131c2f", bridges_minor_casing: "#131c2f", bridges_link_casing: "#131c2f", bridges_major_casing: "#131c2f", bridges_highway_casing: "#131c2f",
  roads_label_minor: "#aaafbc", roads_label_minor_halo: "#131c2f", roads_label_major: "#c5c9d3", roads_label_major_halo: "#131c2f", ocean_label: "#7fc0c6", subplace_label: "#a0a6b4", subplace_label_halo: "#131c2f", city_label: "#e9ecf2", city_label_halo: "#131c2f", state_label: "#6e7687", state_label_halo: "#131c2f", country_label: "#6e7687",
  landcover: { grassland: "#16302f", barren: "#2a3129", urban_area: "#172034", farmland: "#17322f", glacier: "#293349", scrub: "#17322f", forest: "#18362f" },
};
/** The ground the southern map (raw/fetch.sh) covers at a zoom: whole tiles, so more than its box when far away. */
const SOUTH = [73.4, 7.9, 80.4, 15.6], row = (lat: number, n: number) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n, latOf = (y: number, n: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
export function covers(z: number): [w: number, s: number, e: number, n: number] {
  const n = 2 ** z, lon = (x: number) => (x / n) * 360 - 180, col = (l: number) => ((l + 180) / 360) * n;
  return [lon(Math.floor(col(SOUTH[0]))), latOf(Math.floor(row(SOUTH[1], n)) + 1, n), lon(Math.floor(col(SOUTH[2])) + 1), latOf(Math.floor(row(SOUTH[3], n)), n)];
}
/** Only names in letters the map can write. */
const READ = ["any", ["has", "name:en"], ["!", ["in", ["coalesce", ["get", "script"], ""], ["literal", ["Arabic", "Cyrillic", "Hebrew", "Greek"]]]]] as any;
export function style(isDark: boolean): StyleSpecification {
  const flavor = { ...namedFlavor(isDark ? "dark" : "light"), ...(isDark ? night : day), regular: "Noto Sans Regular", bold: "Noto Sans Medium", italic: "Noto Sans Italic" } as Flavor;
  const base = (layers("k", flavor, { lang: "en" }) as LayerSpecification[])
    .filter((l) => !/pois|address|shield|oneway/.test(l.id))
    .map((l) => { if (l.type === "symbol" && l.layout) { const { "icon-image": _, ...layout } = l.layout as any; return { ...l, layout }; } return l; });
  const at = base.findIndex((l) => l.id === "roads_rail"), rail = base[at] as any;
  if (rail) base.splice(at, 1, { ...rail, layout: {}, paint: { "line-color": flavor.railway, "line-width": ["interpolate", ["exponential", 1.4], ["zoom"], 10, 1.4, 14, 3, 18, 8] } }, { ...rail, id: "roads_rail_ties", minzoom: 12, layout: {}, paint: { "line-color": flavor.earth, "line-dasharray": [3, 3], "line-width": ["interpolate", ["exponential", 1.4], ["zoom"], 12, 0.8, 14, 1.4, 18, 4.5] } });
  // All of India in outline lies under the detailed map, which hides it wherever it has a tile. No borders: they would come from a source that draws them its own way.
  const under = (ids: RegExp) => base.filter((l) => ids.test(l.id)).map((l) => ({ ...l, id: `i_${l.id}`, source: "i" }) as any);
  // a name is left out where the detailed map writes its own
  const names = under(/^places_(locality|region)$/).flatMap((l) => [4, 5, 6, 7].map((z) => { const [w, s, e, n] = covers(z);
    const english = ["coalesce", ["get", "name:en"], ["get", "name"]], text = l.id.endsWith("region") ? ["step", ["zoom"], ["coalesce", ["get", "ref:en"], ["get", "ref"], ""], 6, english] : english; // one line: a second one in Urdu or Tajik has no letters in the app
    return { ...l, layout: { ...l.layout, "text-field": text }, id: `${l.id}_${z}`, minzoom: z, maxzoom: z === 7 ? 11 : z + 1, filter: ["all", READ, ["==", ["get", "kind"], l.id.slice("i_places_".length)], ["!", ["within", { type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] }]]] }; }));
  const ground = under(/^(earth|landcover|water|water_river|roads_major|roads_highway)$/);
  base.splice(base.findIndex((l) => l.type === "symbol"), 0, ...names); base.splice(1, 0, ...ground);
  return { version: 8, glyphs: new URL("./fonts/{fontstack}/{range}.pbf", document.baseURI).href.replace(/%7B/g, "{").replace(/%7D/g, "}"), sources: { i: { type: "vector", tiles: ["i://{z}/{x}/{y}"], maxzoom: 7, bounds: [67.5, 5.6, 98.5, 38] }, k: { type: "vector", tiles: ["k://{z}/{x}/{y}"], maxzoom: 14, attribution: "© OpenStreetMap · Overture" } }, layers: base };
}
