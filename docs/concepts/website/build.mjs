// Puts the prototypes and what they show into one folder (runs/website), so that they run from any plain web server.
//   node docs/concepts/website/build.mjs                 builds
//   node docs/concepts/website/build.mjs --serve 8790    builds and serves; an edit shows after a reload
import { cpSync, createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../../..");
export const OUT = join(ROOT, "runs", "website");
const PARTS = ["index.html", "shared", "a", "a1", "a2", "a3", "b", "c"].filter((p) => existsSync(join(HERE, p)));
const put = (from, to) => cpSync(join(ROOT, from), join(OUT, "assets", to), { recursive: true });

/** Runs a plain script of the concepts and gives back what it left on `window`. */
function left(file) {
  const window = {};
  const box = vm.createContext({ window, W: (window.W = {}) });
  vm.runInContext(readFileSync(join(ROOT, file), "utf8"), box);
  return box.window;
}

/** Each being's many data files as three at most: what both her forms need, the night's and the day's. */
function beings() {
  const from = join(ROOT, "apps/desktop/public/athenas/beings");
  for (const name of readdirSync(from)) {
    const code = readFileSync(join(from, name, "being.js"), "utf8");
    const window = { AVATAR: {}, AVATAR_DATA: {} };
    vm.runInContext(code, vm.createContext({ window }));
    const def = window.AVATAR[name], to = join(OUT, "assets", "athenas", "beings", name), kept = {};
    mkdirSync(to, { recursive: true });
    for (const [part, files] of Object.entries({ both: def.data ?? [], night: def.only?.night ?? [], day: def.only?.day ?? [] })) {
      kept[part] = files.length ? [`${part}.js`] : [];
      if (files.length) writeFileSync(join(to, `${part}.js`), files.map((f) => readFileSync(join(from, name, f), "utf8")).join("\n;\n"));
    }
    const lists = `Object.assign(window.AVATAR.${name},{data:${JSON.stringify(kept.both)}${def.only ? `,only:${JSON.stringify({ night: kept.night, day: kept.day })}` : ""}});`;
    writeFileSync(join(to, "being.js"), `${code}\n;${lists}\n`);
  }
}

export function build() {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(join(OUT, "assets", "athenas"), { recursive: true });
  beings();
  put("apps/desktop/public/athenas/films", "athenas/films");
  for (const f of ["kit.js", "signal.js"]) put(`apps/desktop/public/athenas/${f}`, `athenas/${f}`);
  for (const f of ["host.js", "tracks.js"]) put(`docs/concepts/athenas/${f}`, `athenas/${f}`);
  put("apps/desktop/src/lumen/fonts", "fonts");
  cpSync(join(HERE, "pictures"), join(OUT, "assets", "pictures"), { recursive: true });

  const lines = {};
  for (const [, form, words] of readFileSync(join(ROOT, "apps/desktop/src/lumen/locale/en.meeting.ts"), "utf8").matchAll(/"meet\.line\.form\.(\w+)": "([^"]+)"/g)) lines[form] = words;
  const all = left("docs/concepts/athenas/results.js").RESULTS;
  const order = ["flock", "breath", "narrator", "stone", "sky", "glass", "eclipse", "frost", "ink", "battoulah", "first"];
  const forms = Object.fromEntries(order.map((n) => [n, { name: all[n].name, what: all[n].what, says: lines[n], day: all[n].facts.day?.[0]?.[1], top: all[n].top, base: all[n].base, mid: all[n].mid, face: all[n].face, tone: all[n].tone }]));
  writeFileSync(join(OUT, "assets", "forms.js"), `// The eleven, from docs/concepts/athenas/results.js and her own lines in the app.\nwindow.FORMS=${JSON.stringify(forms)};\n`);

  const paths = left("docs/concepts/next-gen-ui/golden/paths.js").W.golden.paths;
  const examples = paths.map((p) => ({ id: p.id, domain: p.domain, title: p.title, request: p.request, who: p.persona, questions: p.questions.map((q) => ({ q: q.q, why: q.why, because: q.because, kind: q.kind, rec: [q.rec].flat(), options: (q.options ?? []).map((o) => ({ v: o.v, label: o.label, adds: o.adds, drops: o.drops, required: o.required, ends: o.ends, locked: o.locked })) })), sources: p.blueprint.sources, tiles: p.blueprint.tiles, gates: p.gates, locks: p.locks, done: p.done }));
  writeFileSync(join(OUT, "assets", "examples.js"), `// 50 invented requests, from docs/concepts/next-gen-ui/golden/paths.js. People and figures are made up.\nwindow.EXAMPLES=${JSON.stringify(examples)};\n`);
  for (const p of PARTS) cpSync(join(HERE, p), join(OUT, p), { recursive: true });
}

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2", ".txt": "text/plain" };
export function serve(port) {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/\/$/, "/index.html").slice(1);
    const mine = PARTS.includes(path.split("/")[0]) ? join(HERE, path) : join(OUT, path); // pages straight from the source, so an edit shows
    if (!(mine.startsWith(HERE) || mine.startsWith(OUT)) || !existsSync(mine) || !statSync(mine).isFile()) return void res.writeHead(404).end();
    res.writeHead(200, { "content-type": TYPES[extname(mine)] ?? "application/octet-stream", "cache-control": "no-store" });
    createReadStream(mine).pipe(res);
  });
  return new Promise((ok, no) => server.once("error", no).listen(port, "127.0.0.1", () => ok(server)));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  build();
  const count = (d) => readdirSync(d, { withFileTypes: true }).reduce((n, e) => { const f = join(d, e.name); const [a, b] = e.isDirectory() ? count(f) : [1, statSync(f).size]; return [n[0] + a, n[1] + b]; }, [0, 0]);
  const [files, bytes] = count(OUT);
  console.log(`runs/website: ${files} files, ${(bytes / 1e6).toFixed(1)} MB`);
  const at = process.argv.indexOf("--serve");
  if (at > 0) { const port = Number(process.argv[at + 1] || 8790); await serve(port); console.log(`http://127.0.0.1:${port}/`); }
}
