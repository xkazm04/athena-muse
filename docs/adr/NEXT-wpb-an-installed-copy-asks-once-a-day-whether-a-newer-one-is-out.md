# NEXT-wpb - An installed copy asks once a day whether a newer one is out

Status: accepted
Date: 2026-12-28

## Context

Athena will be installed from a file on GitHub's release page, and an installed copy has no way to learn that a newer
one is there. An updater that downloads and installs by itself needs a signing key, a feed and a way back, and the
first version has none of them. Every question sent out is also a thing the person did not ask for.

## Decision

1. **One notice, no updater.** The daemon asks GitHub's public list of releases and says that a newer version is out. The
   person opens its page in their browser. Nothing is downloaded and nothing is installed.
2. **Only an installed copy asks.** The shell says so with `ATHENA_PACKAGED=1`; a copy run from its source asks nobody. Then
   the setting `update_check` (on) decides, then Local-only. The person's own press on Look now obeys all three.
3. **The question names nobody.** No token, no cookie, the generic user agent of `athena/web`, and no proxy taken from the
   environment.
4. **A version is a tag `vX.Y.Z`** of a release that is neither a draft nor a prerelease; the highest number wins, not the
   newest date. `voice-1`, which carries the voice's files, is never one.
5. **The page to open is checked here.** It has to be a page of this repository on `github.com`. Any other address makes the
   whole answer unusable, and an address kept from before is checked again each time it is handed out.
6. **At most once in `update_check_hours`** (24), counted from the last question whether or not an answer came, over a
   restart too. The minute's loop that reads the plans asks, so a start waits for nothing. A press does not wait for the hours,
   but a second one within a minute gets the answer of the first.
7. **What is kept is the reading, not the verdict.** The state is worked out each time from the version that runs, so an
   installed update is no longer news. A newer version read once stays known when a later question fails; the time of the
   last look moves on, and no failure is shown over it.
8. **One quiet line** in the bar, put away for one version at a time and kept on this computer. It announces nothing and
   never takes the focus.

## Rejected

- **`/releases/latest`.** It goes by date and one release, so a release that is not a version could stand in its place.
- **Following a redirect.** GitHub answers one when the repository is renamed. A renamed repository is a decision that a
  new version should bring, not an address taken from an answer.
- **Saying `failed` over a known newer version.** The version is still out; the failure would hide the useful half.
- **A thread and a timer of its own.** One loop already wakes once a minute and stops with the daemon.

## Consequences

- GitHub sees the computer's address once a day. The switch and Local-only end that.
- A repository renamed or moved ends the notice for the copies already installed: their look says it got no answer.
- On a network that reaches the web only through a proxy the look fails, as her reading of pages does.
- A release taken back is no longer named after the next look that gets an answer.
- With no release at all the state is `current` and names no newest version.
