// Where something is, and only that part of it, so a long file is not read to find a few lines.
//
//   node scripts/where.mjs SpaceView          a type, function or constant: its text, what it is made of, who uses it
//   node scripts/where.mjs /spaces/{id}/since a route: its name, what answers it, what calls it
//   node scripts/where.mjs night work merge   words: the parts of the app that match, from context-map.json, with
//                                             their files, tests and feature pages
//   --lines 200                               more of a long definition (60 otherwise)
//   --files                                   every file of the first matching part, not only where it starts
//
// Exit 1 when nothing is found; it then names what is spelled nearly like it.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const GENERATED = "apps/desktop/src/lib/contract.ts";
const isTest = (f) => /^tests\/|\.test\.tsx?$/.test(f);

const cache = new Map();
const read = (file) => {
  if (!cache.has(file)) cache.set(file, readFileSync(join(ROOT, file), "utf8").split(/\r?\n/));
  return cache.get(file);
};

/** Every source file git knows or would add. */
function sources(kinds = /\.(py|tsx?|mjs|rs)$/) {
  const { stdout } = spawnSync("git", ["ls-files", "-co", "--exclude-standard", "src", "services", "tests", "scripts", "apps/desktop/src", "apps/desktop/src-tauri/src", "apps/desktop/scripts"], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26 });
  return [...new Set(stdout.split("\n"))].filter((f) => kinds.test(f));
}

/** What a line of `file` defines, if it starts a definition. */
export function defines(file, line) {
  const found = file.endsWith(".py")
    ? /^(\s*)(?:async\s+def|def|class)\s+(\w+)/.exec(line) ?? /^()([A-Za-z_]\w*)\s*(?::[^=]+)?=(?!=)/.exec(line) ?? /^()type\s+(\w+)/.exec(line)
    : file.endsWith(".rs")
      ? /^(\s*)(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?(?:fn|struct|enum|const|static|trait|type|mod)\s+(\w+)/.exec(line)
      : /^()(?:export\s+)?(?:default\s+)?(?:declare\s+)?(?:async\s+)?(?:function\*?|class|interface|type|enum|const|let)\s+(\w+)/.exec(line);
  return found ? { name: found[2], indent: found[1].length } : null;
}

/** The [first, last] line (from 0) of the definition that starts at `at`, its comments and decorators with it. */
export function extent(file, lines, at) {
  const indent = /^\s*/.exec(lines[at])[0].length;
  const above = file.endsWith(".py") ? /^\s*(#|@)/ : /^\s*(\/\/|\/\*|\*|@|#\[)/;
  let first = at;
  while (first > 0 && above.test(lines[first - 1])) first--;
  let open = 0;
  let last = at;
  for (let i = at; i < lines.length; i++) {
    const code = lines[i].replace(/(["'`])(?:\\.|(?!\1).)*\1/g, "").replace(file.endsWith(".py") ? /#.*/ : /\/\/.*/, "");
    if (i > at && lines[i].trim() && open <= 0) {
      const deeper = /^\s*/.exec(lines[i])[0].length > indent;
      if (!deeper && !/^\s*[)\]}|&?:.]/.test(lines[i])) break;
    }
    open += (code.match(/[([{]/g) ?? []).length - (code.match(/[)\]}]/g) ?? []).length;
    if (lines[i].trim()) last = i;
  }
  return [first, last];
}

const kin = (file) => (/\.(tsx?|mjs)$/.test(file) ? "ts" : file.split(".").pop());

/** `text` without its comments and its words in quotes. */
function code(file, text) {
  return file.endsWith(".py")
    ? text.replace(/"""[\s\S]*?"""|"(?:\\.|[^"\\\n])*"|#.*/g, "")
    : text.replace(/\/\*[\s\S]*?\*\/|\/\/.*|"(?:\\.|[^"\\\n])*"/g, "");
}

function index(files) {
  const by = new Map();
  for (const file of files)
    read(file).forEach((line, at) => {
      const d = defines(file, line);
      if (d) by.set(d.name, [...(by.get(d.name) ?? []), { file, at }]);
    });
  return by;
}

