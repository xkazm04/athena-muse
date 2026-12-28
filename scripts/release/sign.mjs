// The one place where a file of a release is signed.
//
// With no certificate configured nothing is signed, and the build record says "unsigned". With ATHENA_SIGN_COMMAND, a
// command line in which %1 stands for the file, every program that has no valid signature of its own is signed, and
// each is then asked of Windows (Get-AuthenticodeSignature): a command that ends well and signed nothing fails.
//
//   node scripts/release/sign.mjs <file>...   what Tauri's bundler calls for the uninstaller and the installer

import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const command = () => (process.env.ATHENA_SIGN_COMMAND ?? "").trim();
export const configured = () => command() !== "";

/** What Windows says of each file's signature: "Valid", "NotSigned", "HashMismatch" and so on. */
export function signatures(files) {
  if (!files.length) return [];
  const env = { ...process.env };
  delete env.PSModulePath; // a newer PowerShell's folders, when one started us, keep this one from finding its own
  const script = "[Console]::InputEncoding = [Text.UTF8Encoding]::new($false); $f = [Console]::In.ReadToEnd() | ConvertFrom-Json; foreach ($p in $f) { [string](Get-AuthenticodeSignature -LiteralPath $p).Status }";
  const done = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], { input: JSON.stringify(files), encoding: "utf8", env, windowsHide: true });
  const said = (done.stdout ?? "").split(/\r?\n/).filter(Boolean);
  if (done.status !== 0 || said.length !== files.length) throw new Error(`the signatures could not be read: ${done.error?.message ?? done.stderr}`);
  return said;
}

/** Signs what needs it among `files`; says whether they are signed now. */
export function sign(files) {
  if (!configured()) return { signed: false, by_us: 0, already: 0 };
  const line = command();
  if (!line.includes("%1")) throw new Error("ATHENA_SIGN_COMMAND names no %1, so it would never be told which file to sign");
  const before = signatures(files);
  const bare = files.filter((_, i) => before[i] !== "Valid");
  for (const file of bare) {
    const done = spawnSync(line.replaceAll(/"?%1"?/g, () => `"${file}"`), { shell: true, encoding: "utf8", windowsHide: true });
    if (done.status !== 0) throw new Error(`signing ${file} ended with ${done.status}: ${done.stdout}${done.stderr}`);
  }
  const wrong = signatures(bare).flatMap((s, i) => (s === "Valid" ? [] : [`${bare[i]}: ${s}`]));
  if (wrong.length) throw new Error(`Windows does not take these as signed:\n${wrong.join("\n")}`);
  return { signed: true, by_us: bare.length, already: files.length - bare.length };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (!configured()) throw new Error("ATHENA_SIGN_COMMAND is not set");
    sign(process.argv.slice(2).map((f) => resolve(f)));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
