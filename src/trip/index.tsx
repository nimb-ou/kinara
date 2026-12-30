// Trip: the tools that are yours. Each has its own page; this is the list, with where each stands now.
import { rupees, onDay } from "./money";
import { go, now, online } from "../app/state";
import { plural } from "../core/format";
import { newVersion, off, upd, useNew } from "../app/offline";
import { counts, mine } from "./backup";
import { say } from "./copyview";
import { native } from "../app/native";
import { Btn, Head, Icon, Row, Sect } from "../ui/kit";
import { budget, spent } from "./moneyview";
import { notes } from "./notes";
import { nextStop } from "./plan";
import { thePlan } from "./plans";
import { saved } from "./saved";
import { sayMB } from "./files";
import { today } from "./util";
import { Ahead, nextBell } from "./ahead";
import { hm, isoOf } from "./ride";
import { onDay as dayWord } from "./addto";
import "./trip.css";
export { RemindersView } from "./ahead";
export { TicketView } from "./ticket";
export { MyStayView } from "./mystay";
export { AboutView } from "./about";
export { CopyView } from "./copyview";
export { HelpView } from "./help";
export { MoneyView } from "./moneyview";
export { NotesView } from "./notes";
export { OfflineView } from "./offline";
export { PlanView } from "./planview";
export { SavedView } from "./savedview";

function offLine(): string {
  if (native) return upd.value.state === "ready" ? "New version ready" : "Everything is on the phone";
  const o = off.value;
  switch (o.step) {
    case "checking": return "Checking what is on the phone";
    case "done": return "Everything is on the phone";
    case "old": return `New files, ${sayMB(o.total - o.have)}`;
    case "pics": return `Photographs, ${sayMB(o.total - o.have)} to download`;
    case "loading": return `Downloading, ${sayMB(o.have)} of ${sayMB(o.total)}`;
    case "waiting": return online.value ? "Trying again" : "Waiting for a network";
    case "part": return `${sayMB(o.total - o.have)} still to download`;
    case "none": return `Not downloaded yet, ${sayMB(o.total)}`;
    case "unavailable": return "Works in the published app only";
    default: return o.why ?? "Could not check";
  }
}
export function TripView() {
  void now.value;
  const p = thePlan(), next = nextStop(p, today()), t = onDay(spent.value, today()), n = notes.value.length;
  const stops = p?.days.reduce((k, d) => k + d.stops.length, 0) ?? 0, caret = <Icon n="caret-right" size={18} />;
  const line = (id: string, icon: string, title: string, sub: string, cls = "") => <Row lead={<span class={`tp-ic ${cls}`}><Icon n={icon} size={24} /></span>} title={title} sub={sub} end={caret} onTap={() => go(id)} />;
  const bell = nextBell(), need = !native && ["none", "part", "error"].includes(off.value.step);
  return <>
    <Head title="Trip" noBack />
    {newVersion.value && <div class="tp-new"><span>A new version of Safar is ready.</span><Btn onTap={() => void useNew()}>Use it</Btn></div>}
    <Ahead p={p} />
    <div class="tk-put" role="group" aria-label="Put into your trip">{([["ticket", "ticket", "Ticket"], ["trains", "train", "Find a train"], ["mystay", "bed", "My stay"]] as const).map(([to, icon, t]) => <button type="button" key={to} onClick={() => go(to)}><Icon n={icon} size={24} />{t}</button>)}</div>
    <div class="tp-tools">
      {stops ? line("plan", "flag", "Day by day", `${plural(p!.days.length, "day")}, ${plural(stops, "stop")}${next ? "" : ", all ticked off"}`) : line("go", "signpost", "Take me somewhere", "Outings by train from where you are")}
      {(stops > 0 || !!bell) && line("reminders", "bell", "Reminders", bell ? `Next: ${dayWord(isoOf(bell.at))} ${hm(bell.at)}` : native ? "They come from your trip" : "They ring in the iPhone app")}
      {line("money", "wallet", "Money", budget.value ? `${rupees(t)} of ${rupees(budget.value)} today` : t ? `${rupees(t)} today` : spent.value.length ? "Nothing spent today" : "What you spend, by day")}
      {line("saved", "bookmark-simple", "Saved places", saved.value.length ? plural(saved.value.length, "place") : "Nothing saved yet")}
      {line("notes", "note-pencil", "Notes", n ? `${plural(n, "note")}. Last: ${notes.value[0].text.split("\n")[0]}` : "A diary with time and town")}
      {line("story", "camera", "My journey", "A picture of it, to keep or to send")}
    </div>
    <Sect title="On the way"><div class="tk-put tp-way">{([["words", "chat-circle-text", "Useful words"], ["boats", "boat", "Boats, metro, buses"], ["help", "lifebuoy", "Emergency"]] as const).map(([to, icon, t]) => <button type="button" key={to} class={to === "help" ? "bad" : ""} onClick={() => go(to)}><Icon n={icon} size={24} />{t}</button>)}</div></Sect>
    <Sect title="Safar on this phone"><div class="tp-tools tp-app">
      {line("offline", need ? "warning" : "download-simple", "Offline files", offLine(), need ? "bad" : "")}
      {line("copy", "copy", "Your things in one file", say(counts(mine())) ? "Keep a copy, or move them to another phone" : native ? "Bring in what you made in Safari" : "Keep a copy, or bring one in")}
      {line("about", "info", "About the information", "Where it comes from and how old it is")}
    </div></Sect>
  </>;
}
