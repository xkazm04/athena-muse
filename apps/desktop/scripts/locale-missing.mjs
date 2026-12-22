#!/usr/bin/env node
// The keys Arabic does not have yet (ADR 0089). Reads every English catalog file under
// src/lumen/locale (en.<track>.ts, one per track) and its Arabic file beside it (ar.<track>.ts), and says
// per file how many keys Arabic has and which it lacks. A missing key is allowed: it reads the English
// until it is translated. The catalog test holds what Arabic has to English's keys and slots.
//
//   node apps/desktop/scripts/locale-missing.mjs            counts per file, then the missing keys
//   node apps/desktop/scripts/locale-missing.mjs --counts   counts only
//   node apps/desktop/scripts/locale-missing.mjs --stub     the missing entries, English beside each,
//                                                           ready to paste into ar.<track>.ts
//   node apps/desktop/scripts/locale-missing.mjs --json     the same as JSON
//   node apps/desktop/scripts/locale-missing.mjs --strict   exit 1 when anything is missing

import { readFileSync, readdirSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ts = require("typescript");

const dir = fileURLToPath(new URL("../src/lumen/locale/", import.meta.url));
const args = new Set(process.argv.slice(2));

/** The exported object literal's entries: key, and its English words (plain, or the forms joined). */
function entries(path) {
  const sf = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const out = [];
  const text = (e) => {
    if (ts.isStringLiteralLike(e)) return e.text;
    if (ts.isObjectLiteralExpression(e))
      return e.properties
        .filter(ts.isPropertyAssignment)
        .map((p) => `${p.name.getText(sf)}: ${text(p.initializer)}`)
        .join(" | ");
    return e.getText(sf);
  };
  const literal = (e) => {
    while (e && (ts.isSatisfiesExpression(e) || ts.isAsExpression(e) || ts.isParenthesizedExpression(e))) e = e.expression;
    return e && ts.isObjectLiteralExpression(e) ? e : null;
  };
  for (const st of sf.statements) {
    if (!ts.isVariableStatement(st)) continue;
    for (const d of st.declarationList.declarations) {
      const obj = literal(d.initializer);
      if (!obj) continue;
      for (const p of obj.properties) {
        if (!ts.isPropertyAssignment(p)) continue;
        const key = ts.isStringLiteralLike(p.name) ? p.name.text : p.name.getText(sf);
        out.push([key, text(p.initializer)]);
      }
    }
  }
  return out;
}

const tracks = readdirSync(dir)
  .map((f) => /^en\.([\w.-]+)\.ts$/.exec(f)?.[1])
  .filter(Boolean)
  .sort();

const report = tracks.map((track) => {
  const english = entries(join(dir, `en.${track}.ts`));
  const arPath = join(dir, `ar.${track}.ts`);
  const has = existsSync(arPath) ? new Set(entries(arPath).map(([k]) => k)) : null;
  const missing = english.filter(([k]) => !has?.has(k));
  return { track, file: `ar.${track}.ts`, exists: has !== null, english: english.length, arabic: english.length - missing.length, missing };
});

const total = report.reduce((n, r) => n + r.english, 0);
const lacking = report.reduce((n, r) => n + r.missing.length, 0);

if (args.has("--json")) {
  console.log(JSON.stringify({ total, missing: lacking, files: report.map((r) => ({ ...r, missing: r.missing.map(([k]) => k) })) }, null, 2));
} else if (args.has("--stub")) {
  for (const r of report.filter((r) => r.missing.length)) {
    console.log(`// ${r.file}${r.exists ? "" : " (new file: copy the header and format of ar.shell.ts)"}: ${r.missing.length} to translate`);
    for (const [k, en] of r.missing) console.log(`  // ${JSON.stringify(k)}: ${JSON.stringify(en)}`);
    console.log("");
  }
} else {
  console.log(`Arabic has ${total - lacking} of ${total} keys; ${lacking} read English until translated.`);
  const w = Math.max(...report.map((r) => r.track.length));
  for (const r of report)
    console.log(`  ${r.track.padEnd(w)}  ${String(r.arabic).padStart(4)} / ${String(r.english).padEnd(4)}${r.exists ? "" : `  (no ${r.file} yet)`}`);
  if (!args.has("--counts"))
    for (const r of report.filter((r) => r.missing.length)) {
      console.log(`\n${r.file}: ${r.missing.length} missing`);
      for (const [k] of r.missing) console.log(`  ${k}`);
    }
}

if (args.has("--strict") && lacking) process.exit(1);
