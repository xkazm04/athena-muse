# 0102 - Each run starts from the finished work that waits

Status: accepted
Date: 2026-12-26

## Context

An agent run started from the person's branch as it stood. What was finished but not signed was not in it, so
the pieces of one plan were built side by side without knowing of each other. In one night of trial (25 to 26
December 2026, one small app) the next piece started six times while the last one still waited for its
signature. Three of those pairs could not be put together afterwards, and one of them cost five minutes of
work. That was with somebody signing within a minute. In a real night nobody signs until the morning, so
every piece after the first would start from the same old state.

## Decision

1. **The finished runs of a project stand in a line.** A new run starts from the branch with the work of every
   run in it that waits for the signature, whoever started it. Nothing is asked of the person for that. It
   says what it was built on (`builds_on`), and what it changed is counted from there, so a card shows one
   piece and not the whole pile.
2. **A line is signed in its order.** A piece was built on those under it, so a card whose lower piece still
   waits is refused, with that piece's name, and the window leads there instead of offering the hold. Signed
   in order nothing is checked twice: the merged files are, byte for byte, the ones its checks ran on. That is
   asked of git by the tree's id; a branch that holds anything else is checked first, as before.
3. **A merge brings in what the run itself changed, and nothing else.** Whatever more is on the run's branch is
   in the person's branch already, or it stays out. When the commit the run started from is not in the
   person's branch, Athena compares the merge of the whole with the run's own changes made on the branch as it
   is. If they differ, the run is moved there with its own changes alone, and its checks run on that. So a
   merge the person undid, or a commit they wrote anew without a file, does not return with the next
   signature. After a rebase, a cherry-pick or a squash the branch has the work under another commit. It
   counts as merged there when the branch has a commit that changes the same as each of its own (git compares
   the changes), or when making them on the branch once more changes nothing.
4. **A no takes the work out of everything on it.** When a merge is declined, or its work is found to be taken
   back, each waiting run on it is moved, the lowest first: its own changes alone, made again on what is left,
   with the branch as it was when they started. What the person committed since is for the signature to meet,
   which can say so. The run gets a new card that names what it was taken off, and since no check has seen
   that result, the signature runs them. A run whose changes do not stand without that work ends, says why,
   and is not offered to go on from. The lower piece's card says beforehand what is built on it.
5. **Nothing starts from what is not known to work.** Left out of the next starts, and named by the new run
   (`left_out`), is a run whose work conflicts with the branch; one moved off other work, until its checks have
   passed, that is until it is merged; one whose checks fail with the branch as it is, which its signature
   found or the first run that started from it, until the branch moves on; one that started from a commit the
   person took back; and what stands on any of these.
6. **What was declined comes in by no side door.** Going on from earlier work takes only that run's own changes
   when what it stood on is not all in the new start. No run is moved onto one that still stands on declined
   work. A move git could not make is tried again at the signature, and until then nothing is merged and
   nothing starts from it.

## Consequences

- One night can build one thing. The person reads the pieces one by one in the morning, each with its own
  files, and a line signed in order costs one git merge each.
- The third piece cannot be had without the first two. Someone who wants only the third declines the others,
  and then the checks run once more.
- Declining one moves each run on it at once, while the person waits: 17 git processes for the first, counted
  on 26 Dec 2026 on Windows (n = 1).
- Git calls two changes on neighbouring lines a conflict. So a piece that changed the line next to one of the
  piece under it ends with it, though a person might see that it could stand alone. It says why, and its goal
  is started over.
- **Open:** a line has no length of its own. `night_max_runs` bounds one night, but nights add up, and a
  person who reads three pieces a day falls behind. Nothing says so yet.
- Rejected: waiting with the next piece until the last is signed (a night would build one piece); merging into a
  branch of Athena's own and asking for one signature in the end (one yes to a pile nobody reads); letting an
  agent join pieces that conflict (it would change work that was already read).
