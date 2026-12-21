# 0066 - People are not devices: a shared project crosses as signed envelopes, never as authority

Status: accepted; points 3, 4 and 6 amended by [0070](0070-two-copies-say-what-they-have.md) (no outbox, sealed parcels, a rewind is healed)
Date: 2026-12-21

## Context

A project can now be shared with another person's Athena. Until now every other computer Athena met
was the owner's own (`peer/`, ADR 0027 and the device grants `chat`, `approve`, `memory`, `apps`): a
device acts with the owner's authority. Another person has none of it. Reusing a device bearer or a
device grant for a person would hand them the owner's voice, memory and money, so the tier has to be
stated before any code crosses it.

## Decision

1. **People are not devices.** No device grant ever carries a person, and the people protocol lives
   in `people/`, not `peer/`. What a person may do is a role on one project (`viewer` or
   `contributor`), decided by the owner's signed membership, never by a bearer.
2. **Keys sign.** Each install has one Ed25519 key (`pynacl`; `cryptography` has no wheel for
   Windows ARM64), minted on first use and sealed by the same seal a device token uses (DPAPI on
   Windows). It is never exported, logged, returned or put in the database. A person is their
   fingerprint, the SHA-256 of the public key, read aloud as a short code when an invitation is
   confirmed. A second computer of the same person is its own member.
3. **An envelope is the only unit.** `{v, id, type, share_id, author_fp, seq, created, body, sig}`,
   signed over its canonical JSON without `sig`; it is verified before any of it is read, and a
   forged, altered, foreign-project, oversize or replayed one is refused with a stated reason and
   logged by id only. `seq` is per author and share, gapless and never rewound: the receiver applies `seq == top + 1`, holds a later one until the gap fills, skips an id it has, and refuses another id at a used `seq` as `replayed`. Time decides only expiry.
4. **Transport is not trust.** Envelopes wait in an outbox and travel as a bundle file over any
   channel, or directly over the overlay between people who share one; a relay would be one more
   transport. The channel proves nothing; the signature does.
5. **Every inbound word is fenced.** What a member writes enters a turn as outside words, tainted
   (ADR 0064): the door it came through decides, not its wording. Anything that needs Athena to act
   is a card the owner signs; a member's note is a request record, never an instruction.
6. **Nothing of core or project memory crosses.** Only an allowlisted set does: records, files and
   report versions. Memory facts, drafts, twins, apps, spend and core memory are never in a
   projection, and a person's data export carries neither the key nor the outbox.
7. **Removal cannot un-disclose.** Removing a member stops delivery at once and keeps their authored
   rows stamped removed, but what they already received stays with them. The owner is told, in
   counts, what that was before confirming.

## Consequences

- WP2 (membership and invitation) builds the owner-signed invite, accept and welcome on this
  envelope; WP3 (streams and the inbound door) derives scope from the verified envelope and the
  stored membership, and fences member words; WP4 (routes, delivery, CLI) carries envelopes over the
  loopback and the overlay and types every answer in the contract.
- `pynacl` joins a daemon that was stdlib-only, and the desktop build must bundle it.
- The short code is eight groups of two base32 characters (80 bits of the digest), long enough that a
  key cannot be ground out to match one by chance, and still readable aloud.
- A restored backup that reuses `seq` numbers is refused as replayed until it passes the highest
  number the others saw; this is accepted over accepting a rewind.
- `people_outbox` and `people_log` (every envelope, verbatim, so history can be sent on) are named in the export's left-out list.

## Consequences built

- Every answer of the people routes is typed once in `people/wire.py`, named in `contracts.py` and mirrored in `contract.ts` (`tests/test_contract_people.py`); no new `ActionName` was added for the routes, so the catalogue's extension sites are untouched.
- The transport point (4) holds as built: a bundle file is the transport every pair of people has, and handing one out is the disclosure, so the rows it carries count as delivered and a removal's counts include them. A bundle over 64 MB is split into parts; a lost one is made again, and the far side skips what it has by id.
- Direct delivery is one peer-listener route, `POST /people/inbox`, address-gated like every peer route and outside the device grants: no device token, no grant; the envelope's signature is the authentication. The route reads up to one envelope's bound (a route may now set its own body bound and the answer to a body over it) and answers `too_large` after reading a larger body. The listener is kept up while this computer waits on someone (`PeerHost.listen_for_people`), and the deliverer posts only to overlay addresses, telling a person who could not be reached (`unreachable`, still waiting) from one whose Athena refused (`refused`).
- Built: [People](../features/people.md).
