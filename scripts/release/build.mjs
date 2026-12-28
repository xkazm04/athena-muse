// One command from the codebase to an installer for one processor (docs/features/packaging.md, ADR NEXT-wpa).
//
//   node scripts/release/build.mjs --arch x64|arm64
//
// It leaves three files in runs/release/<version>/: the installer, the manifest of the tree it puts on a computer
// (path, size, SHA-256, machine type) and the record of the build (commit, tools, times, signed or not). It publishes
// nothing. Both cells may be built side by side.

import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { CELLS, IDENTITY, PINS, PROGRAM, RELEASE, ROOT, TAURI, filesIn, megabytes, outputs, readJson, run, runLogged, sha256, sizeOf, version } from "./cells.mjs";
import { notices } from "./notices.mjs";
import { machineOf, machinesIn } from "./pe.mjs";
import { stageRuntime } from "./runtime.mjs";
import { configured, sign } from "./sign.mjs";
import { differing } from "./version.mjs";

/** The one program that is for another processor than its cell: NSIS makes 32-bit installers, for every Windows. */
export const STUB = { path: "uninstall.exe", machine: "x86", why: "made by the installer on the person's computer; NSIS knows no other kind" };

const DESKTOP = join(ROOT, "apps", "desktop");
const TAURI_CLI = join(DESKTOP, "node_modules", "@tauri-apps", "cli", "tauri.js");

/** The ways a path may stand in a program's bytes, in lower case. */
const spellings = (path) => {
  const back = path.replaceAll("/", "\\").toLowerCase();
  return [...new Set([back, back.replaceAll("\\", "/"), back.replaceAll("\\", "\\\\")])].flatMap((s) => [s, [...s].join("\0")]);
};

/** The files among `files` whose bytes hold one of `paths`, whatever its case and its slashes, in 8 or 16 bits. */
export function holding(files, paths) {
  const looked = paths.flatMap((p) => spellings(p).map((s) => Buffer.from(s, "latin1").toString("latin1")));
  return files.filter((f) => {
    const text = readFileSync(f).toString("latin1").toLowerCase();
    return looked.some((s) => text.includes(s));
  });
}

/** The tree as the installer lays it down, each file with what it is. */
function treeOf(runtime, machines, program, notice) {
  const entry = (path, file, machine) => ({ path, size: sizeOf(file), sha256: sha256(file), ...(machine ? { machine } : {}) });
  return [
    entry(`${PROGRAM}.exe`, program, machineOf(program)),
    entry("THIRD-PARTY-NOTICES.txt", notice),
    ...filesIn(runtime).map((f) => entry(`runtime/${f}`, join(runtime, f), machines[f])),
  ];
}

