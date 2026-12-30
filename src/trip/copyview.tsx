// Your own things in one file, and bringing such a file in.
import { useEffect, useRef, useState } from "preact/hooks";
import { native, shareFile } from "../app/native";
import { toast } from "../app/state";
import { plural } from "../core/format";
import { Btn, Head, Icon, Row, Sect } from "../ui/kit";
import { bringIn, counts, makeCopy, mine, readCopy, type Counts } from "./backup";
import { sayMB } from "./files";
import { today } from "./util";

const WORDS: [keyof Counts, string, string][] = [["tracks", "recording", "path"], ["saved", "saved place", "bookmark-simple"], ["plans", "plan", "flag"], ["notes", "note", "note-pencil"], ["money", "expense", "wallet"]];
export const say = (c: Counts) => { const l = WORDS.filter(([k]) => c[k]).map(([k, w]) => plural(c[k], w)); return l.length > 1 ? `${l.slice(0, -1).join(", ")} and ${l.at(-1)}` : (l[0] ?? ""); };
export function CopyView() {
  const t = mine(), c = counts(t), some = say(c), file = useRef<HTMLInputElement>(null), [copy, setCopy] = useState<string | null>(null), [busy, setBusy] = useState(false), [did, setDid] = useState<{ ok: boolean; text: string } | null>(null);
  // ready before the tap: the share sheet opens only straight after a finger
  useEffect(() => { let on = true; setCopy(null); void makeCopy().then((s) => on && setCopy(s), () => on && setCopy("")); return () => { on = false; }; }, [t.tracks, t.saved, t.plans, t.notes, t.money, t.calls, t.budget]);
  const bring = async (f: File | undefined) => {
    if (!f) return; setBusy(true); setDid(null);
    try {
      const got = f.size > 200e6 ? null : readCopy(await f.text());
      if (!got) setDid({ ok: false, text: `${f.name} is not a copy made by Kinara. Nothing was changed.` });
      else { const more = say(await bringIn(got)); setDid({ ok: true, text: more ? `Added ${more}.` : "Everything in that copy is here already." }); if (more) toast(`Added ${more}`); }
    } catch { setDid({ ok: false, text: "The file could not be read, or the phone has no room for it. What was here before is still here." }); }
    setBusy(false); if (file.current) file.current.value = "";
  };
  return <>
    <Head title="Your things" sub="One file, to keep or to move" home="trip" />
    <Sect title="Keep a copy">
      <p>{some ? "What you make in Kinara is only on this phone. Save a copy to Files now and then." : "You have not made anything yet. Recordings, saved places, plans, notes and what you spend come into the copy."}</p>
      {some && <div class="tp-have">{WORDS.filter(([k]) => c[k]).map(([k, w, icon]) => <Row key={k} lead={<Icon n={icon} />} title={plural(c[k], w)} />)}</div>}
      {some && <div class="acts"><Btn kind="main" icon="share-network" disabled={!copy} onTap={() => void shareFile(`Kinara ${today()}.json`, "application/json", copy!)}>{copy === null ? "Putting it together" : copy ? `Save a copy, ${copy.length < 1e6 ? `${Math.max(1, Math.round(copy.length / 1e3))} KB` : sayMB(copy.length)}` : "It could not be put together"}</Btn></div>}
      {some && <p class="note">Choose Save to Files. The file holds where you were and what you wrote, so give it only to people you trust.</p>}
    </Sect>
    <Sect title="Bring a copy in">
      <p>{native ? "From Kinara in Safari or from another phone: save a copy there, then choose that file here." : "From another phone, or from the Kinara app: save a copy there, then choose that file here."} What you have here stays.</p>
      <div class="acts"><Btn icon="download-simple" disabled={busy} onTap={() => file.current?.click()}>{busy ? "Reading" : "Choose the file"}</Btn></div>
      <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => void bring(e.currentTarget.files?.[0])} />
      {did && (did.ok ? <p class="tp-did" role="status"><Icon n="check" />{did.text}</p> : <div class="warnbox" role="alert"><Icon n="warning" /><span>{did.text}</span></div>)}
    </Sect>
  </>;
}
