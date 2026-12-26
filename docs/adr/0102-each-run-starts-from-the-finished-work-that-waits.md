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
2. **A line is signed in its order.** A merge brings in what is under it, so a card whose lower piece still
   waits is refused, with that piece's name, and the window leads there instead of offering the hold. Signed
   in order nothing is checked twice: the merged files are, byte for byte, the ones its checks ran on. That is
   asked of git by the tree's id; a branch that holds anything else is checked first, as before.
3. **A no takes the work out of everything on it.** When a merge is declined, each waiting run on it is moved:
   its own changes alone, made again on what is left. It gets a new card that says so, and since no check
   has seen that result, the signature runs them. A run whose changes do not stand without the declined work
   ends, says why, and is not offered to go on from.
4. **Nothing starts from what is not known to work.** A run moved off declined work is left out of the next
   starts until its checks have passed, that is until it is merged. So is one whose work conflicts with the
   branch. The new run names both (`left_out`).
5. **What was declined comes in by no side door.** Going on from earlier work takes only that run's own changes
   when something under it was declined or no longer fits. A move git could not make is tried again at the
   signature, and until then nothing is merged and nothing starts from it.

## Consequences

- One night can build one thing. The person reads the pieces one by one in the morning, each with its own
  files, and a line signed in order costs one git merge each.
- The third piece cannot be had without the first two. Someone who wants only the third declines the others,
  and then the checks run once more.
- Declining one moves each run on it at once, while the person waits: 12 git processes each, counted on
  26 Dec 2026 on Windows (n = 1).
- **Open:** a line has no length of its own. `night_max_runs` bounds one night, but nights add up, and a
  person who reads three pieces a day falls behind. Nothing says so yet.
- Rejected: waiting with the next piece until the last is signed (a night would build one piece); merging into a
  branch of Athena's own and asking for one signature in the end (one yes to a pile nobody reads); letting an
  agent join pieces that conflict (it would change work that was already read).