async function build(arch) {
  const cell = CELLS[arch];
  const v = version();
  const apart = differing(ROOT);
  if (apart.length) throw new Error(`the version is not one:\n${apart.join("\n")}\nnode scripts/release/version.mjs X.Y.Z writes it everywhere`);
  const out = outputs(v, arch);
  const stage = join(RELEASE, "stage", arch);
  const logs = join(RELEASE, "logs", arch);
  mkdirSync(stage, { recursive: true });
  mkdirSync(out.dir, { recursive: true });
  for (const f of [out.installer, out.manifest, out.record]) rmSync(f, { force: true }); // a build that fails leaves no older one in its place

  const seconds = {};
  const timed = async (name, work) => {
    const began = Date.now();
    const got = await work();
    seconds[name] = Math.round((Date.now() - began) / 100) / 10;
    console.log(`${arch}: ${name}, ${seconds[name]} s`);
    return got;
  };

  // Where the sources lie on this computer is nobody's business: the compiler writes these names instead.
  const cargoHome = process.env.CARGO_HOME ?? join(homedir(), ".cargo");
  const target = join(TAURI, "target", `release-${arch}`);
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(VITE_|TAURI_|ATHENA_(?!SIGN_COMMAND$))/i.test(k)));
  Object.assign(env, { CARGO_TARGET_DIR: target, CARGO_ENCODED_RUSTFLAGS: [`--remap-path-prefix=${cargoHome}=cargo`, `--remap-path-prefix=${ROOT}=athena`].join("\x1f") });
  const bin = join(target, cell.triple, "release");
  const program = join(bin, `${PROGRAM}.exe`);

  const overlay = join(TAURI, "tauri.release.conf.json");
  const compiling = join(stage, "compile.conf.json");
  const window = join(stage, "window");
  // Each cell has a window of its own to put in, so that two builds side by side never empty each other's.
  // Its folder is said from the crate: the program keeps its configuration, and with it these words.
  writeFileSync(compiling, JSON.stringify({ build: { beforeBuildCommand: "", frontendDist: relative(TAURI, window).replaceAll("\\", "/") } }));
  const tauri = (word, configs, more) => {
    const args = [TAURI_CLI, word, "--ci", "--target", cell.triple, ...[overlay, ...configs].flatMap((c) => ["--config", c]), ...more];
    return runLogged(process.execPath, args, join(logs, `tauri-${word}.log`), { cwd: DESKTOP, env });
  };

  const [runtime] = await Promise.all([
    timed("runtime", () => stageRuntime(arch)),
    (async () => {
      await timed("window", async () => {
        const vite = [join(DESKTOP, "node_modules", "vite", "bin", "vite.js"), "build", "--outDir", window, "--emptyOutDir"];
        const types = [join(DESKTOP, "node_modules", "typescript", "bin", "tsc"), "-b", "--noEmit"];
        await Promise.all([runLogged(process.execPath, vite, join(logs, "vite.log"), { cwd: DESKTOP, env }), runLogged(process.execPath, types, join(logs, "tsc.log"), { cwd: DESKTOP, env })]);
      });
      await timed("program", () => tauri("build", [compiling], ["--no-bundle", "--", "--locked"]));
    })(),
  ]);

  const wrong = [];
  if (machineOf(program) !== cell.machine) wrong.push(`${PROGRAM}.exe is for ${machineOf(program)}, not ${cell.machine}`);
  const { found: machines, wrong: foreign } = machinesIn(runtime, cell.machine);
  wrong.push(...foreign);
  for (const f of holding([program], [ROOT, homedir()])) wrong.push(`${f} holds a path of this computer`);
  for (const f of holding(filesIn(runtime).map((r) => join(runtime, r)), [ROOT])) wrong.push(`${f} holds the path of this checkout`);
  if (wrong.length) throw new Error(`what would be shipped is not right:\n${wrong.join("\n")}`);

  const notice = join(stage, "THIRD-PARTY-NOTICES.txt");
  writeFileSync(notice, notices(arch, runtime));

  // Cargo keeps the same file under a second name for the next build. A signature is written into a file, and must not
  // reach that one: a later build with nothing to sign with would ship it, and call itself unsigned.
  copyFileSync(program, `${program}.own`);
  renameSync(`${program}.own`, program);
  const programs = [program, ...Object.keys(machines).map((f) => join(runtime, f))];
  const signed = await timed("signing", async () => sign(programs));
  const tree = treeOf(runtime, machines, program, notice);

  const bundling = join(stage, "bundle.conf.json");
  const resources = { [`${runtime.replaceAll("\\", "/")}/`]: "runtime/", [notice.replaceAll("\\", "/")]: "THIRD-PARTY-NOTICES.txt" };
  const signCommand = { cmd: process.execPath, args: [join(ROOT, "scripts", "release", "sign.mjs"), "%1"] };
  writeFileSync(bundling, JSON.stringify({ bundle: { resources, ...(configured() ? { windows: { signCommand } } : {}) } }));
  // Nothing in the program is changed for the kind of installer: what was looked at above is what is put in.
  await timed("installer", () => tauri("bundle", [compiling, bundling], ["--bundles", "nsis", "--no-binary-patching", ...(configured() ? [] : ["--no-sign"])]));
  const made = join(bin, "bundle", "nsis", `Athena_${v}_${arch}-setup.exe`);
  if (!existsSync(made)) throw new Error(`the installer is not where it was expected: ${made}`);
  if (machineOf(made) !== STUB.machine) throw new Error(`the installer is for ${machineOf(made)}, and NSIS makes ${STUB.machine}`);
  sign([made]); // signed already when it can be; here it is made sure
  copyFileSync(made, out.installer);

  const git = (...a) => run("git", a).trim();
  const commit = git("rev-parse", "HEAD");
  const dirty = git("status", "--porcelain") !== "";
  const installer = { file: `${out.name}-setup.exe`, size: sizeOf(out.installer), sha256: sha256(out.installer) };
  writeFileSync(out.manifest, `${JSON.stringify({ version: v, arch, identity: IDENTITY, installer: installer.sha256, made_at_install: [STUB], files: tree }, null, 1)}\n`);
  const tools = {
    python: PINS.python.version,
    rust: run("rustc", ["--version"]).trim(),
    node: process.version,
    tauri: readJson(join(DESKTOP, "node_modules", "@tauri-apps", "cli", "package.json")).version,
    uv: run("uv", ["--version"]).trim().split(" (")[0],
  };
  const unpacked = tree.reduce((a, f) => a + f.size, 0);
  writeFileSync(out.record, `${JSON.stringify({ version: v, arch, commit, dirty, built_at: new Date().toISOString(), signed: signed.signed, installer, unpacked, files: tree.length, tools, seconds }, null, 1)}\n`);
  console.log(`${arch}: ${installer.file}, ${megabytes(installer.size)}, ${megabytes(unpacked)} unpacked in ${tree.length} files, ${signed.signed ? "signed" : "unsigned"}${dirty ? ", from a checkout with changes that are not committed" : ""}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { arch: { type: "string" } } });
  if (process.platform !== "win32" || !Object.hasOwn(CELLS, values.arch ?? "")) {
    console.error("node scripts/release/build.mjs --arch x64|arm64   (on Windows)");
    process.exit(2);
  }
  const began = Date.now();
  build(values.arch).then(
    () => console.log(`${values.arch}: built in ${((Date.now() - began) / 1000).toFixed(0)} s`),
    (e) => {
      console.error(`${values.arch}: ${e.message}`);
      process.exit(1);
    },
  );
}
