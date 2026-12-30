// Before you hire a bike or take an auto: licence, helmet, plate, and what the meter may show.
import { useEffect, useState } from "preact/hooks";
import { Empty, Head, Sect, Wait } from "../ui/kit";
import { Rules } from "./parts";
import { loadThings, rideRules } from "./things";
export function RideRulesView() {
  const [bad, setBad] = useState(false), again = () => { setBad(false); loadThings().catch(() => setBad(true)); }; useEffect(again, []);
  const l = rideRules.value, auto = l.filter((r) => /auto|taxi/.test(r.t)), name = (t: string) => { const x = t.replace(/^(auto fare|prepaid taxi|fine): /, (_, k) => (k === "auto fare" ? "Autos in " : k === "fine" ? "Fine for " : "Taxis at ")); return x[0].toUpperCase() + x.slice(1); };
  const show = (r: typeof l) => r.map((x) => ({ ...x, t: name(x.t) }));
  if (!l.length) return <><Head title="Before you hire" home="find/ride" />{bad ? <Empty title="This page did not load" text="It is part of the offline files." act="Try again" onTap={again} /> : <Wait text="Opening" />}</>;
  return <><Head title="Before you hire" sub="Licence, helmet, number plate, and auto fares" home="find/ride" /><Rules list={show(l.filter((r) => !auto.includes(r)))} /><Sect title="Autos and taxis"><Rules list={show(auto)} /></Sect></>;
}
