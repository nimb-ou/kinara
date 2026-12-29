// Makes the PNG icons from public/icon.svg. node scripts/icons.mjs
import puppeteer from "puppeteer-core"; import { readFileSync, existsSync } from "node:fs";
const svg = readFileSync("public/icon.svg", "utf8"), b = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true }), p = await b.newPage();
for (const [n, f] of [[180, "public/icon-180.png"], [192, "public/icon-192.png"], [512, "public/icon-512.png"], [1024, "raw/icon-1024.png"]]) { await p.setViewport({ width: n, height: n }); await p.setContent(`<style>*{margin:0}svg{display:block;width:${n}px;height:${n}px}</style>${svg}`); await p.screenshot({ path: f }); }
await b.close();
