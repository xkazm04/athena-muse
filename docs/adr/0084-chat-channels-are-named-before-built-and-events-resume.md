# 0084 - Chat channels are named before they are built, and a window that reconnects hears what it missed

Status: accepted
Date: 2026-12-21

## Context

The owner chose chat twin channels for this port. A twin speaks on Gmail and Notion today (ADR
0008) and on three web channels through the browser. The prototype also shows Slack, WhatsApp and
Outlook. The port's windows need to know when a twin, a receipt, a project's spend or its memory
changes, and when a voice install moves, without polling. The event stream (`/events`) drops events
silently past 256 queued for one window, and a window that reconnects starts again from nothing.

## Decision

1. **Three kinds are named now.** `slack`, `whatsapp` and `outlook` join `ConnectorKind` and
   `ChannelKind` on both sides. Connecting, the flow, disconnecting and probing one answer 501
   `not_built` with the reason ("Not built yet: the channels track builds Slack, on your own
   workspace's app"). `GET /connectors` lists only the built kinds (`connectors.part.KINDS`), and
   the chore catalogue counts only those as reachable, so Slack's chore stays "coming". The
   channels track moves a kind from `PLANNED_KINDS` to `KINDS` when it builds the service.
2. **Six events are named.** `twin_changed` (`twin_id`), `receipt_filed` (`space_id`, `receipt`),
   `spend_changed` (`space_id`, or none for the cap over every project, ADR 0083), `memory_changed`
   (`space_id`), `voice` (`voice`, a component's install) and `resync` (none). Published now:
   `receipt_filed` for each receipt `Receipts.write` keeps; `twin_changed` when a window creates a
   twin or changes it through a slip, a mark, going live or pausing; `memory_changed` beside
   `space_changed` when the person adds, edits, deletes, moves, restores or makes core a memory, or
   applies a delivery review; `spend_changed` beside `space_changed` when a project's limits are set.
   Every event that was sent before is still sent. `voice` is the voice track's to publish.
3. **Each event has an id, and a window resumes.** Events are numbered `<boot>.<n>`, where `boot`
   is new each time the daemon starts, and the newest 1024 are kept. `/events` sends `id:` on
   every frame. A window that reconnects names the last id it had, in `Last-Event-ID` (EventSource
   sends it on its own retry) or `?last_event_id=` (the desktop opens a new EventSource with it),
   and hears what came after it, in order. When the id is from another boot, unknown or older than
   what is kept, it hears `resync` first: read what it shows again. A window that falls more than
   256 events behind still loses them, and hears `resync` once it has caught up.

## Consequences

- A window no longer misses a change in silence: it either hears it or hears `resync`.
- A receipt written inside a caller's transaction through `Receipts.insert` (a card's end, ADR
  0056) is not announced; `card_resolved` already is. Changes a twin makes on its own (missions,
  the poller) are announced as before (`space_changed`), not as `twin_changed`.
- Spend that accrues on a call is not announced as `spend_changed`; `turn_done` already tells a
  window to read it again.
- The desktop's channel maps label and mark the three kinds; no window lists them until they are
  built.

Amended 2026-12-21: the `voice` event is [ADR 0069](0069-a-voice-hears-and-reads-and-never-writes.md)'s,
published by its voice with `voice` as a `VoiceStatus` (a side's engine, state or download changed),
beside `voice_session` and the connected apps' `links`; point 2's "a component's install" is withdrawn.
