// THIRD-PARTY-NOTICES: every part of an installed Athena that others made, with its licence text, collected from what
// is really put in. A part with no text fails the build by its name.
//
// Where a package leaves its licence out, the text its makers publish lies in scripts/release/licences/<name>.txt; what
// lies in the repository itself is listed in scripts/release/vendored.json, and a font has its licence beside it.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { CELLS, PINS, ROOT, filesIn, readJson, run } from "./cells.mjs";

const HERE = join(ROOT, "scripts", "release");
const LICENCE = /^(licen[cs]e|copying|notice|unlicen[cs]e|copyright)/i;

/** What each program file of the runtime carries besides the package it is of. A file no line names is a part nobody
 *  looked at, and fails the build. */
const CPYTHON = "cpython";
const PACKAGE = "package";
const NATIVE = [
  [/^DLLs\/libcrypto-3.*\.dll$|^DLLs\/libssl-3.*\.dll$/, "openssl-3"],
  [/^DLLs\/libffi-8\.dll$/, "libffi"],
  [/^DLLs\/sqlite3\.dll$/, "sqlite"],
  [/^DLLs\/_bz2\.pyd$/, "bzip2"],
  [/^DLLs\/_lzma\.pyd$/, "liblzma"],
  [/^DLLs\/pyexpat\.pyd$/, "expat"],
  [/^DLLs\/_decimal\.pyd$/, "mpdecimal"],
  [/^python312\.dll$/, "zlib"],
  [/^Lib\/site-packages\/_cffi_backend\..*\.pyd$/, "libffi"],
  [/^Lib\/site-packages\/nacl\/_sodium\.pyd$/, "libsodium"],
  // its wheel brings the texts of everything in it
  [/^Lib\/site-packages\/pypdfium2_raw\/pdfium\.dll$/, PACKAGE],
  // Microsoft's own terms for these two stand in CPython's licence
  [/^vcruntime140(_1)?\.dll$/, CPYTHON],
  [/^python(3\.dll|\.exe)$/, CPYTHON],
  [/^DLLs\/(_asyncio|_ctypes|_elementtree|_hashlib|_multiprocessing|_overlapped|_queue|_socket|_sqlite3|_ssl|_uuid|_wmi|_zoneinfo|select|unicodedata|winsound)\.pyd$/, CPYTHON],
];

/** Types alone: they are gone before anything is built. */
const TYPES_ONLY = /^(@types\/|csstype$)/;

const textsIn = (dir, deep = false) =>
  existsSync(dir)
    ? (deep ? filesIn(dir) : readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile() && LICENCE.test(e.name)).map((e) => e.name)).map((f) => readFileSync(join(dir, f), "utf8"))
    : [];

/** The text kept here for a part that ships none. */
function kept(name) {
  const file = join(HERE, "licences", `${name.replaceAll("/", "-")}.txt`);
  return existsSync(file) ? [readFileSync(file, "utf8")] : [];
}

function cpython(runtime) {
  const parts = [{ name: "CPython", version: PINS.python.version, from: "https://www.python.org", licence: "Python-2.0", texts: [readFileSync(join(runtime, "LICENSE.txt"), "utf8"), ...kept("cpython")] }];
  const names = new Set();
  for (const f of filesIn(runtime)) {
    if (!/\.(exe|dll|pyd)$/i.test(f)) continue;
    const known = NATIVE.find(([file]) => file.test(f));
    if (!known) parts.push({ name: `${f} of the runtime`, texts: [] });
    else if (known[1] !== CPYTHON && known[1] !== PACKAGE) names.add(known[1]);
  }
  return [...parts, ...[...names].sort().map((name) => ({ name, from: "inside a program file of the runtime", texts: kept(name) }))];
}

const field = (metadata, name) => new RegExp(`^${name}: (.+)$`, "m").exec(metadata)?.[1].trim();

export function wheels(site) {
  return readdirSync(site)
    .filter((d) => d.endsWith(".dist-info") && !d.startsWith("athena-"))
    .sort()
    .map((d) => {
      const metadata = readFileSync(join(site, d, "METADATA"), "utf8").split(/\r?\n\r?\n/)[0];
      const name = field(metadata, "Name");
      const texts = [...textsIn(join(site, d)), ...textsIn(join(site, d, "licenses"), true)];
      const licence = field(metadata, "License-Expression") ?? field(metadata, "License");
      return { name, version: field(metadata, "Version"), from: `https://pypi.org/project/${name}/`, licence, texts: texts.length ? texts : kept(name) };
    });
}

/** The crates the program is linked from: not what only builds it, and no macro, which runs in the compiler. */
function crates(triple) {
  const meta = JSON.parse(run("cargo", ["metadata", "--locked", "--format-version", "1", "--filter-platform", triple, "--manifest-path", join(ROOT, "apps/desktop/src-tauri/Cargo.toml")]));
  const packages = new Map(meta.packages.map((p) => [p.id, p]));
  const nodes = new Map(meta.resolve.nodes.map((n) => [n.id, n]));
  const macro = (id) => packages.get(id).targets.some((t) => t.kind.includes("proc-macro"));
  const seen = new Set();
  const next = [meta.resolve.root];
  while (next.length) {
    const id = next.pop();
    if (seen.has(id) || macro(id)) continue;
    seen.add(id);
    next.push(...nodes.get(id).deps.filter((d) => d.dep_kinds.some((k) => k.kind === null)).map((d) => d.pkg));
  }
  seen.delete(meta.resolve.root);
  return [...seen].map((id) => {
    const p = packages.get(id);
    const texts = textsIn(dirname(p.manifest_path));
    return { name: p.name, version: p.version, from: p.repository ?? `https://crates.io/crates/${p.name}`, licence: p.license, texts: texts.length ? texts : kept(p.name) };
  });
}

