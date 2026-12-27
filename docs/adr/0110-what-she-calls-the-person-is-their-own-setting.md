# 0110 - What she calls the person is their own setting

Status: accepted
Date: 2026-12-27

## Context

In the first meeting she asks what to call the person. Until now a name could reach her only as a memory: a fact a model
drew from a conversation, which can be wrong, belong to somebody else, or be forgotten with the project it came from.

Whatever stands in her instructions is what a model obeys. A field that lands there is a door for instructions.

## Decision

1. **One row, set by the person,** in the meeting or in Settings, Manner (`POST /settings/person`). An empty name takes it
   away. It outlives every project and goes with the export.
2. **Only a name fits in.** Letters of any script and their marks, spaces, hyphens, apostrophes and full stops, at most 40
   characters, on one line. So it can neither begin a line of her instructions nor leave the quotation marks it stands in,
   and the line says that it is a name and nothing else. A row changed by hand that is no name reads as none.
3. **She is told where she talks with them:** in a chat turn, the talk that sets up another device, a question's own thread
   and the first meeting. One line, and without a name none, so her instructions are then what they were.
4. **Nobody else is told:** not a twin (it writes to other people in the person's voice), not a routine, not a turn that a
   connected app asked for, and not the engine with the first message of the meeting (ADR 0113).

## Consequences

- Settings says where the name goes: to the engine she thinks with, along with the person's messages.
- A name with a digit or an emoji in it is refused, in plain words.
- Rejected: keeping it as a memory (a model would decide what the person is called).
