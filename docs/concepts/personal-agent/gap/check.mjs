// Run: node docs/concepts/personal-agent/gap/check.mjs. Proves the data: every evidence path exists, every cited line is inside its file,
// every ADR number has a file, every split sums to its row, every cross-reference names a row.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ROWS, LEGACY, BEYOND, SECTIONS, WAVES } from "./data.mjs";

const repo = process.argv[2] ?? fileURLToPath(new URL("../../../../", import.meta.url));
const adrs = readdirSync(join(repo, "docs/adr"));
const bad = [];
const ids = new Set(ROWS.map((r) => r.id));

function checkRef(ref, where) {
  for (const m of ref.matchAll(/ADR (\d{4})((?:, \d{4})*)/g)) {
    const nums = [m[1], ...m[2].split(",").map((s) => s.trim()).filter(Boolean)];
    for (const n of nums) if (!adrs.some((f) => f.startsWith(n))) bad.push(`${where}: no ADR ${n}`);
  }
  if (ref.startsWith("ADR")) return;
  const [path, line] = ref.split(":");
  const full = join(repo, path);
  if (!existsSync(full)) return bad.push(`${where}: missing ${path}`);
  if (line) {
    const n = readFileSync(full, "utf8").split("\n").length;
    if (Number(line) > n) bad.push(`${where}: ${path} has ${n} lines, cites ${line}`);
  } else if (statSync(full).isDirectory() && !path.endsWith("/")) bad.push(`${where}: ${path} is a folder`);
}

for (const r of ROWS) {
  if (!SECTIONS.some(([s]) => s === r.s)) bad.push(`${r.id}: unknown section`);
  if (!WAVES.some((w) => w.n === r.wave)) bad.push(`${r.id}: unknown wave`);
  if (!["built", "partial", "missing", "against"].includes(r.status)) bad.push(`${r.id}: status`);
  if (r.low > r.high) bad.push(`${r.id}: low > high`);
  for (const e of r.ev) checkRef(e, r.id);
  if (r.split) {
    const lo = r.split.reduce((a, p) => a + p.low, 0), hi = r.split.reduce((a, p) => a + p.high, 0);
    if (lo !== r.low || hi !== r.high) bad.push(`${r.id}: split ${lo}-${hi} != ${r.low}-${r.high}`);
    if (r.split[0].wave !== r.wave) bad.push(`${r.id}: first split wave != row wave`);
  }
  for (const m of `${r.gap} ${r.today}`.matchAll(/\b(\d{1,2}\.\d{1,2})\b/g)) {
    if (!ids.has(m[1]) && !/\$|\d\.\d\d/.test(m[0])) bad.push(`${r.id}: refers to unknown row ${m[1]}`);
  }
}
for (const [verdict, name, ref, , to] of LEGACY) {
  checkRef(ref, `legacy "${name}"`);
  for (const id of to.split(/,\s*|–/)) {
    const t = id.trim();
    if (t && t !== "all" && t !== "—" && !ids.has(t)) bad.push(`legacy "${name}": unknown row ${t}`);
  }
  if (!["keep", "rework", "retire", "done"].includes(verdict)) bad.push(`legacy "${name}": verdict`);
}
for (const [name, , doc] of BEYOND) checkRef(doc, `beyond "${name}"`);
if (new Set(ROWS.map((r) => r.id)).size !== ROWS.length) bad.push("duplicate ids");
console.log(bad.length ? bad.join("\n") : `ok: ${ROWS.length} rows, ${LEGACY.length} legacy rows, every reference found`);
process.exit(bad.length ? 1 : 0);
