// After a build: lists every file with its hash and size in files.json, for offline copies and updates over the air,
// and writes the version into sw.js so the browser notices a new one.
// node scripts/files.mjs [dist]
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const sha = (b) => createHash("sha256").update(b).digest("hex");
const mark = (sw, v) => sw.replace(/^const VERSION = ".*";/m, `const VERSION = "${v}";`);
export function listFiles(dir) {
  const files = {};
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (e.name.startsWith(".") || (d === dir && e.name === "files.json")) continue;
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p); else files[relative(dir, p).split(sep).join("/")] = { h: sha(readFileSync(p)), n: statSync(p).size };
    }
  };
  walk(dir);
  return files;
}
export function writeFiles(dir) {
  const swPath = join(dir, "sw.js");
  // the version comes from the contents alone, so building the same thing twice changes nothing
  if (existsSync(swPath)) writeFileSync(swPath, mark(readFileSync(swPath, "utf8"), "dev"));
  const version = sha(JSON.stringify(listFiles(dir))).slice(0, 12);
  if (existsSync(swPath)) writeFileSync(swPath, mark(readFileSync(swPath, "utf8"), version));
  const out = { version, files: listFiles(dir) };
  writeFileSync(join(dir, "files.json"), JSON.stringify(out));
  return out;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { version, files } = writeFiles(process.argv[2] ?? "dist");
  console.log(`files.json: version ${version}, ${Object.keys(files).length} files, ${(Object.values(files).reduce((n, f) => n + f.n, 0) / 1e6).toFixed(1)} MB`);
}
