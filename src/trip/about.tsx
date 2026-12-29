// Where each kind of information comes from, how old it is, and what is not known.
import { openUrl } from "../app/native";
import { rail } from "../app/rail";
import { towns } from "../guide/data";
import { Head, Icon, Sect } from "../ui/kit";
const Src = ({ t, url }: { t: string; url: string }) => <button type="button" class="tp-src" onClick={() => openUrl(url)}>{t}<Icon n="arrow-up-right" size={16} /></button>;
export function AboutView() {
  const net = rail.value, all = towns.value, stays = all.reduce((n, t) => n + t.stay.length, 0), ok = all.reduce((n, t) => n + t.stay.filter((s) => s.ok).length, 0);
  return <div class="tp-about">
    <Head title="About the information" home="trip" />
    <Sect title="Trains">
      <p>{net ? `${net.stations.length.toLocaleString("en-IN")} stations. ` : ""}Times come from Trains at a Glance 2026, the timetable book of Indian Railways. Local and passenger trains in the south come from an index collected in November 2026, which is not official.</p>
      <p>Where both have a train, the app compares them. Each train page says whether they agree, and shows both times where they are more than 5 minutes apart. Trains known only from older timetables are left out, so in the north many local trains are missing.</p>
      <p>New train numbers from January 2027 are from a news report of the railway's announcement.</p>
      <p><b>Southern Railway starts a new timetable on 1 January 2027, so times may change.</b> Before you rely on a train, check it on NTES, call 139 or ask at the station.</p>
      <Src t="NTES, live running" url="https://enquiry.indianrail.gov.in/mntes/" /><Src t="Indian Railways" url="https://indianrailways.gov.in" />
      <p class="note">Kinara does not know if a train is late, cancelled or full, or its platform.</p>
    </Sect>
    <Sect title="Map and directions">
      <p>Roads, paths, railway lines and names are from OpenStreetMap, © its contributors, under the Open Database Licence (ODbL). The basemap is made with Protomaps. Directions are worked out on the phone from the same roads. They do not know about traffic, closed bridges or night-time gates.</p>
      <Src t="OpenStreetMap copyright" url="https://www.openstreetmap.org/copyright" /><Src t="Protomaps" url="https://protomaps.com" />
    </Sect>
    <Sect title="Listed places">
      <p>Hotels, food, shops, hospitals and the rest are from Overture Maps (CDLA Permissive 2.0, which brings together Meta, Microsoft, Foursquare and others) and OpenStreetMap. Nobody has checked them one by one. Some have closed, moved or changed their number.</p>
      <p>Stays marked “Approved by Kerala Tourism” are on the state's own list of 29 December 2026, with their number and address. That is the strongest proof here. It covers Kerala only, and many good hotels never apply.</p>
      <Src t="Kerala Tourism, where to stay" url="https://www.keralatourism.org/where-to-stay/" />
      <Src t="Overture Maps sources" url="https://docs.overturemaps.org/attribution/" />
    </Sect>
    <Sect title="Guide">
      <p>{all.length ? `${all.length} towns and ${stays} stays, ` : "Towns and stays, "}written in December 2026 from official tourism pages, travel guides, booking sites and the places' own sites. Every town lists its pages. {ok ? `${ok} of the stays have a phone number from the open listings. No one phoned them for this app.` : ""} Prices are what a page said at that time. Nobody from Kinara has stayed there.</p>
    </Sect>
    <Sect title="Emergency numbers"><p>Read in December 2026 on the official pages named beside them.</p></Sect>
    <Sect title="Not in Kinara"><ul><li>Live bus and ferry times. Local people and the board at the stand know best.</li><li>Whether a room is free, or tonight's price.</li><li>Whether the sea is safe today. Red flags and lifeguards decide.</li><li>Whether a bar or toddy shop is open today.</li></ul></Sect>
    <Sect title="Yours"><p>Saved places, plans, notes, money and tracks stay on this phone. Kinara has no account and sends them nowhere.</p></Sect>
    <Sect title="Made with"><p>Icons from Phosphor (MIT). Letters in Anek, by Ek Type (SIL Open Font Licence), and Noto Sans on the map (same licence). Map drawing by MapLibre (BSD).</p></Sect>
  </div>;
}
