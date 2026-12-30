// Proves that a phone with an older version gets the new one and then works without a network.
// node scripts/update.mjs <folder with the old dist> <folder with the new dist>
import { createReadStream, existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs"; import { createServer } from "node:http"; import { tmpdir } from "node:os"; import { join } from "node:path"; import puppeteer from "puppeteer-core";
const [old, now] = process.argv.slice(2), dir = mkdtempSync(join(tmpdir(), "kinara-upd-")), wait = (ms) => new Promise((r) => setTimeout(r, ms)), version = (d) => JSON.parse(readFileSync(join(d, "files.json"), "utf8")).version;
const kind = { html: "text/html", js: "text/javascript", css: "text/css", json: "application/json", svg: "image/svg+xml", png: "image/png", woff2: "font/woff2", webmanifest: "application/manifest+json" };
let root = old, sent = 0;
const server = createServer((q, r) => {
  const f = join(root, decodeURIComponent(new URL(q.url, "http://x").pathname).replace(/\/$/, "/index.html")); if (!existsSync(f)) return r.writeHead(404).end();
  const n = statSync(f).size; if (!n) return r.writeHead(200, { "Content-Length": 0 }).end(); const m = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range ?? ""), a = m ? +m[1] : 0, b = m && m[2] ? Math.min(+m[2], n - 1) : n - 1; sent += b - a + 1;
  r.writeHead(m ? 206 : 200, { "Content-Type": kind[f.split(".").pop()] ?? "application/octet-stream", "Content-Length": b - a + 1, "Accept-Ranges": "bytes", "Cache-Control": "max-age=600", ...(m && { "Content-Range": `bytes ${a}-${b}/${n}` }) }); createReadStream(f, { start: a, end: b }).pipe(r);
}).listen(0); await wait(100);
const base = `http://localhost:${server.address().port}/`, MB = () => { const x = (sent / 1e6).toFixed(1); sent = 0; return `${x} MB`; };
const open = async () => { const b = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true, userDataDir: dir, args: ["--use-angle=metal", "--enable-webgl", "--ignore-gpu-blocklist", "--host-resolver-rules=MAP upload.wikimedia.org ~NOTFOUND"] }), p = (await b.pages())[0]; await p.setViewport({ width: 393, height: 852, isMobile: true, hasTouch: true }); return { b, p }; };
const text = (p) => p.evaluate(() => document.body.innerText.replace(/\s+/g, " ")), running = (p) => p.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith("kinara-app-")).join(" "));
let bad = 0, cut = 0, boards = 0; // boards: photographs this phone has not downloaded, so the painted board stands there
 const say = (ok, what) => { if (!ok) bad++; console.log(ok ? "ok  " : "BAD ", what); };
try {
  let { b, p } = await open(); await p.goto(`${base}#/offline`); await wait(3000); await p.evaluate(() => [...document.querySelectorAll("button")].find((x) => /download/i.test(x.textContent))?.click());
  for (let i = 0; i < 60 && !/works without a network/i.test(await text(p)); i++) await wait(1000);
  say((await running(p)).includes(version(old)), `old version ${version(old)} kept, ${MB()}`); await b.close();
  root = now; ({ b, p } = await open()); await p.goto(`${base}#/`); let t = ""; for (let i = 0; i < 40 && !/New version ready/.test(t); i++) { await wait(500); t = await text(p); }
  say(/New version ready/.test(t), `it says that a new version is ready, ${MB()}`); await b.close();
  ({ b, p } = await open()); await p.goto(`${base}#/`); await wait(3000); say(await running(p) === `kinara-app-${version(now)}`, `opened again: it runs ${await running(p)}`); await b.close();
  server.close(); server.closeAllConnections(); ({ b, p } = await open()); const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("requestfailed", (r) => { const why = r.failure()?.errorText ?? ""; if (!r.url().startsWith(base)) return; if (/ABORTED/.test(why)) cut++; else if (r.url().startsWith(`${base}p/`)) boards++; else errs.push(`missing ${r.url().slice(base.length)} (${why})`); });
  for (const [path, want] of [["", /Trains/], ["trains/from/ALLP", /Leaving next/], ["train/16377?from=HSRA&on=2027-01-02", /07:2[12][\s\S]*new time/], ["town/marari", /Marari/], ["about", /South Western Railway/], ["to/9.4847,76.3222/Alappuzha?by=drive&from=9.6,76.33", /km|min|GPS|location/i]]) { await p.goto("about:blank"); await p.goto(`${base}#/${path}`); await wait(3500); say(want.test(await text(p)), `without a network: ${path || "map"}`); }
  console.log("broken off by moving on:", cut, "boards instead of photographs:", boards); say(!errs.length, `errors: ${errs.length ? errs.slice(0, 5).join(" | ") : "none"}`); await b.close();
} finally { server.close(); rmSync(dir, { recursive: true, force: true }); }
process.exit(bad ? 1 : 0);
