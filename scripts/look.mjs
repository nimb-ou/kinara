// Opens a page like a phone would and takes a picture. Needs the dev server (npm run dev, port 5190).
// node scripts/look.mjs out.png "trains/from/ALLP" [--at=9.4981,76.3388] [--dark] [--wide] [--size=852x393] [--wait=1500] [--do="js run in the page"] [--tap="Text on a button"] (repeat --tap) [--port=5190] [--pics=folder]
import { readdirSync, readFileSync } from "node:fs"; import puppeteer from "puppeteer-core";
const [out, path = "", ...rest] = process.argv.slice(2), opt = (k) => rest.filter((a) => a.startsWith(`--${k}=`)).map((a) => a.slice(k.length + 3)), has = (k) => rest.includes(`--${k}`);
const b = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true, args: ["--use-angle=metal", "--enable-webgl", "--ignore-gpu-blocklist"] });
const p = await b.newPage(), wide = has("wide"), base = `http://localhost:${opt("port")[0] ?? 5190}/`;
const size = opt("size")[0]?.split("x").map(Number);
await p.setViewport(size ? { width: size[0], height: size[1], deviceScaleFactor: 2, isMobile: true, hasTouch: true } : wide ? { width: 1280, height: 800, deviceScaleFactor: 1 } : { width: 393, height: 852, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await p.emulateMediaFeatures([{ name: "prefers-color-scheme", value: has("dark") ? "dark" : "light" }]);
// Pictures never come from Wikimedia here: a folder of test pictures (--pics=folder) stands in for them, or they stay away.
const pics = opt("pics")[0], files = pics ? readdirSync(pics).filter((f) => /jpe?g|png|webp/.test(f)) : [];
await p.setRequestInterception(true); p.on("request", (r) => { if (!/upload\.wikimedia\.org/.test(r.url())) return r.continue(); if (!files.length) return r.abort("aborted"); let n = 0; for (const c of r.url()) n = (n * 31 + c.charCodeAt(0)) % 9973; const f = files[n % files.length]; r.respond({ status: 200, contentType: `image/${f.split(".").pop().replace("jpg", "jpeg")}`, headers: { "Access-Control-Allow-Origin": "*" }, body: readFileSync(`${pics}/${f}`) }); });
const at = opt("at")[0]; if (at) { const [latitude, longitude] = at.split(",").map(Number); await b.defaultBrowserContext().overridePermissions(new URL(base).origin, ["geolocation"]); await p.setGeolocation({ latitude, longitude, accuracy: 12 }); }
const bad = []; p.on("pageerror", (e) => bad.push(`error: ${e.message}`)); p.on("console", (m) => m.type() === "error" && bad.push(`console: ${m.text()}`)); p.on("requestfailed", (r) => !/aborted/i.test(r.failure()?.errorText ?? "") && bad.push(`failed: ${r.url()}`));
await p.goto(`${base}#/${path}`); await new Promise((r) => setTimeout(r, Number(opt("wait")[0] ?? 2500)));
for (const t of opt("tap")) { const ok = await p.evaluate((t) => { const e = [...document.querySelectorAll("button,a,input")].find((x) => (x.getAttribute("aria-label") ?? x.textContent ?? "").trim().startsWith(t) || (x.textContent ?? "").includes(t)); e?.click(); return !!e; }, t); if (!ok) bad.push(`nothing to tap: ${t}`); await new Promise((r) => setTimeout(r, 900)); }
for (const js of opt("do")) { console.log("→", JSON.stringify(await p.evaluate(js))); await new Promise((r) => setTimeout(r, 700)); }
await p.screenshot({ path: out }); console.log(out, bad.length ? bad.slice(0, 8) : "no errors"); await Promise.race([b.close(), new Promise((r) => setTimeout(r, 3000))]); b.process()?.kill("SIGKILL"); process.exit(0);
