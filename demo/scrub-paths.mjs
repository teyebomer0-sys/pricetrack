// [[One-off scrub — replace hardcoded C:\\Users\\<name> paths with portable path.join(os.*) in published demo/test files]]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const targets = [
  path.join(os.homedir(), "Desktop", "New folder", "deneme", "fiyat-takip-core", "demo"),
  path.join(os.homedir(), "Desktop", "New folder", "deneme", "clip-fabrikasi", "src"),
  path.join(os.homedir(), "Desktop", "New folder", "deneme", "clip-fabrikasi", "bin"),
  path.join(os.homedir(), "Desktop", "New folder", "deneme", "clip-fabrikasi", "test"),
];

const segArgs = (s) => s.split("\\\\").filter(Boolean).map((x) => JSON.stringify(x)).join(", ");

// path.join(os.tmpdir(), "a", "b") -> path.join(os.tmpdir(), "a", "b")
const tempRe = /(["'])C:\\\\Users\\\\[^\\]+\\\\AppData\\\\Local\\\\Temp\\\\([^"']+)\1/g;
// path.join(os.homedir(), "Desktop", "...") or '...\\AppData\\Local\\...' -> path.join(os.homedir(), ...segments after username)
const homeRe = /(["'])C:\\\\Users\\\\[^\\]+\\\\([^"']+)\1/g;

let touched = 0;
for (const dir of targets) {
  if (!fs.existsSync(dir)) continue;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const fp = path.join(dir, ent.name);
    if (ent.isDirectory()) continue;
    if (!/\.(js|mjs)$/.test(ent.name)) continue;
    let src = fs.readFileSync(fp, "utf8");
    const orig = src;
    src = src.replace(tempRe, (m, q, rest) => `path.join(os.tmpdir(), ${segArgs(rest)})`);
    src = src.replace(homeRe, (m, q, rest) => `path.join(os.homedir(), ${segArgs(rest)})`);
    if (src !== orig) {
      if (!/from\s+["']node:os["']/.test(src)) src = src.replace(/(import[^\n]*\n)/, "$1import os from \"node:os\";\n");
      if (!/from\s+["']node:path["']/.test(src) && !/from\s+["']path["']/.test(src)) src = src.replace(/(import[^\n]*\n)/, "$1import path from \"node:path\";\n");
      fs.writeFileSync(fp, src);
      console.log("scrubbed:", ent.name);
      touched++;
    }
  }
}
console.log("total touched:", touched);
