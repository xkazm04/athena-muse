// Publishes the files of her quick voice (src/athena/voice/manifest.py, _QUICK_VOICE) as a release of their own.
//
//   node scripts/release/voice.mjs <folder>             checks the folder's files against the pins, changes nothing
//   node scripts/release/voice.mjs <folder> --publish   and publishes them, then reads each back from its address
//   node scripts/release/voice.mjs --published          reads each back from its address, and nothing else
//
// The release is a prerelease named `voice-1`: a copy that looks for a newer Athena counts `vX.Y.Z` alone
// (src/athena/updates.py). A file is never replaced under its address: another voice is `voice-2`.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const REPO = "xkazm04/athena-muse";
const TAG = "voice-1";
const address = (name) => `https://github.com/${REPO}/releases/download/${TAG}/${name}`;
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

const NOTICE = `Athena's quick voice

A changed copy of Kokoro-82M (https://huggingface.co/hexgrad/Kokoro-82M), by hexgrad, licensed under the Apache License,
Version 2.0; the licence is in LICENSE.txt beside this file. Five of its voices are included: heart, bella, emma, george
and michael.

What was changed: the model's graph and its weights are separate files, and its large weights are stored as numbers of
8 bits. The files are read by Athena (https://github.com/${REPO}) and are not a program.
`;

function run(command, args) {
  const done = spawnSync(command, args, { cwd: ROOT, encoding: "utf8" });
  if (done.status !== 0) throw new Error(`${command} ${args.slice(0, 3).join(" ")}: ${(done.stderr || String(done.error)).trim()}`);
  return done.stdout;
}

/** The pins, read from the code that checks the download. The runtime of the package has an address of its own. */
function pins() {
  const ask = `import json
from athena.voice import manifest as m
print(json.dumps([[d.keep[0], d.size, d.sha256] for d in m._QUICK_VOICE.downloads if d is not m._RUNTIME]))`;
  const found = JSON.parse(run("uv", ["run", "--no-sync", "python", "-c", ask]));
  if (!found.length) throw new Error("the manifest names no files of the quick voice");
  return found.map(([name, size, hash]) => ({ name, size, hash }));
}

function differs(pin, bytes) {
  if (bytes.length !== pin.size) return `${pin.name}: ${bytes.length} bytes, ${pin.size} pinned`;
  return sha256(bytes) === pin.hash ? null : `${pin.name}: another file than the pinned one`;
}

async function readBack(all) {
  const wrong = await Promise.all(
    all.map(async (pin) => {
      const answer = await fetch(address(pin.name));
      if (!answer.ok) return `${pin.name}: ${answer.status} from ${address(pin.name)}`;
      return differs(pin, Buffer.from(await answer.arrayBuffer()));
    }),
  );
  return wrong.filter(Boolean);
}

function publish(folder, all) {
  const extra = mkdtempSync(join(tmpdir(), "athena-voice-"));
  try {
    writeFileSync(join(extra, "NOTICE.txt"), NOTICE);
    copyFileSync(join(ROOT, "LICENSE"), join(extra, "LICENSE.txt")); // the Apache License 2.0, the same text
    const files = [...all.map((p) => join(folder, p.name)), join(extra, "NOTICE.txt"), join(extra, "LICENSE.txt")];
    const title = "Files of her quick voice";
    const words = "Not a version of Athena. The app downloads these files itself, after you say yes.\n\n" + NOTICE;
    run("gh", ["release", "create", TAG, ...files, "-R", REPO, "--prerelease", "--latest=false", "-t", title, "-n", words]);
  } finally {
    rmSync(extra, { recursive: true, force: true });
  }
}

const args = process.argv.slice(2);
const folder = args.find((a) => !a.startsWith("--"));
const unknown = args.filter((a) => a.startsWith("--") && !["--publish", "--published"].includes(a));
if (unknown.length || (!folder && !args.includes("--published"))) {
  console.error(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(0, 9).join("\n"));
  process.exit(2);
}
const all = pins();
let wrong = folder ? all.map((p) => differs(p, readFileSync(join(resolve(folder), p.name)))).filter(Boolean) : [];
if (!wrong.length && folder) console.log(`${all.length} files are the pinned ones`);
if (!wrong.length && args.includes("--publish")) publish(resolve(folder), all);
if (!wrong.length && (args.includes("--publish") || args.includes("--published"))) {
  wrong = await readBack(all);
  if (!wrong.length) console.log(`${all.length} files answer at ${address("")} with the pinned bytes`);
}
if (wrong.length) {
  console.error(wrong.join("\n"));
  process.exit(1);
}
