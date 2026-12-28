// The Python an installed Athena brings: a pinned CPython, the locked wheels for the processor it is built for,
// Athena's own wheel, without what the service cannot reach, already compiled.
//
// Everything is chosen for the cell and never for this computer: an x64 runtime is staged on an ARM computer and the
// other way round. What runs here (uv, the compiler of the bytecode) is this computer's own.

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { CELLS, PINS, RELEASE, ROOT, TAR, fetched, filesIn, hostArch, run } from "./cells.mjs";

/** What the service cannot reach, by its place in the runtime: Tk and what only draws with it, the installers of
 *  packages, the headers, and CPython's own tests. */
const TRIMMED = [
  /^(include|libs|tcl|Scripts)\//,
  /^(BUILD|pythonw\.exe)$/,
  /^Lib\/(tkinter|idlelib|turtledemo|ensurepip|venv|test|lib2to3|msilib)\//,
  /^Lib\/(turtle\.py|EXTERNALLY-MANAGED)$/,
  /^Lib\/site-packages\//, // pip: what Athena needs is put there afterwards
  /^DLLs\/(_tkinter\.pyd|t(cl|k)\d+t\.dll|zlib1\.dll|_msi\.pyd|_ctypes_test\.pyd|_test\w*\.pyd)$/,
  /(^|\/)__pycache__\//,
];
/** What CPython's own archive has for the wrong processor. Its ARM64 one of 2026-10-13 brings Microsoft's x64
 *  vcruntime140_1.dll, which only x64 programs ever ask for: nothing in the ARM64 runtime names it. */
const MISLAID = { arm64: ["vcruntime140_1.dll"], x64: [] };
/** The modules that went with it. A package that imports one would find it missing on the person's computer only. */
const GONE = ["tkinter", "_tkinter", "idlelib", "turtle", "turtledemo", "ensurepip", "venv", "lib2to3", "test", "pip", "_msi", "msilib"];
const IMPORTS_GONE = new RegExp(`^\\s*(?:import|from)\\s+(${GONE.join("|")})(?=[\\s.,]|$)`, "m");

/** What uv notes about how a package came here: the time, or a folder of this computer. */
const NOTES = /\.dist-info\/(direct_url\.json|uv_cache\.json|uv_build\.json|REQUESTED)$/;

/** Longest place inside the runtime. Windows' own limit is 260 for the whole path, and the install folder of a long
 *  user name (`C:\Users\<20 letters>\AppData\Local\Athena\runtime\`) takes 56 of them. */
const LONGEST = 200;

async function python(arch, into) {
  const pin = PINS.python[arch];
  const archive = await fetched(pin.url, pin.sha256);
  rmSync(into, { recursive: true, force: true });
  mkdirSync(into, { recursive: true });
  run(TAR, ["-xf", archive, "-C", into, "--strip-components=1"]);
}

/** This computer's own copy of the same CPython, which compiles for every cell: bytecode is the same everywhere. */
async function compiler() {
  const arch = hostArch();
  const dir = join(RELEASE, "cache", `python-${PINS.python[arch].sha256.slice(0, 16)}`);
  const exe = join(dir, "python.exe");
  if (!existsSync(exe)) {
    const fresh = `${dir}.${process.pid}`;
    await python(arch, fresh);
    try {
      renameSync(fresh, dir);
    } catch {
      rmSync(fresh, { recursive: true, force: true }); // the other cell's build was first
    }
  }
  return exe;
}

