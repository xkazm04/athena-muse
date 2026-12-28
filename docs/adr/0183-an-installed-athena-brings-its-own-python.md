# 0183 - An installed Athena brings its own Python, and an installer is accepted by using it

Status: accepted
Date: 2026-12-28

## Context

The shell started the service with `uv run` in the checkout it was built in, so a built app worked only beside one, and the
path of that computer was in the program. Athena is to be downloaded by people without git, uv or Python, on x64 and on
ARM64. The service needs a real Python: the reader of files is started by its path with `sys.executable -I`, and other apps
start the bridge as a module of it. A program frozen into one file breaks both.

## Decision

1. **A whole CPython lies in `runtime/` in the install folder**, with the locked wheels for the target processor and Athena's
   own. The shell starts `runtime/python.exe -I -B -m athena.server`.
2. **A checkout is a debug build's alone.** The path of the checkout and the call of `uv` are compiled under
   `debug_assertions`. A release build without its runtime says so (`why: runtime`) and looks for nothing else. Not
   `tauri::is_dev`: that is false for a debug build started without the dev server, which is still a developer's.
3. **An installed copy is another app**, `ai.athena.desktop`. The shell says who it is in `ATHENA_IDENTITY`, and what is kept
   outside the data folder is named by it: the Task Scheduler entry is `Athena\Schedules` for a development copy, as it always was, and
   `Athena\Schedules <identifier>` for any other. `ATHENA_PACKAGED=1` is said only with the bundled runtime.
4. **An upgrade never mixes two versions.** The installer ends what runs from its own folder, by the program's full path, and then
   renames `runtime/` in one step. Windows refuses that while a file in it is open, and then nothing has been changed. Tauri's
   template would lay the files over the old ones and, when silent, pass over the ones it cannot write.
   Ending a program ends what it started, and Windows makes a browser the child of the program that opened a page. So the window and
   the service open a page through a program that is gone a moment later: the person's browser is never hers to end.
5. **What was built is not what is accepted.** The build checks its parts: processor by header, no path of the building computer, a
   licence for each. The installer is accepted by a ladder that installs it, uses it, upgrades it and removes it. A rung that could
   not be tried is no pass, and an x64 installer climbed on an ARM64 computer is called verified-under-emulation.
6. **The same commit gives the same runtime.** Bytecode is compiled by one pinned CPython with a fixed seed and unchecked hashes, and
   uv's notes about where a package came from are taken out. The manifest of two builds can be compared.
7. **Unsigned, and said so.** One function signs, or the record says it did not.

## Rejected

- **PyInstaller, Nuitka or one file.** There would be no Python to give the reader and the bridge.
- **uv or Python fetched at the first start.** The first start would need a network and could fail in ways an installer cannot be
  tried for.
- **Files overwritten in place.** A module that a newer version no longer has would still be imported.
- **Windows' Restart Manager to end the window**, as Tauri's template does. It was seen to refuse an x64 window on an ARM64 computer
  (2026-12-28), which stopped the upgrade.

## Consequences

- An installer is about 90 MB, and 163 MB when unpacked. Updating CPython is this project's work, by a pin.
- An app that keeps the bridge open loses it when Athena is upgraded, until it is opened again.
- The bridge now starts with `-I` in place of `-P`: the person's own Python packages are kept out of it. Settings pasted before go on
  working.
- NSIS makes 32-bit programs: the installer and `uninstall.exe` are x86 on every computer.
