# Features

What is built, how it works, how it was verified. A concept moves here from `docs/concepts/` once it
is built; its design history stays in git.

- [Chore onboarding](chore-onboarding.md) - describe a need, watch it sketched in two views, test it against your own expectations, keep it (ADR 0007)
- [Twins](twins/README.md) - a clone that speaks for you on Gmail and Notion, set up with Athena (ADRs 0008-0010)
- [Settings](settings.md) - the engine her turns run on, the look both windows wear, the connected accounts and where the data lives (ADR 0012); Athena's own manner, how she speaks to you, never a twin's voice (ADR 0040)
- [Devices](devices.md) - pair a phone or another computer with this one: a constellation, a pairing wizard that grows from the '+' node, and approvals armed after a pause (ADR 0017)
- [Apps](apps.md) - a project's apps wired by kind (a website, a page on this computer, an app on this computer, a tool she starts), and a paired computer's copy used for one job (ADRs 0025, 0026)
- [Agents](agents.md) - let an outside agent (Claude Code, another computer's) use a project through Athena: named, shown its config once, its cards say who asks, optional limits signed once for calls without asking, notes between agents (ADR 0027)
- [Records](records.md) - what a project keeps, added after business Phases 1-2: the windows hear when records change (`records_changed`, once per put or routine run)
- [Routines](routines.md) - what was added to a project's routines after business Phase 2: each routine says when it last worked (`last_success`), kept however old
- [Audit](audit.md) - one receipt for every action run for the person, by a signature, a twin, a routine or an outside agent: who, what, where, and whether it went, failed or may have gone; one list across projects (ADR 0041)
- [Spend limits](spend.md) - a project's monthly and per-turn limits on what the Muse API may spend: every call estimated, checked and held before it is made, refused in plain words when it would pass one or its rate is unknown; plan and local engines run free (ADR 0043)
- [Replay before switching](replay.md) - every twin draft the person judged (signed, edited, declined, or marked in a rehearsal) is kept as a project's example, with what the model read redacted by a pure, stable redactor (ADR 0053); a replay sets two engines side by side on those examples, ruled as live drafts are: agreement with the person, forbidden sends, similarity to their words, cost (est.) and latency (measured), the changed decisions; from a route or the command line, never sending anything (ADR 0054); a project can opt in to hold an engine switch, its own or the Settings choice it follows, until the new engine has passed a recent replay, with an override the person makes on record (ADR 0055); report compositions carry a layout marker on the ledger, and a simulated savings replay sets composing every time, reusing the last layout and a fixed default side by side over the recorded record changes (est. tokens, measured render and past composition times)
- [The Spread](the-spread.md) - every exchange is a two-page spread read like a book: what you asked and what she did, with its moments, length and est. cost, on the left, her answer on the right; pages for the history, the report, a chore being drawn, the report seen elsewhere and the costs; her window is the book folded to one page (ADR 0024)
- [Her window - her words](her-window.md) - her words as rich text through one door, tool lines and cards in the order they streamed and kept after a reload, report parts in a comparative answer (ADR 0022); its layout and look are The Spread's
- [Memory](memory.md) - what Athena keeps and where it reaches: core chat stays in core, a project chooses whether core's facts come in (ADR 0038); where each memory came from, edit, delete with a day's undo, move a core fact back, and how long exchanges stay (ADR 0039)
- [Projects](projects.md) - a project's life: delivered, grown again or closed; a closed project starts nothing new, and closing revokes the access it gave, stops its routines and twin and states what it keeps and for how long (ADR 0049); every rule that holds in it, generated with its reason and source; a review of its memory at delivery
- [Leave with your data](export.md) - one JSON bundle of settings, projects, memory, conversations, records, report layouts, twins and cards, by allowlist, with a manifest of what was left out; never a key, token or seal (`GET /export`, `python -m athena.export`)
- [Lumen preview](lumen-preview.md) - a button in the bar turns the window into the next design's stage over one mocked project (Relay's release readiness): Athena composes, narrates, points and threads her evidence, and holds what leaves the computer for a signature; simulated end to end
- The frame both windows wear (ADR 0016): the surface as the landing, a bar that says where you are, a depth rail, a dock with her pill and the five places, and every page in the winning variant's idiom; the mapping, and what is not mapped, are in the ADR

## Open

- **Twins: the real-account run.** It waits for the owner: their own Google client and Notion key, and one real email. Steps in [Twins](twins/README.md#open-the-real-account-run-owner-present).
- **Blue Hour: the first run's art, the Rail view, and the rehearsal sandbox.** Parked; the key paste and probe are built. Design in [concepts/blue-hour-onboarding](../concepts/blue-hour-onboarding/README.md).
