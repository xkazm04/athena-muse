# 0070 - Two copies of a project say what they have, and what they send is sealed

Status: accepted; amends [0066](0066-people-are-not-devices.md) (points 3, 4 and 6)
Date: 2026-12-21
Amended: 2026-12-28, point 9: an owner's forgotten removal that comes back is said again as well, to everyone and to the one removed, even over a later yes; only someone who waits for the owner's card keeps waiting. Someone who left is told so too
Amended: 2026-12-28, point 1: a missing envelope that only a lost disk held is replaced by its author with an empty one, once what waits for it is shown to them; a copy that waits for one never says it is up to date
Amended: 2026-12-28, point 2: the owner does not judge a change to the record of someone not known there yet; it waits for the welcome that names them

## Context

[ADR 0066](0066-people-are-not-devices.md) shared a project as signed envelopes, each copied into an
outbox once per person and forgotten once handed over. A second look
([the scan](../concepts/people-phase-2/README.md)) reproduced seven ways to lose data or stop a
person's stream for good, four ways one message could do too much, and a cost of one copy of
everything per person. Nearly all had one root: the sender kept what it *sent*, never what the other
side *has*. No release carried that wire, so it could still change.

The owner then settled three things: what sites say stays home while project data and its files cross
by themselves; each project has its own set of data by its character; what one person removes goes
from everyone.

## Decision

1. **Each side says what it has.** The log (`people_log`) keeps every envelope once. A parcel carries,
   for each author, the highest number held with none missing and a digest of the ids. What to send is
   the difference. A lost bundle, a mixed route, a crash and a restored backup are all the same case: a
   `have` that is behind. When the numbers agree and the digests do not (an install put back from a
   backup wrote other envelopes under used numbers), the two sides trade exact lists; both envelopes
   are their author's own, so both are kept.
2. **An envelope and its effect are one transaction**, applied in batches of up to 100. One that breaks
   its handler is undone alone and placed as refused, never in the way of the next. The owner's verdict
   travels, so every copy refuses the same ones.
3. **A parcel is sealed to its reader** and signed inside, with the reader named. Whoever carries it
   reads nothing, not even who it is from. A bundle is a file of parcels and does not say for whom.
4. **One rule says which version stands**, on every copy, whatever the order of arrival: the highest
   `clock` (one more than the highest its author had seen), then the author's fingerprint, then the
   envelope's id. No device's time is compared.
5. **A removal is a version like any other.** Any contributor or the owner removes any record or file,
   and it goes from every copy, with its words in the log. An edit made after seeing the removal brings
   it back; one made without seeing it does not outlive it by accident of arrival. A viewer clears only
   their own copy.
6. **Everyone edits what people work on together** (`request`, `commitment`, `event`, `note`). Every
   other kind stays its author's: an agreement or a verdict is what the rights rule reads, and nobody
   may say "agreed" in someone else's. A change made here to one of those stays here.
7. **Origin decides what stays home, not a card.** A record read from a site or a connected account
   never crosses, nor one a routine wrote without naming its source. What the person or Athena wrote is
   project data and crosses. Every file of the project crosses, up to 2 GB each, its bytes in pieces
   that resume, kept once, as the project's file.
8. **The owner's project says what it is.** Its name, the kinds it keeps and whether it is closed
   travel in one envelope, and every copy takes them on.
9. **What the owner decided last stands.** An owner put back from a backup hears their own forgotten
   words again. They name people that copy lost, but never let back in someone removed since: that
   removal is said again, over the older word.
10. **One person cannot fill another's computer.** At most 1,000 envelopes wait for a missing one, and
    at most 5 GB of files is kept from one person.

## Consequences

- Wire version 2. A database holding version 1's people tables loses them on opening: the link to the
  people ends, every project and record stays. No release carried them.
- Removal reaches copies, not what someone saved elsewhere, and not a computer that never comes back.
- Two people who change one item without having seen each other's change: one version stands and the
  other stays only in the log. Nobody is asked to merge.
- The owner is still the hub: while the owner is away, two members do not hear each other.
- The rule in 7 errs towards staying home: a figure a routine read is shared only once the person or
  Athena writes it into the project.
- Sealing hides words, not size or time, and has no forward secrecy: whoever takes a computer's key can
  read bundles sealed to it before.