function npm() {
  // through a shell: pnpm is a script on Windows; no argument holds a space
  const listed = JSON.parse(run("pnpm -C apps/desktop licenses list --prod --json", [], { shell: true }));
  return Object.values(listed).flat().filter((p) => !TYPES_ONLY.test(p.name)).map((p) => {
    const texts = textsIn(p.paths[0]);
    return { name: p.name, version: p.versions.join(", "), from: `https://www.npmjs.com/package/${p.name}`, licence: p.license, texts: texts.length ? texts : kept(p.name) };
  });
}

/** What lies in the repository and goes into the window or the service: fonts by the licence beside them, the rest
 *  by its line in vendored.json. */
export function vendored(root = ROOT, table = readJson(join(HERE, "vendored.json"))) {
  const parts = table.map((v) => {
    if (!existsSync(join(root, v.at))) throw new Error(`vendored.json names ${v.at}, which is not there`);
    return { ...v, texts: existsSync(join(root, v.text)) ? [readFileSync(join(root, v.text), "utf8")] : [] };
  });
  const fonts = new Map();
  for (const top of ["apps/desktop/src", "apps/desktop/public", "src/athena"]) {
    for (const f of filesIn(join(root, top))) {
      const place = `${top}/${f}`;
      if (/(^|\/)vendor\//.test(place) && !table.some((v) => place.startsWith(`${v.at}/`))) parts.push({ name: place, texts: [] });
      if (!/\.(woff2?|ttf|otf)$/.test(f)) continue;
      const dir = join(root, dirname(place));
      const licence = readdirSync(dir).filter((l) => l.endsWith("-LICENSE.txt") && basename(f).startsWith(`${l.slice(0, -"-LICENSE.txt".length)}-`)).sort((a, b) => b.length - a.length)[0];
      const name = licence ? `${licence.slice(0, -"-LICENSE.txt".length)} (font)` : place;
      fonts.set(name, { name, licence: "OFL-1.1", texts: licence ? [readFileSync(join(dir, licence), "utf8")] : [] });
    }
  }
  return [...parts, ...fonts.values()];
}

/** What the build itself links in or leaves in the install folder. */
const built = () => [
  { name: "The Rust standard library", from: "https://github.com/rust-lang/rust", licence: "MIT OR Apache-2.0", texts: kept("rust") },
  { name: "WebView2 Loader", from: "https://www.nuget.org/packages/Microsoft.Web.WebView2", licence: "BSD-3-Clause", texts: kept("webview2-loader") },
  { name: "NSIS (the installer and the uninstaller)", from: "https://nsis.sourceforge.io", licence: "Zlib and others", texts: kept("nsis") },
  { name: "nsis-tauri-utils (in both)", from: "https://github.com/tauri-apps/nsis-tauri-utils", licence: "MIT OR Apache-2.0", texts: kept("nsis-tauri-utils") },
];

/** The whole file from parts with their texts; a text many parts share stands once, under all of their names. */
export function compose(sections) {
  const bare = sections.flatMap(([, parts]) => parts.filter((p) => !p.texts.some((t) => t.trim())).map((p) => `${p.name}${p.version ? ` ${p.version}` : ""}`));
  if (bare.length) throw new Error(`no licence text for: ${bare.join(", ")}. Put it in scripts/release/licences/, or name what lies in the repository in vendored.json`);
  const texts = new Map();
  const index = [];
  for (const [title, parts] of sections) {
    index.push(`\n${title}\n`);
    for (const p of [...parts].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const called = `${p.name}${p.version ? ` ${p.version}` : ""}`;
      index.push(`  ${called}${p.licence ? `, ${p.licence.split("\n")[0].slice(0, 80)}` : ""}${p.from ? `, ${p.from}` : ""}`);
      for (const t of p.texts) {
        const text = t.replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").trim();
        if (text) texts.set(text, [...(texts.get(text) ?? []), called]);
      }
    }
  }
  const line = "=".repeat(100);
  const bodies = [...texts].map(([text, names]) => `${line}\n${[...new Set(names)].join(", ")}\n${line}\n\n${text}\n`);
  return `Athena is licensed under the Apache License, Version 2.0. It is made with the parts below, each under its own licence.\nThe text of every licence follows the list. The source of each part is at the address beside it.\n${index.join("\n")}\n\n\n${bodies.join("\n")}`;
}

export function notices(arch, runtime) {
  return compose([
    ["Python and what it brings", cpython(runtime)],
    ["Python packages", wheels(join(runtime, "Lib", "site-packages"))],
    ["Rust crates in the program", crates(CELLS[arch].triple)],
    ["Packages in the window", npm()],
    ["In Athena's own source", vendored()],
    ["The tools that built it", built()],
  ]);
}
