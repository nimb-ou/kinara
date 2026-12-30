// Boards as they are painted along the coast road. They stand where there is no photograph, and always for drinks: a toddy shop is found by its board.
export interface Paint { /** what is painted */ w: string; bg: string; fg: string; art?: "arrow" | "bands" | "edge"; /** Malayalam letters */ ml?: true }
export const RED = "#c62f1d";
const INK = "#131c33", PAPER = "#ffffff", SEA = "#4cc2be", BLUE = "#1d55b3", CREAM = "#fbf0cf", BRICK = "#8c2c17", LEAF = "#2c6e46", PLUM = "#6d3163", COAL = "#161616", DEEP = "#0b5c66";
const old = (w: string): Paint => ({ w, bg: CREAM, fg: BRICK, art: "edge" }), water = (w: string): Paint => ({ w, bg: DEEP, fg: PAPER }), green = (w: string): Paint => ({ w, bg: LEAF, fg: PAPER }), hire = (w: string): Paint => ({ w, bg: PAPER, fg: BLUE, art: "edge" }), rooms = (w: string): Paint => ({ w, bg: PLUM, fg: PAPER }), food = (w: string): Paint => ({ w, bg: RED, fg: PAPER });
const PAINT: Record<string, Paint> = {
  beach: { w: "Beach", bg: SEA, fg: INK, art: "arrow" }, lighthouse: { w: "Light house", bg: RED, fg: PAPER, art: "bands" }, fort: old("Fort"), museum: old("Museum"), temple: old("Temple"), church: old("Church"), mosque: old("Mosque"), sight: old("Sight"), viewpoint: green("View point"), waterfall: green("Water falls"), park: green("Park"),
  kayak: water("Kayak"), surf: water("Surf"), boat: water("Boat"), dive: water("Dive"), swim: water("Swim"), walk: green("Walk"), nature: green("Nature"), village: green("Village"), show: { w: "Show", bg: RED, fg: CREAM, art: "edge" }, cook: food("Cook"), fun: water("Fly"), yoga: green("Yoga"), ayurveda: green("Ayurveda"),
  scooter: hire("Bike hire"), cycle: hire("Cycle hire"), restaurant: food("Meals"), cafe: { w: "Tea", bg: BRICK, fg: CREAM }, bakery: food("Bakery"), juice: green("Juice"),
  toddy: { w: "കള്ള്", bg: PAPER, fg: COAL, art: "edge", ml: true }, bar: { w: "Bar", bg: COAL, fg: "#ff5a3c" }, liquor: { w: "Wines", bg: BLUE, fg: PAPER },
  homestay: rooms("Home stay"), hotel: rooms("Rooms"), resort: rooms("Resort"), hostel: rooms("Hostel"), houseboat: rooms("House boat"), camp: rooms("Camp"),
};
const SHOP: Record<string, string> = { bevco: "Bevco", bevco_loc: "Bevco", cfed: "Consumer fed", tasmac: "Tasmac", ktdc: "Beer" };
/** The board of a place. A palace or a pier has its own word on it. */
export function paintOf(s: { cat: string; word?: string; lic?: { list: string } }): Paint {
  const p = PAINT[s.cat] ?? { w: s.word ?? s.cat, bg: PAPER, fg: INK, art: "edge" as const };
  if (s.lic && SHOP[s.lic.list]) return { w: SHOP[s.lic.list], bg: BLUE, fg: PAPER };
  return s.word && p.bg === CREAM && s.word.length < 16 ? { ...p, w: s.word } : p;
}
/** Letters of a word are as large as the longest of its lines allows. */
export function Sign({ s, small }: { s: { cat: string; word?: string; lic?: { list: string } }; small?: string }) {
  const p = paintOf(s), lines = p.w.split(" "), n = Math.max(4.4, ...lines.map((l) => l.length));
  return <span class={`sign ${p.art ?? ""}`} style={{ background: p.bg, color: p.fg, "--n": String(p.ml ? 5 : n) }} aria-hidden="true"><b lang={p.ml ? "ml" : undefined}>{p.ml ? p.w : lines.map((l, i) => <span key={i}>{l.toUpperCase()}</span>)}</b>{p.art === "arrow" && <svg viewBox="0 0 120 16"><path d="M16 8H104M14 8 24 2M14 8 24 14M104 8 96 3M104 8 96 13M110 8 102 3M110 8 102 13" /></svg>}{small && <small>{small}</small>}</span>;
}
