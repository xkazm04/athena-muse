// What the release scripts share: the two cells of the support matrix, where a build leaves its things, and how
// a program is run (docs/features/packaging.md, ADR 0175).

import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));
export const TAURI = join(ROOT, "apps", "desktop", "src-tauri");
/** Everything a build leaves is under here, and git ignores it. */
export const RELEASE = join(ROOT, "runs", "release");

/** The identifier of an installed Athena. The first public release fixes it for good. */
export const IDENTITY = "ai.athena.desktop";
/** The name of the program in the install folder, without `.exe`. */
export const PROGRAM = "Athena";

/** One cell for each processor: what its files are called by each tool, and the machine type its programs carry. */
export const CELLS = {
  x64: { arch: "x64", triple: "x86_64-pc-windows-msvc", machine: "x64", wheels: "win_amd64" },
  arm64: { arch: "arm64", triple: "aarch64-pc-windows-msvc", machine: "arm64", wheels: "win_arm64" },
};

/** The processor of this computer, whatever this Node was built for. */
export function hostArch() {
  const said = process.env.PROCESSOR_ARCHITEW6432 || process.env.PROCESSOR_ARCHITECTURE || "";
  // an x64 Node on an ARM computer is told AMD64; the processor's own name is not translated
  return /ARM/i.test(said) || /ARM/i.test(process.env.PROCESSOR_IDENTIFIER ?? "") ? "arm64" : "x64";
}

export const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
export const PINS = readJson(join(ROOT, "scripts", "release", "pins.json"));

/** The version every part declares (`version.mjs --check` holds them together). */
export const version = () => readJson(join(TAURI, "tauri.conf.json")).version;

/** What a build of `arch` at `v` is called: the installer, and beside it what was put in and how it was built. */
export function outputs(v, arch) {
  const name = `Athena-${v}-windows-${arch}`;
  const dir = join(RELEASE, v);
  return { dir, name, installer: join(dir, `${name}-setup.exe`), manifest: join(dir, `${name}.manifest.json`), record: join(dir, `${name}.build.json`) };
}

export const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");

/** Every file under `dir`, relative with `/`, sorted by code unit: the same on every computer. */
export function filesIn(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => !e.isDirectory())
    .map((e) => relative(dir, join(e.parentPath, e.name)).replaceAll("\\", "/"))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** Runs a program to its end; its whole output on failure. `out` gives its stdout back. */
export function run(cmd, args, options = {}) {
  const done = spawnSync(cmd, args, { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28, windowsHide: true, ...options });
  if (done.error) throw new Error(`${cmd} did not start: ${done.error.message}`);
  if (done.status !== 0) throw new Error(`${cmd} ${args.slice(0, 4).join(" ")} ended with ${done.status}\n${done.stdout ?? ""}${done.stderr ?? ""}`);
  return done.stdout;
}

/** The same without blocking, its output kept in `log`. */
export function runLogged(cmd, args, log, options = {}) {
  mkdirSync(dirname(log), { recursive: true });
  return new Promise((done, failed) => {
    const file = createWriteStream(log);
    const child = spawn(cmd, args, { cwd: ROOT, windowsHide: true, ...options });
    child.stdout.pipe(file, { end: false });
    child.stderr.pipe(file, { end: false });
    child.on("error", (e) => failed(new Error(`${cmd} did not start: ${e.message}`)));
    child.on("close", (code) =>
      file.end(() => {
        if (code === 0) return done();
        const tail = readFileSync(log, "utf8").trimEnd().split("\n").slice(-40).join("\n");
        failed(new Error(`${cmd} ${args.slice(0, 4).join(" ")} ended with ${code}; the whole of it is in ${log}\n${tail}`));
      }),
    );
  });
}

/** Windows' own tar: Git's, which may come first on the path, reads `C:` as another computer's name. */
export const TAR = join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe");

/** What an address answers. A line that breaks is tried again twice; an answer that says no is one. */
async function download(url) {
  for (let left = 2; ; left--) {
    try {
      const answer = await fetch(url, { headers: { "User-Agent": "athena-release" } });
      if (answer.status < 500 || !left) {
        if (!answer.ok) throw Object.assign(new Error(`${url} answered ${answer.status}`), { final: true });
        return Buffer.from(await answer.arrayBuffer());
      }
    } catch (e) {
      if (e.final) throw e;
      if (!left) throw new Error(`${url} could not be read: ${e.cause?.message ?? e.message}`);
    }
    await new Promise((done) => setTimeout(done, 3000));
  }
}

/** `url` in the cache, held to its hash each time it is used: what is there may be from another day. */
export async function fetched(url, hash) {
  const file = join(RELEASE, "cache", `${hash.slice(0, 16)}-${decodeURIComponent(url.split("/").at(-1))}`);
  if (!existsSync(file) || sha256(file) !== hash) {
    mkdirSync(dirname(file), { recursive: true });
    const part = `${file}.${process.pid}.part`;
    writeFileSync(part, await download(url));
    const got = sha256(part);
    if (got !== hash) throw new Error(`${url} is not what was pinned: ${got}, not ${hash}`);
    renameSync(part, file);
  }
  return file;
}

export const sizeOf = (file) => statSync(file).size;
export const megabytes = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`;