/** Product code first, then scripts, then tests, and the generated twin after what it is generated from. */
const far = (file) => (isTest(file) ? 2 : /(^|\/)scripts\//.test(file) ? 1 : 0);
const order = (a, b) => far(a.file) - far(b.file) || Number(a.file === GENERATED) - Number(b.file === GENERATED) || a.file.localeCompare(b.file);

function users(files, name) {
  const word = new RegExp(`(?<![\\w$])${name}(?![\\w$])`);
  return files.filter((f) => f !== GENERATED && read(f).some((l) => word.test(l)));
}

function showName(name, files, by, max) {
  const all = [...by.get(name)].sort(order);
  const shown = all.filter((d) => d.file !== GENERATED && !isTest(d.file));
  const own = shown.length ? shown : all;
  for (const { file, at } of own.slice(0, 3)) {
    const lines = read(file);
    const [first, last] = extent(file, lines, at);
    const end = Math.min(last, first + max - 1);
    console.log(`${file}:${at + 1}`);
    console.log(lines.slice(first, end + 1).join("\n"));
    if (end < last) console.log(`… ${last - end} more lines, to ${file}:${last + 1}`);
    const made = [...new Set(code(file, lines.slice(at, last + 1).join("\n")).match(/\b[A-Z]\w+\b/g) ?? [])].filter((n) => n !== name && by.has(n));
    const parts = made.map((n) => [n, [...by.get(n)].sort(order).find((d) => kin(d.file) === kin(file))]).filter(([, d]) => d && !isTest(d.file) && d.file !== GENERATED);
    if (parts.length) console.log("\nmade of:");
    for (const [n, d] of parts.slice(0, 20)) {
      const text = read(d.file)[d.at].trim();
      console.log(`  ${n}  ${d.file}:${d.at + 1}${/^class|\($|\{$/.test(text) || text.length > 110 ? "" : `  ${text}`}`);
    }
    console.log("");
  }
  if (own.length > 3) console.log(`and defined in ${own.slice(3).map((d) => `${d.file}:${d.at + 1}`).join(", ")}\n`);
  const twin = all.find((d) => d.file === GENERATED);
  if (twin && own[0].file !== GENERATED) console.log(`${GENERATED}:${twin.at + 1} is its twin, generated: change the Python side (scripts/contract_ts.py)`);
  const where = users(files, name).filter((f) => !own.some((d) => d.file === f));
  const product = where.filter((f) => !isTest(f));
  const tests = where.filter(isTest);
  const word = new RegExp(`(?<![\\w$])${name}(?![\\w$])`);
  const home = own.slice(0, 3).map((d) => read(d.file).filter((l) => word.test(l)).length - 1);
  if (home.some(Boolean)) console.log(`on ${home.join(" and ")} more lines of its own file`);
  console.log(`named in ${product.length} other files${product.length ? `: ${some(product, 12)}` : ""}`);
  console.log(`named in ${tests.length} test files${tests.length ? `: ${some(tests, 8)}` : ""}`);
}

const some = (list, n) => list.slice(0, n).join(", ") + (list.length > n ? ` and ${list.length - n} more` : "");

function showRoute(path, files) {
  const shape = (p) => p.replace(/\{\w+\}/g, "{}").replace(/\/$/, "");
  const routes = "src/athena/contracts/routes.py";
  const found = read(routes).flatMap((l, at) => {
    const m = /^\s*"(\w+)":\s*"([^"]+)"/.exec(l);
    return m && shape(m[2]) === shape(path) ? [{ name: m[1], path: m[2], at }] : [];
  });
  if (!found.length) return false;
  for (const r of found) {
    console.log(`${r.path} is ROUTES["${r.name}"], ${routes}:${r.at + 1}`);
    const names = new RegExp(`ROUTES(?:\\.${r.name}\\b|\\["${r.name}"\\])`);
    for (const f of files.filter((x) => x !== GENERATED && !isTest(x)))
      read(f).forEach((l, at) => {
        if (names.test(l)) console.log(`  ${f}:${at + 1}  ${l.trim().slice(0, 150)}`);
      });
    const tests = files.filter((f) => isTest(f) && read(f).some((l) => names.test(l)));
    if (tests.length) console.log(`  tests: ${some(tests, 8)}`);
  }
  return true;
}

const SMALL = new Set("and another for from her how into its not one that the their then this what when where which while who with".split(" "));
const wordsOf = (text) => text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !SMALL.has(w));
/** The same word, or its plural or another ending: `routine` and `routines`, not `work` and `workspace`. */
const same = (a, b) => a === b || (Math.min(a.length, b.length) > 3 && Math.abs(a.length - b.length) < 4 && (a.startsWith(b) || b.startsWith(a)));

/**
 * The parts of the app that meet `words`, best first, as [score, part]. A part's name and keywords count most, its
 * description less, its files' names least; a word that many parts have counts for less than one that few have.
 */
