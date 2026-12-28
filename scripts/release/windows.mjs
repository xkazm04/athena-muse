// What the acceptance ladder asks of Windows: who runs, who answers at a port, what is installed.

import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { IDENTITY, PROGRAM } from "./cells.mjs";

const SYSTEM = join(process.env.SystemRoot ?? "C:\\Windows", "System32");
export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** A program of Windows' own by its name, or another by its full path; its exit code and what it said. */
export function system(name, args, options = {}) {
  const done = spawnSync(resolve(SYSTEM, name), args, { encoding: "utf8", windowsHide: true, ...options });
  if (done.error) throw new Error(`${name} did not start: ${done.error.message}`);
  return { code: done.status, out: `${done.stdout ?? ""}${done.stderr ?? ""}` };
}

/** The value of a PowerShell expression. */
function asked(expression) {
  const env = { ...process.env };
  delete env.PSModulePath; // a newer PowerShell's folders keep this one from finding its own
  const script = `$ErrorActionPreference = 'Stop'; [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false); ConvertTo-Json -Compress -Depth 4 -InputObject (${expression})`;
  const said = system("WindowsPowerShell\\v1.0\\powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { env, maxBuffer: 1 << 26 });
  if (said.code !== 0) throw new Error(`Windows did not answer: ${said.out.slice(0, 600)}`);
  return JSON.parse(said.out);
}

const under = (path, folder) => (path ?? "").toLowerCase().startsWith(`${folder.toLowerCase()}\\`);

/** Every process whose program lies under `folder`. */
export const runningFrom = (folder) =>
  asked("@(Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, ExecutablePath)")
    .filter((p) => under(p.ExecutablePath, folder))
    .map((p) => ({ pid: p.ProcessId, parent: p.ParentProcessId, path: p.ExecutablePath }));

/** The title of the window a process shows, or null when it shows none. */
export const windowOf = (pid) => asked(`@(Get-Process -Id ${Number(pid)} -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | ForEach-Object { $_.MainWindowTitle })`)[0] ?? null;

/** The process that listens at a loopback port. The columns are read, not the words, which follow Windows' language. */
export function listenerAt(port) {
  for (const line of system("netstat.exe", ["-ano", "-p", "TCP"]).out.split(/\r?\n/)) {
    const [, local, remote, ...rest] = line.trim().split(/\s+/);
    if (local === `127.0.0.1:${port}` && remote === "0.0.0.0:0") return Number(rest.at(-1));
  }
  return null;
}

export const TASK = `Athena\\Schedules ${IDENTITY}`;
export const hasTask = (name = TASK) => system("schtasks.exe", ["/Query", "/TN", name]).code === 0;

/** What an installed Athena leaves on a computer outside its own folder, each by its place, and whether it is there. */
export function traces() {
  const key = (path) => `(Get-ItemProperty -LiteralPath 'HKCU:\\Software\\${path}' -ErrorAction SilentlyContinue | Select-Object DisplayName, DisplayVersion, Publisher, InstallLocation, UninstallString)`;
  const there = (path) => `[string]$(if (Test-Path -LiteralPath (${path})) { ${path} })`;
  const folder = (name) => `[Environment]::GetFolderPath('${name}')`;
  const got = asked(
    `[ordered]@{ listed = @(${key(`Microsoft\\Windows\\CurrentVersion\\Uninstall\\${PROGRAM}`)}); remembered = ${there(`'HKCU:\\Software\\${PROGRAM}\\${PROGRAM}'`)}; ` +
      `menu = ${there(`${folder("Programs")} + '\\${PROGRAM}.lnk'`)}; desktop = ${there(`${folder("Desktop")} + '\\${PROGRAM}.lnk'`)}; usual = ${there(`${folder("LocalApplicationData")} + '\\${PROGRAM}'`)}; ` +
      `data = ${there(`${folder("ApplicationData")} + '\\${IDENTITY}'`)}; profile = ${there(`${folder("LocalApplicationData")} + '\\${IDENTITY}'`)} }`,
  );
  return { ...got, listed: got.listed[0] ?? null, task: hasTask() ? TASK : null };
}
/** The names of those that are there. */
export const found = (t) => Object.entries(t).filter(([, v]) => v).map(([k, v]) => `${k}: ${typeof v === "string" ? v : (v.InstallLocation ?? JSON.stringify(v))}`);
