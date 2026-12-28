# NEXT-sw-c - Agents work in a sandbox that is asked first

Status: accepted
Date: 2026-12-28

## Context

A swarm runs several agents at once with nobody watching. What they and their tests may reach has to be a
wall, not a rule in their brief. The sandbox a run could use so far (`unelevated`) had never been run here. Codex 0.177.4
on Windows has another one, `mxc`, which takes a profile of ours and needs no administrator.

Measured on Windows 11 ARM, codex-cli 0.177.4, 28 December 2026:

- The more specific rule wins, and a rule for a path that is not there yet holds once it is.
- A closed parent makes `lstat` fail on the way to an open child. uv, pnpm and Node end on that.
- Codex opens the person's temp folder for writing unless TEMP names another folder.
- With the network on, every program of this computer that listens can be reached. The two cannot be separated.
- Environment variables go in whole.
- Ending the program, its ending by itself and the death of its parent each ended everything it had started,
  detached programs too.

## Decision

1. **One mode, and no weaker one to fall back to.** Every contained run on Windows, a swarm's or not, uses
   `mxc` with a profile of Athena's (`runs/box.py`). `unelevated` is gone.
2. **The sandbox is asked, not trusted.** A probe starts inside with an agent's own profile and tries what must
   be refused: the daemon, the internet, private files, the shared git folder, writing elsewhere. One wrong
   answer and nothing starts, with the reason. A good answer is kept an hour for that program file, and can be asked anew.
3. **Contained copies stand in numbered places** under the data folder (`box/01` to `box/60`), not in the
   project's folder. The folders above a copy stay listable, and everything beside the way is closed by name;
   sixty names are known beforehand, projects made later are not.
4. **The home folder is closed but for where programs live**; sign-ins, keys, browsers and mail are closed by
   name whether they are there or not. Variables whose names say they hold a key are not handed in.
5. **The network opens for setup alone, and in a swarm only on a commit of the person's own branch.** An agent's
   commit is set up again without it. The store is read-only then, so nothing an agent wrote can change a
   package that a later setup runs with the network; a setup that fails so gets a copy of the store's packages once.
6. **A swarm's try is not guarded as an open run is** (`runs/guard.py`): the shared git folder is read-only
   inside, which the probe sees each time. Putting its settings back after a night would undo the person's own changes.

## Consequences

- An agent cannot add a package. It says which one it needs, and the person puts it in first.
- During setup a package's install script can reach this computer's open ports and the internet. It cannot
  read what is closed, the daemon's token included.
- Still readable inside: programs and system files, the shared git folder with its settings and the person's
  `.gitconfig`, the person's part of the registry, other drives, and what of AppData is not named in `CLOSED`. A new program
  that keeps its sign-in there has to be added to the list.
- What an agent reads goes to its provider, as everywhere.
- A data folder below a folder that is itself closed (the person's temp folder) lets agents run, but some
  package managers end there.
- Only Windows is measured. Elsewhere a swarm is refused with that reason; an ordinary contained run is
  given Codex's own sandbox as before, untried.
- A change of Codex's profile format shows as a probe that does not start, not as an open wall.
