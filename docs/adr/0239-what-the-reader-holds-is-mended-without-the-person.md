# 0239 - What the second reader holds is mended without the person, and only what is serious holds work up

Status: accepted; amends [0236](0236-what-a-later-piece-mended-goes-in-as-one.md)
Date: 2027-01-01

## Context

On the first day of several projects at once, 102 pieces were finished and 94 of them waited. Reading them as one ([0236](0236-what-a-later-piece-mended-goes-in-as-one.md)) let
nothing in: somebody had to queue the mending by hand, and each new reading of the same pieces found something else, in the end matters as
small as one test that could be stricter. The owner was asked and agreed to both of what follows.

## Decision

A yes of its own for each project (`Roadmap.mends`), given in "How she works" or by an app the person signed for that. It is of use only while
finished work goes in by the word, and is never set beforehand.

1. **She queues the mending herself** (`runs/mending.py`): one goal, before all others, that settles everything held against the newest waiting
   piece and those beneath it. Its agent and its reader get the remarks. This also holds where she works on queued goals only.
2. **Three times at most** for the same pieces, tries that failed among them. Then it is the person's, and the piece says so (`runs.waits_rounds`).
3. **Only what is serious holds them up**, of what the reader finds beyond the earlier remarks: a wrong result for something somebody will meet,
   lost or harmed data, a gap in security. The rest becomes at most five proposed goals for each part that is read.
4. **An earlier remark still has to be settled**, whatever its weight.
5. **The person's no stands.** A goal of these that was dropped or taken off is not written again, and where something only the person can
   settle keeps a piece (a test that is gone, a line of theirs), nothing is mended around it.

## Consequences

- What is serious is the reader's judgement. A fault it takes for a small one goes in, and stands on the list as a goal.
- Proposed goals are worked by themselves only where she picks the goals. Elsewhere they wait for the person's yes.
- A round costs a run and a reading. They count against the day's runs.
- The remarks stay on this computer. Another computer of the person's sees the goal, and not what it is to settle.
- Turned down: letting a piece in with an open remark after the third round (nobody would have looked at it), and a goal for each remark (each is a
  run, and they meet in the same files).