/** The dependencies as the lock has them, and Athena's own wheel, put into `site`. */
function packages(cell, stage, site) {
  const work = join(stage, "wheels");
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  const wanted = join(work, "requirements.txt");
  run("uv", ["export", "--frozen", "--no-dev", "--no-emit-project", "--format", "requirements-txt", "--output-file", wanted, "--quiet"]);
  run("uv", ["build", "--wheel", "--quiet", "--build-constraints", join(ROOT, "scripts", "release", "build-constraints.txt"), "--require-hashes", "--out-dir", work]);
  const own = readdirSync(work).filter((f) => f.endsWith(".whl"));
  if (own.length !== 1) throw new Error(`Athena's own wheel: ${own.length} were built`);
  const into = ["pip", "install", "--quiet", "--target", site, "--python-platform", cell.triple, "--python-version", "3.12", "--only-binary", ":all:", "--no-deps", "--link-mode", "copy", "--no-config"];
  run("uv", [...into, "--require-hashes", "--requirement", wanted]);
  run("uv", [...into, join(work, own[0])]);
  // the programs made for the packages' commands: each holds a path of this computer, and nothing calls them
  for (const dir of ["bin", "Scripts"]) rmSync(join(site, dir), { recursive: true, force: true });
  for (const f of filesIn(site)) {
    if (NOTES.test(f) || f === ".lock") rmSync(join(site, f));
    else if (f.endsWith(".dist-info/RECORD")) {
      const kept = readFileSync(join(site, f), "utf8").split(/\r?\n/).filter((l) => l && !/^"?\.\.\//.test(l) && !/^(bin|Scripts)\//.test(l) && !NOTES.test(l.split(",")[0]));
      writeFileSync(join(site, f), `${kept.sort().join("\n")}\n`);
    }
  }
}

/** Each package's wheel, by its own tag: for this cell's processor, or for any. */
export function foreignWheels(site, cell) {
  return filesIn(site)
    .filter((f) => f.endsWith(".dist-info/WHEEL"))
    .flatMap((f) => {
      const tags = [...readFileSync(join(site, f), "utf8").matchAll(/^Tag: (\S+)$/gm)].map((m) => m[1].split("-").at(-1));
      return tags.length && tags.every((t) => t === "any" || t === cell.wheels) ? [] : [`${f} is for ${tags.join(", ") || "nothing it names"}`];
    });
}

/** The files under `site` that import what was taken out. */
export const missingModules = (site) =>
  filesIn(site).filter((f) => f.endsWith(".py")).flatMap((f) => {
    const found = IMPORTS_GONE.exec(readFileSync(join(site, f), "utf8"));
    return found ? [`${f} imports ${found[1]}, which the runtime leaves out`] : [];
  });

/** The programs that name one of `libraries`, which are not there. */
export const asking = (runtime, libraries) =>
  filesIn(runtime).filter((f) => /\.(exe|dll|pyd)$/i.test(f)).flatMap((f) => {
    const text = readFileSync(join(runtime, f)).toString("latin1").toLowerCase();
    return libraries.filter((l) => text.includes(l)).map((l) => `${f} asks for ${l}, which was left out`);
  });

/** Stages the runtime of `arch` and gives its folder. */
export async function stageRuntime(arch) {
  const cell = CELLS[arch];
  const stage = join(RELEASE, "stage", arch);
  const runtime = join(stage, "runtime");
  await python(arch, runtime);
  for (const f of filesIn(runtime)) if (MISLAID[arch].includes(f) || TRIMMED.some((t) => t.test(f))) rmSync(join(runtime, f));
  const site = join(runtime, "Lib", "site-packages");
  packages(cell, stage, site);
  const wrong = [...foreignWheels(site, cell), ...missingModules(site), ...asking(runtime, MISLAID[arch])];

  // The bytecode says nothing about the time or the folder it was made in, and is trusted as it is: an install folder
  // is never written to (`python -B`), and a source that is newer than its bytecode by a clock's slip changes nothing.
  // One process and a fixed seed, so the same sources give the same bytes.
  run(await compiler(), ["-B", "-m", "compileall", "-q", "-f", "--invalidation-mode", "unchecked-hash", "-s", runtime, join(runtime, "Lib")], { env: { ...process.env, PYTHONHASHSEED: "0", PYTHONHOME: "", PYTHONPATH: "" } });
  removeEmpty(runtime);

  const files = filesIn(runtime);
  for (const f of files) if (f.length > LONGEST) wrong.push(`${f} is ${f.length} letters long, and Windows would not take it in a longer folder`);
  const bare = files.filter((f) => f.startsWith("Lib/") && f.endsWith(".py") && !existsSync(join(runtime, compiledName(f))));
  for (const f of bare) wrong.push(`${f} was not compiled, so it would be read anew at every start`);
  if (wrong.length) throw new Error(`the runtime for ${arch} is not whole:\n${wrong.join("\n")}`);
  return runtime;
}

const compiledName = (py) => py.replace(/([^/]+)\.py$/, (_, name) => `__pycache__/${name}.cpython-312.pyc`);

function removeEmpty(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) if (e.isDirectory()) removeEmpty(join(dir, e.name));
  if (!readdirSync(dir).length && basename(dir) !== "runtime") rmSync(dir, { recursive: true });
}
