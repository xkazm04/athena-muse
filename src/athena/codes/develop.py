"""After delivery (ADR 0081, ADR 0094): the outcome, the suggestion, the three paths' previews, their
signatures and what closing keeps, removes and revokes (`athena.develop`)."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    # The outcome (develop/outcome.py): its headline, sentence, facts and what it lacks.
    "develop.outcome.headline.actions": ("{n} action done on your behalf", "{n} actions done on your behalf"),
    "develop.outcome.headline.records": ("{n} record kept", "{n} records kept"),
    "develop.outcome.headline.delivered": "{name} is delivered",
    "develop.outcome.headline.answer": "{label}: {value}",
    "develop.outcome.line.made": "Made on {day}.",
    "develop.outcome.line.last": "The last action was on {day}: {summary}.",
    "develop.outcome.line.signed": (
        "You signed {n} decision along the way.",
        "You signed {n} decisions along the way.",
    ),
    "develop.outcome.line.nothing": "Nothing was done on your behalf yet; what it keeps is below.",
    "develop.outcome.missing.receipts": (
        "No receipts: nothing was done on your behalf here, so there is nothing to count or to time."
    ),
    "develop.outcome.missing.signed": "No signed decisions: no card was signed in this project.",
    "develop.outcome.missing.report": (
        "No report figure: the project keeps no records of a kind its report counts."
    ),
    "develop.outcome.missing.ledger": (
        "No model calls on the ledger, so Athena's time here cannot be measured."
    ),
    "develop.outcome.missing.panels": "No panel figure: the workspace's panels have read nothing yet.",
    "develop.outcome.missing.figure": "Its report has no figure yet.",
    "develop.outcome.answer.records": "Counted now from its {kind} records.",
    "develop.outcome.answer.own": (
        "Worked out now by a rule of its own, from {n} record.",
        "Worked out now by a rule of its own, from {n} records.",
    ),
    "develop.outcome.answer.report": "Read from the report as it stands.",
    "develop.outcome.done.label": "Done on your behalf",
    "develop.outcome.done.ok": "{n} done",
    "develop.outcome.done.failed": "{n} failed",
    "develop.outcome.done.unknown": "{n} may have gone",
    "develop.outcome.done.basis": (
        "Counted from {n} receipt of what was done here.",
        "Counted from {n} receipts of what was done here.",
    ),
    "develop.outcome.decided.label": "Decided by you",
    "develop.outcome.decided.signed": "{signed} signed",
    "develop.outcome.decided.both": "{signed} signed, {declined} declined",
    "develop.outcome.decided.basis": (
        "Counted from the signature cards filed here, with the receipts of what ran."
    ),
    "develop.outcome.span.label": "From start to last action",
    "develop.measured": "Measured from when the project was made ({made}) to its last receipt ({last}).",
    "develop.outcome.work.label": "Athena's work",
    "develop.outcome.work.value": "{calls} · {time}",
    "develop.outcome.work.basis": "Measured: the time each model call took, summed from the costs ledger.",
    "develop.outcome.cost.label": "What it cost",
    "develop.outcome.cost.billed": "{usd} billed",
    "develop.outcome.cost.nothing": "Nothing billed",
    "develop.outcome.cost.plan": "plan use worth {usd} at list prices",
    "develop.outcome.cost.plan.calls": ("{n} call on your plan", "{n} calls on your plan"),
    "develop.outcome.cost.gift": "{usd} of your free trial",
    "develop.outcome.cost.unpriced": ("{n} call with no known price", "{n} calls with no known price"),
    "develop.outcome.cost.estimated": (
        "Every model call in this project: billed at list prices for its tokens (est.)."
    ),
    "develop.outcome.cost.priced": "Every model call in this project, billed as the provider priced it.",
    "develop.outcome.cost.unbilled": (
        "Every model call in this project: a call on your plan is not billed per call."
    ),
    "develop.outcome.records.label": "Records kept",
    "develop.outcome.records.value": "{n} across {kinds}",
    "develop.outcome.records.basis": "Counted from the records the project keeps.",
    # A report part's figure, with its unit (develop/words.py `figure`).
    "figure.number": "{n}",
    "figure.percent": "{n}%",
    "figure.seconds": "{n} s",
    "figure.minutes": "{n} min",
    "figure.hours": "{n} h",
    "figure.days": "{n} days",
    "figure.bytes": "{n} bytes",
    "figure.unit": "{n} {unit}",
    "figure.range": "{low} to {high}",
    # The suggestion and why each path (develop/view.py).
    "develop.suggest.waiting": (
        "{n} thing still waits on you here (a card to sign, an action that may have gone, a promise past "
        "due), so keep it going until they settle.",
        "{n} things still wait on you here (a card to sign, an action that may have gone, a promise past "
        "due), so keep it going until they settle.",
    ),
    "develop.suggest.reuse": (
        "It was not built up with an answer about after delivery, so I read its history: it started from "
        "the playbook {title}, so this work repeats."
    ),
    "develop.suggest.grow": (
        "It was not built up with an answer about after delivery, so I read its history: work still runs "
        "in it on its own (a routine, its twin), so it carries on."
    ),
    "develop.suggest.close": (
        "It was not built up with an answer about after delivery, so I read its history: nothing in it "
        "repeats or still runs, so it looks done for good."
    ),
    "develop.why.grow": (
        "If the work carries on: it goes on with its history, and the next build-up asks only what changed."
    ),
    "develop.why.grow.held": (
        "If the work carries on: it goes on with its history, {facts} and {sources}, and the next build-up "
        "asks only what changed."
    ),
    "develop.why.reuse": (
        "If the work repeats: keep its shape as a playbook (where it reads, its panels) without its records, "
        "and archive this one. You see every word it keeps before you sign."
    ),
    "develop.why.reuse.gates": (
        "If the work repeats: keep its shape as a playbook (where it reads, its panels, {signatures}) "
        "without its records, and archive this one. You see every word it keeps before you sign."
    ),
    "develop.why.close": (
        "If it is done for good: the decisions and receipts stay, nothing copied needs removing."
    ),
    "develop.why.close.remove": ("If it is done for good: the decisions and receipts stay, {removed}."),
    "develop.why.close.revoke": (
        "If it is done for good: the decisions and receipts stay, nothing copied needs removing and "
        "{revoked}."
    ),
    "develop.why.close.both": (
        "If it is done for good: the decisions and receipts stay, {removed} and {revoked}."
    ),
    "develop.why.removed": ("{n} kind of copy goes", "{n} kinds of copy go"),
    "develop.why.revoked": ("{n} access ends", "{n} accesses end"),
    # Grow's timeline, what carries over, and what the next build-up asks.
    "develop.step.today": "Today",
    "develop.step.next": "Next",
    "develop.step.started": "Started",
    "develop.step.started.built": "Built up",
    "develop.step.started.made": "Made in conversation",
    "develop.step.first": "First action",
    "develop.step.last": "Last action",
    "develop.step.buildup": "Next build-up",
    "develop.step.questions": ("{n} question", "{n} questions"),
    "develop.step.round": "The next round",
    "develop.step.round.detail": "With what carries over",
    "develop.carry.facts": (
        "{n} fact in her memory, as you keep them below",
        "{n} facts in her memory, as you keep them below",
    ),
    "develop.carry.layout": ("The report's layout: {n} part", "The report's layout: {n} parts"),
    "develop.carry.sources": ("{n} source, read-only as before", "{n} sources, read-only as before"),
    "develop.carry.routines": ("{n} routine, as they are set", "{n} routines, as they are set"),
    "develop.carry.history": "Its receipts and signed decisions, as they were",
    "develop.ask.grow": "What is the next round for?",
    "develop.ask.reuse": "What is this run for?",
    # Reuse's kit, its two runs, and what the playbook leaves out.
    "develop.kit.sources": ("{n} kind of source", "{n} kinds of source"),
    "develop.kit.panels": ("{n} panel", "{n} panels"),
    "develop.kit.signatures": ("{n} signature", "{n} signatures"),
    "develop.kit.kinds": ("{n} kind of record", "{n} kinds of record"),
    "develop.kit.limits": "Spending limits",
    "develop.kit.limits.detail": "{limits} (est.)",
    "develop.kit.limit.month": "{usd} a month",
    "develop.kit.limit.turn": "{usd} a turn",
    "develop.kit.questions": ("{n} question", "{n} questions"),
    "develop.kit.questions.detail": "With your answers as the defaults",
    "develop.run.unit.minutes": "Minutes from the first sentence to the last action",
    "develop.run.unit.hours": "Hours from the first sentence to the last action",
    "develop.run.unit.days": "Days from the first sentence to the last action",
    "develop.run.this": "This run",
    "develop.run.next": "Next run",
    "develop.run.next.share": (
        "est.: this run's time from its first action to its last ({doing}), plus its setting up ({setup}) "
        "scaled to the {ask} of {questions} questions the playbook leaves open."
    ),
    "develop.run.next.doing": (
        "est.: this run's time from its first action to its last ({doing}). The setting up before it "
        "({setup}) is what the playbook shortens; how much is not known yet, so it is left out."
    ),
    "develop.missing.run": (
        "No receipts: nothing was done here yet, so the reuse bars have no run to measure."
    ),
    "develop.left.records": (
        "Its {n} record revision, and where each came from.",
        "Its {n} record revisions, and where each came from.",
    ),
    "develop.left.files": ("Its {n} file.", "Its {n} files."),
    "develop.left.memories": (
        "What Athena remembers of it: {n} memory.",
        "What Athena remembers of it: {n} memories.",
    ),
    "develop.left.receipts": ("Its {n} receipt of what was done.", "Its {n} receipts of what was done."),
    "develop.left.turns": ("The conversation: {n} message.", "The conversation: {n} messages."),
    "develop.left.notes": "Your notes on each answer, and what you marked on the samples.",
    "develop.left.history": "Who did what, and when: the playbook keeps no history.",
    "develop.left.people": (
        "The people in it and what they wrote; a name stays only where a word listed to keep has it."
    ),
    # The three signatures (develop/view.py `signatures`).
    "develop.sign.grow": "Grow this project",
    "develop.sign.reuse": "Save as a playbook and archive",
    "develop.sign.close": "Archive this project",
    "develop.sign.project": "Project",
    "develop.sign.next": "Next",
    "develop.sign.next.value": ("A build-up that asks {n} question", "A build-up that asks {n} questions"),
    "develop.sign.access": "Access",
    "develop.sign.access.value": "The same sources, read-only",
    "develop.sign.playbook": "Playbook",
    "develop.sign.keeps": "Keeps",
    "develop.sign.keeps.reuse": "Sources, panels, signatures, limits, questions and your answers",
    "develop.sign.keeps.close": "{decisions}, {receipts}",
    "develop.sign.leaves": "Leaves out",
    "develop.sign.leaves.value": "Records, files, memory, receipts, notes, history, access",
    "develop.sign.archive": "Archive",
    "develop.sign.archive.value": "{kinds} of copy and cache removed, {accesses} ended",
    "develop.sign.removes": "Removes",
    "develop.sign.removes.value": ("{n} kind of copy", "{n} kinds of copy and cache"),
    "develop.sign.removes.none": "Nothing copied",
    "develop.sign.revokes": "Revokes",
    "develop.sign.revokes.value": ("{n} access", "{n} accesses"),
    "develop.sign.revokes.none": "Nothing reaches out",
    "develop.check.grow.active": "The project is active again, with its memory, receipts and report.",
    "develop.check.grow.access": "Nothing new is connected: access stays as it was.",
    "develop.check.grow.asks": "The next build-up asks only what changed.",
    "develop.check.reuse.empty": "The playbook holds no record, file, memory or receipt.",
    "develop.check.reuse.words": "The words it keeps stay as they are listed when you sign.",
    "develop.check.reuse.archived": "This project is archived: its decisions and receipts stay.",
    "develop.check.reuse.deleted": "Copies and caches are deleted from this computer, and its access ends.",
    "develop.check.reuse.closed": "A closed project stays closed; the next run starts from the playbook.",
    "develop.check.close.deleted": "Copies and caches are deleted from this computer.",
    "develop.check.close.access": "Every access the project had ends now.",
    "develop.check.close.closed": (
        "A closed project stays closed: reopening it means a new build-up and new access."
    ),
    "develop.check.close.erase": "Erasing it later removes the archive too.",
    # Close: what stays, what is removed, whose access ends (develop/close.py).
    "develop.keep.decisions": (
        "{n} decision you signed or declined, with what each was",
        "{n} decisions you signed or declined, with what each was",
    ),
    "develop.keep.receipts": ("{n} receipt of what was done", "{n} receipts of what was done"),
    "develop.keep.outcome": "The outcome as it stands, with its facts",
    "develop.keep.turns": ("The conversation: {n} message", "The conversation: {n} messages"),
    "develop.keep.records": (
        "{n} record revision you, Athena or your people wrote",
        "{n} record revisions you, Athena or your people wrote",
    ),
    "develop.keep.files": ("{n} file, on this computer", "{n} files, on this computer"),
    "develop.keep.versions": ("The report's {n} version", "The report's {n} versions"),
    "develop.keep.memories": "The memories you keep in What I'll remember",
    "develop.remove.copied": (
        "{n} record revision copied from {origin} ({sources})",
        "{n} record revisions copied from {origin} ({sources})",
    ),
    "develop.origin.connector": "connected accounts",
    "develop.origin.app": "apps",
    "develop.origin.site": "web pages",
    "develop.origin.file": "your files",
    "develop.remove.page_reads": (
        "{n} page her browser read, kept as a cache",
        "{n} pages her browser read, kept as a cache",
    ),
    "develop.remove.example_drafts": (
        "{n} draft's context, waiting for your judgement",
        "{n} drafts' context, waiting for your judgement",
    ),
    "develop.remove.twin_previews": ("{n} preview of its twin's voice", "{n} previews of its twin's voice"),
    "develop.revoke.site": "{label}: her browser's access",
    "develop.revoke.app": "{label}: the app and its token",
    "develop.revoke.agent": "{label}: an outside agent's access",
    "develop.revoke.routine": "{label}: a routine, stopped",
    "develop.revoke.twin": "Its twin: paused, it sends nothing",
    "develop.revoke.grant": "{label}: read access",
    "develop.ended.sites": (
        "Took {n} site off her browser's list for it.",
        "Took {n} sites off her browser's list for it.",
    ),
    "develop.ended.apps": ("Removed {n} app and its token.", "Removed {n} apps and their tokens."),
}
