// Cuts the big map files into pieces a phone can download and resume, and zips the railway files.
// node scripts/pack.mjs
import { createHash } from "node:crypto"; import { closeSync, mkdirSync, openSync, readFileSync, readSync, rmSync, statSync, writeFileSync } from "node:fs"; import { gzipSync } from "node:zlib";
const PART = 8 * 1024 * 1024, out = { files: {} };
rmSync("public/d/map", { recursive: true, force: true }); mkdirSync("public/d/map", { recursive: true }); mkdirSync("public/d/rail", { recursive: true });
for (const name of ["overview", "coast", "india"]) {
  const file = `raw/${name}.pmtiles`, size = statSync(file).size, fd = openSync(file, "r"); let n = 0;
  for (let at = 0; at < size; at += PART, n++) { const b = Buffer.alloc(Math.min(PART, size - at)); readSync(fd, b, 0, b.length, at); writeFileSync(`public/d/map/${name}.${String(n).padStart(2, "0")}`, b); }
  closeSync(fd); out.files[name] = { size, part: PART, n };
}
writeFileSync("public/d/map/parts.json", JSON.stringify(out));
for (const f of ["meta.json", "trains.json", "timetable.bin", "paths.bin"]) writeFileSync(`public/d/rail/${f}.gz`, gzipSync(readFileSync(`data/${f}`), { level: 9 }));
writeFileSync("public/d/roads.bin.gz", gzipSync(readFileSync("raw/roads.bin"), { level: 9 }));
console.log(JSON.stringify(out), createHash("sha256").update(readFileSync("public/d/roads.bin.gz")).digest("hex").slice(0, 8), (statSync("public/d/roads.bin.gz").size / 1e6).toFixed(1), "MB roads");
