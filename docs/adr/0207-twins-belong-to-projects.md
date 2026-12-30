# 0207 - Twins belong to projects: two doors, one signature

Status: accepted
Date: 2026-12-30

## Context

A twin could stand alone: the twins page and the first run made one with `POST /twins {space_id: ""}`, and the daemon
gave it a project named "New twin". The owner uses twins only as part of a project (30 December 2026), and asked that
Athena knows what a twin is and sets it up with the person when a project leads there. Until now she could not propose
one: neither the plan of a build-up nor any tool of her chat had a word for it.

## Decision

1. **A twin is made in a project.** It is offered while a project is built up, and later in its own chat or on its Twin
   panel. No project comes into being for a twin's sake.
2. **Two doors, one signature each.** A build-up's plan may carry `twin` (`why`, `channels`): the paper proposes it and
   the paper's signature makes it, unless the person takes it off (`twin: false`). In a project's chat `twin_add` files a
   card, always, whatever trust the project has earned. Both end in `propose.make`.
3. **When she proposes one.** The project means writing to other people as the person, in their name and voice, time and
   again. Not when she only reads, plans, counts or reminds, and not for one message. She says it in one sentence and
   asks no question about it.
4. **Who may ask.** Only a turn of hers that is running, in a project that is open, kept and has no twin: not a connected
   app's turn, an agent's or a host's lease, a need, or the talk outside projects. A turn that read outside words names
   them on the card (ADR 0064).
5. **A project has one twin, however it is asked for.** The twin is one row, written whole. The second of two signatures
   finds it and is set aside with a plain word; `POST /twins` answers 409.
6. **A twin that cannot be made never costs the signed project.** The project stands, the answer names no twin, and a
   `twin_add` card waits in the project: it says what was proposed, and signing it tries again.
7. **The setup begins with what was agreed.** Her sentence stands as the twin's purpose, hers in origin and agreed by the
   signature (ADR 0028), never as the person's own words. Each channel stands as a proposal until its account is
   connected. She does not ask for either again.
8. **Signing makes a twin, not a sender.** It is at `setting_up`: no channel, no mission and no message before the person
   has rehearsed it and put it live (ADR 0009, 0035).

This supersedes:

- **ADR 0090, 5**, that the setup makes a twin in a project of its own. What it says about limits, topics and channels
  stands.
- **ADR 0111, 6 to 8**, as far as they are about the first meeting: the meeting makes no twin. Learning without facts
  (`facts: false`) and taking a pasted message out again stay as they are for a twin's own setup.
- **ADR 0113, 9**, the word "twin" in the list of what the meeting stores.

## Consequences

- The plan's instruction grew by 659 characters on every reading, and a project's chat without a twin carries 931 more
  for the tool. Neither was measured on a real model: whether she proposes a twin at the right time is not known yet.
- A twin that has a project of its own from before keeps it; nothing is moved.
- `POST /twins` needs a project: `""` made one of its own and is refused now.
- A folder's onboarding writes its plan in code and never proposes a twin; its chat can.