export function rank(words, contexts) {
  const met = contexts.map((c) => {
    const lists = [[wordsOf(c.id), 5], [c.keywords.flatMap(wordsOf), 4], [wordsOf(c.description), 2], [c.file_paths.flatMap((f) => wordsOf(f.split("/").pop())), 1]];
    return words.map((w) => lists.reduce((sum, [list, weight]) => sum + (list.some((x) => same(x, w)) ? weight : 0), 0));
  });
  const having = words.map((_, i) => met.filter((m) => m[i] > 0).length);
  return contexts
    .map((c, at) => [met[at].reduce((sum, n, i) => sum + (n ? n / having[i] : 0), 0), c])
    .filter(([n]) => n > 0)
    .sort((a, b) => b[0] - a[0]);
}

function showWords(words, everyFile) {
  const map = JSON.parse(readFileSync(join(ROOT, "context-map.json"), "utf8"));
  const ranked = rank(words, map.contexts);
  // a word the map does not have is looked for in the code itself
  const unknown = words.filter((w) => !rank([w], map.contexts).length);
  let found = ranked.length > 0;
  if (unknown.length) {
    const files = sources(/\.(py|tsx?|mjs|rs|css)$/).filter((f) => !isTest(f) && f !== GENERATED);
    for (const w of unknown) {
      const at = files.map((f) => [read(f).filter((l) => l.toLowerCase().includes(w)).length, f]).filter(([n]) => n).sort((a, b) => b[0] - a[0]);
      if (at.length) console.log(`"${w}" is in the code: ${some(at.map(([n, f]) => `${f} (${n} lines)`), 5)}\n`);
      found ||= at.length > 0;
    }
  }
  if (!ranked.length) return found;
  const pages = readFileSync(join(ROOT, "docs/features/README.md"), "utf8").split("\n").flatMap((l) => {
    const m = /^- \[([^\]]+)\]\(([^)]+)\) - (.*)/.exec(l);
    return m ? [{ page: `docs/features/${m[2]}`, title: wordsOf(m[1]), text: wordsOf(m[3]) }] : [];
  });
  for (const [i, [, c]] of ranked.slice(0, 3).entries()) {
    const product = c.file_paths.filter((f) => !isTest(f));
    const tests = c.file_paths.filter(isTest);
    console.log(`${c.id}: ${c.description}`);
    console.log(`  starts at: ${c.entry_points.join(", ")}`);
    if (c.api_surface) console.log(`  routes: ${c.api_surface}`);
    const all = everyFile && i === 0;
    console.log(`  ${product.length} files: ${all ? product.join(", ") : some(product, 14)}`);
    console.log(`  ${tests.length} test files: ${all ? tests.join(", ") : some(tests, 8)}\n`);
  }
  if (ranked.length > 3) console.log(`also: ${ranked.slice(3, 8).map(([, c]) => c.id).join(", ")}`);
  const about = pages.map((p) => [words.reduce((s, w) => s + (p.title.some((t) => same(t, w)) ? 5 : 0) + (p.text.some((t) => same(t, w)) ? 1 : 0), 0), p.page]).filter(([s]) => s > 0).sort((a, b) => b[0] - a[0]);
  if (about.length) console.log(`feature pages: ${about.slice(0, 3).map(([, p]) => p).join(", ")}`);
  return true;
}

function main() {
  const { values: v, positionals: asked } = parseArgs({ allowPositionals: true, options: { lines: { type: "string", default: "60" }, files: { type: "boolean" } } });
  if (!asked.length) throw new Error("name a type, a function, a route or a few words");
  const files = sources();
  // Git Bash turns an argument that starts with / into a Windows path: `spaces/{id}/since` works as well
  const text = asked.join(" ").trim();
  if (asked.length === 1 && text.includes("/")) {
    const path = `/${text.replace(/^.*?\/Git\//i, "").replace(/^\/+/, "")}`;
    if (showRoute(path, files)) return 0;
    console.log(`no route ${path}`);
    return 1;
  }
  const by = index(files);
  if (asked.length === 1 && by.has(text)) {
    showName(text, files, by, Number(v.lines));
    return 0;
  }
  const near = asked.length === 1 ? [...by.keys()].filter((n) => n.toLowerCase().includes(text.toLowerCase())) : [];
  const found = showWords(wordsOf(text), v.files);
  if (near.length) console.log(`names with it: ${some(near.sort((a, b) => a.length - b.length), 15)}`);
  if (!found && !near.length) console.log(`nothing called ${text}, and no part of the app matches it`);
  return found || near.length ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main();
  } catch (e) {
    console.error(e.message ?? String(e));
    process.exitCode = 2;
  }
}
