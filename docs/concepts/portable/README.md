# A portable Athena: what it would take

Findings of 28 December 2026, asked for by the owner together with [the installer](../../features/packaging.md). Nothing
here is built. *Measured* was run that day, *read* comes from the code, *not tried* says so.

**In short.** Running without an installer is nearly free: what the installer lays down already runs from any folder. The
work is in what a person expects next, that the folder can be carried to another computer. Everything secret is sealed to
one Windows account, and that part needs a decision.

## What works already

- **The service runs from a moved folder** with a space in its path and with nothing but Windows itself on `PATH`: 0.8 s to
  its first answer on ARM64, 1.3 s for the x64 one under emulation (*measured*, one start each).
- **Both processors, two folders.** Every native part exists for x64 and ARM64 (*read*, `uv.lock`). One folder for both
  would hold everything twice; x64 alone also runs on ARM, slower.
- **The window's engine is in Windows 11.** A portable copy need not carry the 180 MB of a WebView2 of its own.
- **The data folder can be named**, with `ATHENA_DATA_DIR`.

## What stands in the way

| What | Today | A portable copy needs |
|---|---|---|
| Model keys, connected accounts, apps, links, devices | sealed by Windows for this account (*read*, `connectors/seal.py`); elsewhere they do not open | to be entered again, or a seal of their own (below) |
| Who the person is to others ([people](../../features/people.md)) | sealed the same way | the same; it must never be replaced in silence |
| The window's storage: setup, light, sign-ins of her browser | in `%LOCALAPPDATA%`, wherever the data folder is (*read*) | a folder beside the data. That the window follows is *not tried*; its sign-ins are expected to be tied to the account as well, also *not tried* |
| Naming a data folder | also turns off "one Athena at a time" and the entry that wakes her for schedules (*read*, `lib.rs`, `daemon.rs`) | a portable mode of its own, one Athena for each folder |
| Paths kept in the data: project folders, extra accounts, a program she starts, agents' working copies | absolute (*read*, `store.py`) | paths inside the folder kept relative; the others said to be missing here |
| Other programs connected to her | their settings hold the full path of her Python (*read*, `links/config.py`) | connecting again after a move |
| The wake-up entry, the firewall rule | belong to a computer, not to a folder | not offered, or taken away on closing |
| Notifications | Windows ties them to an app it knows from the Start menu | *not tried* without an installer |
| A stick pulled out while she writes | SQLite survives a crash; a stick that lies about having written may not (*not tried*) | the copy before an upgrade is no help here: a warning, and closing before pulling |
| Two versions on one folder | an older one refuses newer data ([ADR 0174](../../adr/0174-an-upgrade-is-copied-first-and-newer-data-is-refused.md)) | nothing: this is right as it is |

## Three things it could promise

1. **No installer, data where it always is.** The installed files as a ZIP. The least work, all of it in the release tool, but the
   word "portable" would mislead: nothing travels.
2. **The folder travels, the keys do not.** Projects, memory and settings go along; on another computer she asks for the
   keys again, and sharing rests until the folder is back. Needs the portable mode, the window's folder and relative paths.
3. **Everything travels, behind a password.** As 2, with a seal made from a password asked at every start. The means are in
   the app (PyNaCl has Argon2id and a secret box). It adds a starting screen before the service runs, and a forgotten
   password loses what it sealed. Whoever finds the stick has as many guesses as they like, so a short one is no lock.

**If it is wanted, take 2 first.** It holds what people mean by portable, risks nobody's keys, and 3 can be added to it
without changing the folder. 1 is not worth a second download beside an installer that asks for no administrator.

**Try before deciding:** the window's storage in a folder of our choice, on a second computer; notifications without an
installer; and a day's use from a real stick.
