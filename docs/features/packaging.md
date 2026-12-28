# The Windows installers

One command makes an installer from the codebase, for x64 or for ARM64. What it installs needs no Python, git, uv or
checkout on the person's computer ([ADR 0183](../adr/0183-an-installed-athena-brings-its-own-python.md)).

```bash
node scripts/release/build.mjs --arch arm64          # or x64; both may run side by side
node scripts/release/accept.mjs runs/release/<version>/Athena-<version>-windows-arm64-setup.exe
```

The first leaves three files in `runs/release/<version>/`: the installer, the manifest of the tree it puts on a computer
(path, size, SHA-256, processor), and the record of the build (commit and whether the checkout had changes, the versions
of Python, Rust, Node, Tauri and uv, seconds, signed or not). The second installs it, uses it and removes it again, and
says what it found. Neither publishes anything.

## Support matrix

| | x64 | Windows 11, ARM64 |
| --- | --- | --- |
| Installer for x64 | verified-natively on Windows Server 2025 (GitHub's `windows-latest`), 2026-12-28; Windows 11 itself not tried | verified-under-emulation, 2026-12-28 |
| Installer for ARM64 | refuses with words, before anything is changed; tried 2026-12-28 with a stand-in installer made to believe it is there | verified-natively, 2026-12-28 |

An x64 installer works on an ARM64 computer, slower. The page a person downloads from should name both. Windows 10 is
not tried. Installers are unsigned, so Windows warns when one is opened, and the record says `"signed": false`.

## What a person gets

- Athena in `%LOCALAPPDATA%\Athena`, for this person only, without an administrator, in the Start menu and in Windows'
  list of apps. It is another app than a development copy: its identifier is `ai.athena.desktop`, so its data
  (`%APPDATA%\ai.athena.desktop`), its window's storage (`%LOCALAPPDATA%\ai.athena.desktop`) and its Task Scheduler entry
  are its own. Both may be on one computer.
- **An upgrade** is the newer installer opened over the older one. It ends Athena, her service and the bridges other apps
  keep open, takes the older runtime away whole and puts the newer one there. When another program holds a file of it
  open, it says so and changes nothing. What was pasted into Claude Desktop or ChatGPT goes on working, because the
  folder stays; the other app starts the bridge again when it is opened the next time. Installed anew into another
  folder, Athena has another path, and the settings are pasted once more.
- **A page Athena opens** (the download of a newer version, a sign-in) is in a browser that is not her child
  (`links.rs`, `in_browser.py`). The installer ends Athena with everything she started, and would otherwise end the browser
  and itself when it is started from there.
- **Removing it** takes the program, the shortcuts, the entry in the list of apps, and the Task Scheduler entry when it
  starts this copy. What the person has with Athena stays, unless they tick the uninstaller's own box to delete it.
- **When a part is missing** the starting screen says that something that came with the installer is not there and to
  install Athena again, in English and Arabic. An installed copy never looks for a checkout or for another Python.

## How it is made

- **The runtime** (`runtime.mjs`): CPython 3.12 from python-build-standalone, pinned by hash in `pins.json`; the wheels
  of `uv.lock` for the target processor, by hash, never built from source; Athena's own wheel, its build tools pinned in
  `build-constraints.txt`. Taken out: Tk, IDLE, pip and `ensurepip`, `venv`, headers, CPython's tests. A module that
  imports one of them fails the build. Everything is compiled ahead with hashes that are not checked again, and the service
  runs with `-I -B`, so nothing is written into the install folder. The same commit gives the same runtime, byte for byte.
- **The program** is built with the release overlay `tauri.release.conf.json`. A path of the computer that built it, in the
  program or in the runtime, fails the build.
- **The processor** of every exe, dll and pyd is read from its own header (`pe.mjs`). One that is for another processor, or
  cannot be read, fails the build. The one exception is NSIS' own 32-bit stub: the installer itself, and `uninstall.exe`.
- **THIRD-PARTY-NOTICES.txt** (`notices.mjs`) is collected from what is really put in: CPython and the libraries inside its
  files, every wheel, crate and npm package, fonts, voices and other things kept in the repository. A part with no
  licence text fails the build by name. A text its package leaves out goes into `scripts/release/licences/`.
- **The installer** is Tauri's own NSIS one with `src-tauri/windows/hooks.nsh`, which says at its top what it adds.
- **Signing** (`sign.mjs`) is one function. With nothing configured it signs nothing. With `ATHENA_SIGN_COMMAND`, a command line
  in which `%1` stands for the file, every program without a valid signature is signed, then the uninstaller and the
  installer, and Windows is asked about each (`Get-AuthenticodeSignature`). No certificate was tried yet, only a stand-in: a
  build with it went through every program and Tauri's own plugins, and not as far as the installer, which a real signature
  on those plugins is needed for.

## The ladder

`accept.mjs` works in a temporary folder with a space in its name, with a data folder and a browser profile of its own. It
starts the program with nothing on its path but Windows. Each rung says ok, FAILED or COULD NOT VERIFY, and only a ladder
with every rung ok ends with 0. It goes: install; the tree against the manifest; Windows' list of apps; start, with
`/health` answered by the Python under the install folder; a PDF read in a process of its own; the bridge started from the
settings Athena gives; nothing written into the install folder; installed again over the running copy, with a stray file of
an older version gone; started again with the data there; closed, with nothing left running; an installation stopped by a
held file; the Task Scheduler entry of another program left alone; uninstalled; nothing left in Windows; the data as it was.

- `--upgrade-from <older installer>` begins with an older version (its manifest beside it).
- `--browser` adds a rung: a link in the window is opened, the browser that asks for the page is no child of Athena's, and
  it still runs after the installation over her. It leaves a tab in a browser that was open already, so only the
  workflow asks for it.
- `--as-administrator` is for GitHub's machines, where every program has an administrator's rights: WebView2 ignores the
  environment there, so the ladder says by a policy for `Athena.exe` alone how it may look into the page, and takes it away.
- `--report <file>` writes the rungs as JSON.
- `--spoil <name>` breaks one thing on purpose; that run must fail.
- It refuses where an Athena is installed or something of one is left, and takes away everything it made, also when a
  rung fails. The Task Scheduler entry it makes has no hour, so it never starts anything.
- `ATHENA_DATA_DIR` moves only the service's data. The window's storage goes to `%LOCALAPPDATA%\ai.athena.desktop\EBWebView`
  unless `WEBVIEW2_USER_DATA_FOLDER` names another folder, which the ladder does. The shell still makes the empty folder
  above it, and the ladder takes that away.

## Making a release

1. `node scripts/release/version.mjs X.Y.Z` writes the version into the nine files that declare it. The docs gate fails when
   they differ (`--check` says which).
2. Commit. A build from a checkout with changes says `"dirty": true` in its record, and is not one to give away.
3. Build both, and climb the ladder with each: once by itself, and once with `--upgrade-from` the last release.
4. Push the tag `vX.Y.Z`. `.github/workflows/release.yml` builds both on GitHub's x64 and ARM64 machines, climbs the ladder on each
   and leaves a **draft** release with both installers, `SHA256SUMS.txt` and the text of `scripts/release/NOTES.md`. Only those who
   may write to the repository see it. A person reads it and publishes it; from then on installed copies say that a newer version is out.
   A branch `release-trial/<anything>` does the same for a draft named after its commit, which is thrown away.
5. `ai.athena.desktop` is the final name (the owner, 2026-12-28): after the first public release another identifier would leave the
   person's data behind.

A new CPython: both addresses and hashes in `pins.json`. The build says what is new in it that no licence names.

## Measured

On one ARM64 computer (Windows 11 Pro, 20 cores) on 2026-12-28, version 0.1.0, commit da5d5fa1.

| | x64 | ARM64 |
| --- | --- | --- |
| Installer | 91.2 MB | 89.6 MB |
| Installed | 164.3 MB in 5,424 files | 162.3 MB in 5,423 files |
| Built, both cells side by side, Rust's dependencies compiled before (n=4) | 115 to 208 s | 117 to 209 s |
| The ladder, whole (n=2 and n=3) | 71 and 112 s, emulated | 71 to 110 s |
| Two builds of the same sources | the same runtime, hash by hash | the same runtime, hash by hash |

The program itself differs between two builds of one commit, and with it the installer. The upgrade was climbed from a 0.0.9 made
up for it, ARM64 only (n=2, 80 and 106 s): there is no older release.

## Verified by

- The ladder on both installers, and each of its rungs seen to fail with its rule undone (`--spoil`, and an installer without
  the hooks).
- `tests/test_release_tools.py`: the nine versions; a program, a wheel, an import, a path and a licence that must fail the build,
  each by name; signing with stand-ins, one of which ends well and signs nothing.
- `tests/test_standing_backstop.py`: the entry's name for each identity, and what the uninstaller's command takes away.
- `daemon.rs`: the runtime before a checkout, the refusal with neither, and a process tree that ends whole when no `uv` is its
  parent.

## Open

- No public release is planned yet (the owner, 2026-12-28). The installers and the version number are looked at again closer to one:
  climb the ladder on both computers anew then, because what was measured here is of that day.
- Windows 11 on an x64 computer, a real certificate, and Windows' own warning page have not been seen.
- WebView2 comes with Windows and is another version on every computer. Version 158 ended Athena where 159 did not (2026-12-28,
  `holds_pages` in `pages.rs`): the ladder on one computer says nothing about another version.
- The hearing program for local voices is x64 only and runs emulated on ARM64.
