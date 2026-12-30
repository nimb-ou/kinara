// Where each kind of information comes from, how old it is, and what is not known.
import { native, openUrl } from "../app/native";
import { change, rail } from "../app/rail";
import { towns } from "../guide/data";
import { Head, Icon, Sect } from "../ui/kit";
const Src = ({ t, url }: { t: string; url: string }) => <button type="button" class="tp-src" onClick={() => openUrl(url)}>{t}<Icon n="arrow-up-right" size={16} /></button>;
export function AboutView() {
  const net = rail.value, all = towns.value, stays = all.reduce((n, t) => n + t.stay.length, 0), ok = all.reduce((n, t) => n + t.stay.filter((s) => s.ok).length, 0);
  return <div class="tp-about">
    <Head title="About the information" home="trip" />
    <p class="note">Safar (सफ़र) is the journey.</p>
    <Sect title="Trains">
      <p>{net?.ready ? `${net.stations.length.toLocaleString("en-IN")} stations and ${net.trains.filter((t) => t.of === undefined).length.toLocaleString("en-IN")} trains. ` : ""}Times are from a copy of the railway’s enquiry data made in December 2026 by RailGrid India, which is not official. Mail and express trains are there for all of India, local trains only where they stop in Kerala, Tamil Nadu, Karnataka, Goa or Puducherry. Specials that run for one season are left out.</p>
      <p>How good is it? South Western Railway printed 1,918 of the same times on 23 December. 1,804 are equal to the minute, 54 are within 2 minutes and 60 are further apart. There the app uses the railway’s time, unless it is more than an hour off.</p>
      <p><b>From 1 January 2027 there is a new timetable.</b> The app has the new times that South Western Railway has published, for {change.value ? Object.keys(change.value.trains).length : "about 390"} trains, and changes to them by itself on that day. Southern Railway, which runs the trains in Kerala and Tamil Nadu, has not published its new times station by station. Until it does, the app shows December’s times there and says so.</p>
      <p>New numbers from January are from the lists of both railways and from news reports about them.</p>
      <p>“Has general coaches” means that a page about that very train says so, most often Wikipedia. The train’s page gives the month, where it is known. “Usually has” only goes by the kind of train, so ask at the counter.</p>
      <p><b>Before a train you must not miss, check it</b> on NTES, call 139 or ask at the station.</p>
      <Src t="NTES, live running" url="https://enquiry.indianrail.gov.in/mntes/" /><Src t="South Western Railway" url="https://swr.indianrailways.gov.in/" /><Src t="Southern Railway" url="https://sr.indianrailways.gov.in/" /><Src t="RailGrid India" url="https://github.com/134shubhamyadav/railgrid-india" />
      <p class="note">Safar does not know if a train is late, cancelled or full, or its platform.</p>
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
      <p>{all.length ? `${all.length} towns and ${stays} stays, ` : "Towns and stays, "}written in December 2026 from official tourism pages, travel guides, booking sites and the places' own sites. Every town lists its pages. {ok ? `${ok} of the stays have a phone number from the open listings. No one phoned them for this app.` : ""} Prices are what a page said at that time. Nobody from Safar has stayed there.</p>
    </Sect>
    <Sect title="Sights and photographs">
      <p>Sights are from Wikidata (CC0) and OpenStreetMap, with a sentence from Wikipedia where there is one (CC BY-SA 4.0). What Wikidata calls closed or gone is left out, and so is what we found closed to visitors. A small temple, a dam or a palace can still keep you at the gate, so ask there.</p>
      <p>Photographs are from Wikimedia Commons, under free licences. Each is of the place itself. Its page names who took it, and one tap there opens the original. They were made smaller. {native ? "They are inside the app and need no network." : "Without a network you see those you have looked at, and all of them once you have downloaded the offline files."} Where no free photograph was found, a painted board says what the place is.</p>
      <Src t="Wikimedia Commons" url="https://commons.wikimedia.org/" /><Src t="Wikidata" url="https://www.wikidata.org/" /><Src t="Wikipedia" url="https://en.wikipedia.org/" />
    </Sect>
    <Sect title="Toddy, bars and shops">
      <p>Government shops are from the official lists of Bevco, Consumerfed (its page is from August 2022), KTDC and, for Kanniyakumari, TASMAC. Mahe’s shops are from Puducherry’s list of December 2025. No official list of Kerala’s bars or of Karnataka’s shops is public, so those are open listings and say so.</p>
      <p><b>Toddy shops are from the state’s licence list that ran until March 2026.</b> No newer one was found, so ask nearby if a shop is open.</p>
      <Src t="Bevco" url="https://bevco.in/whs/" /><Src t="Consumerfed" url="https://consumerfed.net/shops/" /><Src t="TASMAC" url="https://tasmac.tn.gov.in/" /><Src t="Kerala Excise, toddy" url="https://etoddy.keralaexcise.gov.in/" />
    </Sect>
    <Sect title="Things to do, rentals and festivals">
      <p>Kayak clubs, surf schools, bicycle and scooter hire are from their own pages or official ones, read in December 2026. Often only the locality is known, not the door. Nobody phoned them. Festival dates are from Kerala Tourism’s and Karnataka Tourism’s calendars. Temples can move a date, so ask there.</p>
      <Src t="Kerala Tourism" url="https://www.keralatourism.org/" /><Src t="Karnataka Tourism" url="https://karnatakatourism.org/en/events/" />
    </Sect>
    <Sect title="Emergency numbers"><p>Read in December 2026 on the official pages named beside them.</p></Sect>
    <Sect title="Not in Safar"><ul><li>Live bus and ferry times. Local people and the board at the stand know best.</li><li>Whether a room is free, or tonight's price.</li><li>Whether the sea is safe today. Red flags and lifeguards decide.</li><li>Whether a bar or toddy shop is open today.</li></ul></Sect>
    <Sect title="Yours"><p>Saved places, plans, notes, money and tracks stay on this phone. Safar has no account and sends them nowhere.</p></Sect>
    <Sect title="Made with"><p>Icons from Phosphor (MIT). Letters in Anek, by Ek Type (SIL Open Font Licence), and Noto Sans on the map (same licence). Map drawing by MapLibre (BSD).</p></Sect>
  </div>;
}
