# 0048 - The memories in her instructions are shown, and a turn can leave one out

Status: accepted
Date: 2026-12-21

## Context

Every turn frames her instructions with memory: up to 12 facts kept for the space ("Kept") and up
to 8 rows recall finds for the question ("From memory"), core's facts included where the project
lets them in ([ADR 0038](0038-core-chat-stays-in-core-and-a-project-chooses-core-facts.md)). The
person never saw which ones. A wrong or stale memory shaped the answer silently, and the only fix
was to edit or delete it for good ([ADR 0039](0039-memory-the-person-can-correct-and-where-it-came-from.md)).

The vision asks for "a recall step that shows the remembered items in the build-up or the reply,
editable before use".

## Decision

1. **A chat turn says what it recalled, before her reply.** Right after `start`, a `recalled` event
   lists each memory her instructions hold: `RecalledItem {id, line, kind, space_id, how, by?}`.
   `how` is `kept` (a fact kept for the space) or `found` (a match for the question). It is sent
   only when there is at least one. Design turns, a chore's portal and the twin's setup do not send
   it; their streams are not the chat's.
2. **It is kept.** The settled turn's parts carry a `RecalledPart` with the same items, so a reload
   shows what the reply was built on, as it was then. Words edited later do not rewrite it.
3. **"Not this one."** `POST /run` takes `exclude`, a list of memory ids (at most
   `RECALL_EXCLUDE_MAX` = 50) left out of this turn only:
   - not in her instructions; the next fact or match takes its place;
   - not found by her `recall` tool in that turn, in the turn's own rounds or through the turn's
     MCP lease (`Lease.hidden`).

   An id that names no memory leaves nothing out. A malformed list is refused before the turn
   starts, and nothing is stored.
4. **Leaving out is not forgetting.** The memory stays as it is. The next turn may recall it
   again. Deleting is still the memory page's (ADR 0039).

## Consequences

- The person can see that a reply rests on a memory, and can ask again without it.
- What a turn left out is not recorded. The person's message and her reply are, as before.
- Exclusion covers memory, not the conversation: an exchange in the last 20 turns still reaches
  her as history, as it always has, and recall already leaves such exchanges out.
- The desktop accepts the event and the part and draws nothing yet. Choosing "not this one" waits
  for a window that shows the list.
