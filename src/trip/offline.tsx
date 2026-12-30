// What is on the phone and what is not, with one button to get the rest.
import { useEffect, useState } from "preact/hooks";
import { appBytes, appKept, check, download, getNew, iPhone, inTab, lookForNew, measure, newVersion, off, pause, removeFiles, space, upd, useNew } from "../app/offline";
import { native } from "../app/native";
import { online, toast } from "../app/state";
import { Btn, Empty, Head, Icon, Row, Sect, Wait } from "../ui/kit";
import { sayMB } from "./files";

const Mark = ({ ok }: { ok: boolean }) => <span class={ok ? "tp-ok" : "tp-no"}><Icon n={ok ? "check" : "download-simple"} /></span>;
const Bar = ({ done, total }: { done: number; total: number }) => <div class="tp-bar" role="progressbar" aria-label="Downloaded" aria-valuemin={0} aria-valuemax={100} aria-valuenow={total ? Math.floor((done / total) * 100) : 0}><i style={{ transform: `scaleX(${total ? Math.min(1, done / total) : 0})` }} /></div>;
function Updates() {
  const [busy, setBusy] = useState(false), u = upd.value;
  const look = async () => { setBusy(true); toast(await lookForNew()); setBusy(false); };
  return <Sect title="New versions">
    {newVersion.value || u.state === "ready" ? <><p>A new version is on the phone, ready to use.</p><div class="acts"><Btn kind="main" onTap={() => void useNew()}>Use it now</Btn></div></>
      : u.state === "downloading" ? <><p>{u.total ? `Fetching, ${sayMB(u.done ?? 0)} of ${sayMB(u.total)}` : "Fetching the new version"}</p><Bar done={u.done ?? 0} total={u.total ?? 0} /></>
      : u.state === "available" ? <><p>There is a new version{u.total ? `, ${sayMB(u.total)}` : ""}.</p><div class="acts"><Btn onTap={() => void getNew()}>Get it</Btn></div></>
      : <><p class="note">{u.state === "failed" ? "The last update did not arrive whole, so nothing was changed." : "Safar looks for new trains, places and guides by itself when there is a network."}</p><div class="acts"><Btn disabled={busy || !online.value} onTap={() => void look()}>{busy ? "Looking" : online.value ? "Look for a new version" : "No network now"}</Btn></div></>}
  </Sect>;
}
export function OfflineView() {
  const o = off.value, s = space.value, [sure, setSure] = useState(false);
  useEffect(() => { void measure(); if (!native && ["error", "checking"].includes(off.peek().step)) void check(); }, []);
  if (native) return <><Head title="Offline files" home="trip" /><Row lead={<Mark ok />} title="Everything is on the phone" sub="Map, directions, trains, places, photographs and guide are inside the app. It needs no network." /><Updates /></>;
  if (o.step === "unavailable") return <><Head title="Offline files" home="trip" /><Empty icon="info" title="Not in this window" text={"serviceWorker" in navigator ? "This is a working copy for development. The published app can keep its files on the phone." : "This browser cannot keep files for later. Open Safar in Safari itself, not inside another app."} /></>;
  const busy = o.step === "loading" || o.step === "waiting", left = o.total - o.have, short = s && s.free > 0 && left > s.free;
  const act = o.step === "none" ? `Download everything (${sayMB(o.total)})` : o.step === "old" ? `Get the new files (${sayMB(left)})` : o.step === "pics" ? `Get the photographs (${sayMB(left)})` : `Go on, ${sayMB(left)} left`;
  return <>
    <Head title="Offline files" home="trip" />
    {inTab && iPhone && <Sect title="First, put Safar on your Home Screen"><p>There it opens like an app, and iOS does not clear its files. What you download in this Safari tab does not come along, so download after this.</p>
      <ol class="tp-steps"><li>Tap the button at the left end of the address (••• on older iPhones), then Share.</li><li>Tap View More if you see it, then Add to Home Screen.</li><li>Leave Open as Web App on, then tap Add.</li><li>Open Safar from the Home Screen, come back to this page and download.</li></ol></Sect>}
    <Sect title="On this phone">
      <Row lead={<Mark ok={appKept.value} />} title="App, trains, places and guide" sub={appKept.value ? `Kept${appBytes.value ? `, ${sayMB(appBytes.value)}` : ""}` : online.value ? "Being kept now. Leave this open for a minute." : "Not kept yet. It needs a network once."} />
      <Row lead={<Mark ok={!!o.map} />} title="Map and roads for directions" sub={o.step === "checking" ? "Checking" : o.step === "old" ? "Kept, and there are newer files" : o.map ? "Kept" : o.have > 0 ? `${sayMB(o.have)} of ${sayMB(o.total)}. Without the rest the map has gaps.` : "Not here yet. The map needs a network until it is."} />
      <Row lead={<Mark ok={o.step === "done"} />} title="Photographs of places" sub={o.step === "done" ? "Kept" : o.step === "checking" ? "Checking" : "Those you have seen stay. The rest come with the download."} />
    </Sect>
    {o.step === "checking" ? <Wait text="Checking what is on the phone" /> : o.step === "done" ? <p class="note">Safar works without a network. To be sure, turn on Flight Mode and open it.</p> : <>
      {(busy || o.step === "part") && <><Bar done={o.have} total={o.total} /><p class="note num" role="status">{busy ? (o.step === "waiting" ? (online.value ? "The connection broke. Trying again." : "No network. It goes on by itself when there is one.") : `${sayMB(o.have)} of ${sayMB(o.total)}`) : "Paused. What is here stays."}</p></>}
      {o.step === "error" && o.why && <div class="warnbox" role="alert"><Icon n="warning" /><span>{o.why}</span></div>}
      {short && <div class="warnbox"><Icon n="warning" /><span>The phone allows Safar about {sayMB(s.free)} more. Free some space first.</span></div>}
      <div class="acts">{busy ? <Btn icon="pause" onTap={pause}>Pause</Btn> : o.total > 0 ? <Btn kind="main" icon="download-simple" onTap={() => void download()}>{act}</Btn> : <Btn onTap={() => void check()}>Try again</Btn>}</div>
      <p class="note">Best on Wi-Fi. Keep Safar open and the screen on until it is done. If it stops, it goes on from where it was.</p>
    </>}
    {s && s.used > 0 && <Sect title="Space"><p class="note">Safar uses {sayMB(s.used)}.{s.safe ? " The phone keeps it until you remove it." : " The phone may clear it when space is very short, so look here before a trip."}</p>{o.have > 0 && !busy && (sure ? <div class="acts"><Btn kind="danger" onTap={() => { setSure(false); void removeFiles(); }}>Remove {sayMB(o.have)}</Btn><Btn onTap={() => setSure(false)}>Keep</Btn></div> : <Btn kind="plain" onTap={() => setSure(true)}>Remove map and photographs</Btn>)}</Sect>}
    <Updates />
  </>;
}
