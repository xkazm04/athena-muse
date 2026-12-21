// The 50 golden paths as data the daemon ships (ADR 0091): docs/concepts/next-gen-ui/golden/paths.js is
// the source; src/athena/buildup/golden.json is its copy, one path per line, which the scripted engine
// replays offline. `node scripts/golden_buildup.mjs` writes the copy; `--check` exits 1 when it drifted.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";

const DIR = join("docs", "concepts", "next-gen-ui", "golden");
const OUT = join("src", "athena", "buildup", "golden.json");

const ctx = {};
ctx.window = ctx;
vm.createContext(ctx);
for (const f of ["engine.js", "paths.js"]) vm.runInContext(readFileSync(join(DIR, f), "utf8"), ctx);
const paths = ctx.W.golden.paths;

const text =
  '{"from": "docs/concepts/next-gen-ui/golden/paths.js, by scripts/golden_buildup.mjs", "paths": [\n' +
  paths.map(p => JSON.stringify(p)).join(",\n") +
  "\n]}\n";

if (process.argv.includes("--check")) {
  let have = "";
  try {
    have = readFileSync(OUT, "utf8");
  } catch {
    have = "";
  }
  if (have.replace(/\r\n/g, "\n") !== text) {
    console.error(`${OUT} is not paths.js: run node scripts/golden_buildup.mjs`);
    process.exit(1);
  }
  console.log(`${OUT}: ${paths.length} golden paths, as paths.js has them`);
} else {
  writeFileSync(OUT, text);
  console.log(`${OUT}: wrote ${paths.length} golden paths`);
}
