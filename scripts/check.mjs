// Docs gate: every relative markdown link resolves, no text file names a path on someone's machine, and every file
// that declares Athena's version declares the same one (scripts/release/version.mjs).
// It reads what git tracks or would add, so ignored folders and other checkouts are left alone.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, extname, resolve } from "node:path";
import { differing } from "./release/version.mjs";

/** A folder whose pages quote another project's links. */
const QUOTED = /(^|\/)reference\//;
/** A home folder on Windows (also as Git Bash and source code write it), macOS or Linux. The case and the
 *  character before it matter: `/v1/users/me` is an address and `src/home/view.tsx` is a file. */
const MACHINE = /\b[A-Za-z]:[\\/]{1,2}Users[\\/]{1,2}[\w.-]+|(?<![\w.}~-])(\/[a-z])?\/Users\/[\w.-]+|(?<![\w.}~-])\/home\/[a-z_][\w.-]*\//;

const listed = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { encoding: "utf8", maxBuffer: 1 << 26 });
// A deleted file is listed until it is committed, and another working copy inside this one as one folder ("x/").
const files = [...new Set(listed.split("\0"))].filter((f) => f && !f.endsWith("/") && existsSync(f));

const bad = [];
let pages = 0;
let texts = 0;
for (const f of files) {
  const bytes = readFileSync(f);
  if (bytes.includes(0)) continue; // not text
  const text = bytes.toString("utf8");
  texts++;
  text.split("\n").forEach((line, i) => {
    if (MACHINE.test(line)) bad.push(`${f}:${i + 1}: machine-absolute path`);
  });
  if (extname(f) !== ".md" || QUOTED.test(f)) continue;
  pages++;
  for (const m of text.matchAll(/\]\(([^)#\s]+)(#[^)]*)?\)/g)) {
    const t = m[1];
    if (/^[a-z]+:/i.test(t)) continue;
    if (!existsSync(resolve(dirname(f), t))) bad.push(`${f}: broken link ${t}`);
  }
}
// a repository that is not this one (the gate's own tests) has no version to hold together
if (existsSync("apps/desktop/src-tauri/tauri.conf.json")) bad.push(...differing(process.cwd()));
console.log(`${pages} markdown files and ${texts} text files checked`);
if (bad.length) {
  console.error(bad.join("\n"));
  process.exit(1);
}
console.log("docs gate green");
