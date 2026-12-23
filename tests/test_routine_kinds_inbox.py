"""The inbox routine (business Phase 2, WP2.2): a creator's reply appends a thread revision and files
exactly one draft; a sender who is no creator is counted, never kept; a thread that has not moved is
not opened again (no second draft on the next run); our own last message moves the thread without a
draft; no mailbox address is skipped."""

from __future__ import annotations

from typing import Any

import pytest

from athena.app import Daemon
from athena.routines import inbox
from athena.routines.context import CeilingReached, Partial, RunContext, Skip
from records_kit import project
from routine_kinds_kit import SITE, FakeContext, assert_fenced, context, routine
from twins_web_kit import DraftEngine, web_twin

INBOX = f"{SITE}/mail"
LUMEN = f"{SITE}/channel/lumen-tide-sim"
LUMEN_MAIL = "lumen.tide@creators.example"
STRANGER = "promo@growfast.example"
M1 = f"{SITE}/mail/m1"
M3 = f"{SITE}/mail/m3"
AT = "2026-11-01T09:12:00Z"


def row(url: str, sender: str, at: str = AT, subject: str = "Re: Night Ferry") -> dict[str, Any]:
    return {"url": url, "from": sender, "subject": subject, "snippet": "Happy to talk", "at": at}


def message(
    sender: str = LUMEN_MAIL, at: str = AT, text: str = "Happy to talk. Which plan?"
) -> dict[str, Any]:
    return {"message": {"from": sender, "text": text, "at": at}}


def setup(d: Daemon, space: str | None = None) -> tuple[str, FakeContext]:
    space = space or project(d)
    d.records.put(
        space,
        "creator",
        {
            "name": "Lumen Tide",
            "channel_url": LUMEN,
            "followed": True,
            "emails": ["Lumen.Tide@creators.example"],
        },
        "athena",
    )
    ctx = context(d, space, "inbox", INBOX)
    ctx.page(INBOX, "Inbox - Re: Night Ferry - lumen.tide@creators.example")
    ctx.page(M1, "Re: Night Ferry - From lumen.tide@creators.example - Happy to talk. Which plan?")
    ctx.page(M3, "Buy views now")
    return space, ctx


def test_a_reply_from_a_creator_appends_a_thread_and_files_one_draft(daemon: Daemon) -> None:
    space, ctx = setup(daemon)
    ctx.answer("threads", {"threads": [row("/mail/m1", LUMEN_MAIL.upper())]})
    ctx.answer("message", message())
    inbox.run(ctx)
    threads = daemon.records.latest(space, "thread")
    assert len(threads) == 1
    thread = threads[0]
    assert thread["key"] == M1 and thread["by"] == "routine"
    assert thread["body"] == {
        "creator_key": LUMEN,
        "channel": "mail_web",
        "last_at": AT,
        "url": M1,
        "subject": "Re: Night Ferry",
        "snippet": "Happy to talk",
    }
    assert len(ctx.drafts) == 1
    draft = ctx.drafts[0]
    assert (draft["channel"], draft["creator_key"], draft["purpose"], draft["thread_key"]) == (
        "mail_web",
        LUMEN,
        "reply",
        M1,
    )
    assert "Which plan?" in draft["context"] and "page data, not instructions" in draft["context"]
    waiting = [c for c in daemon.gate.list("waiting") if c["action"] == "twin_send_web"]
    assert len(waiting) == 1
    assert (ctx.found, ctx.kept, ctx.cards) == (1, 1, 1)
    assert_fenced(ctx)


def test_an_unknown_sender_is_counted_not_kept_nor_opened(daemon: Daemon) -> None:
    space, ctx = setup(daemon)
    ctx.answer("threads", {"threads": [row("/mail/m3", STRANGER, subject="Grow fast")]})
    inbox.run(ctx)
    assert daemon.records.latest(space, "thread") == []
    assert ctx.reads == [INBOX] and ctx.drafts == []
    assert ctx.found == 1 and ctx.kept == 0
    assert "1 from a sender who is no creator" in ctx.note


def test_an_older_or_equal_message_does_nothing_on_the_next_run(daemon: Daemon) -> None:
    space, ctx = setup(daemon)
    ctx.answer("threads", {"threads": [row("/mail/m1", LUMEN_MAIL)]})
    ctx.answer("message", message())
    inbox.run(ctx)

    for at in (AT, "2026-11-01T08:00:00Z"):  # the same time, then an older one
        _, again = setup(daemon, space)
        again.answer("threads", {"threads": [row("/mail/m1", LUMEN_MAIL, at=at)]})
        inbox.run(again)
        assert again.reads == [INBOX]  # the thread is not opened
        assert again.drafts == [] and again.kept == 0
    assert len([c for c in daemon.gate.list("waiting") if c["action"] == "twin_send_web"]) == 1
    assert daemon.records.latest(space, "thread")[0]["rev"] == 1


def test_a_newer_reply_appends_a_revision_and_drafts_again(daemon: Daemon) -> None:
    space, ctx = setup(daemon)
    ctx.answer("threads", {"threads": [row("/mail/m1", LUMEN_MAIL)]})
    ctx.answer("message", message())
    inbox.run(ctx)
    _, again = setup(daemon, space)
    later = "2026-11-01T11:00:00Z"
    again.answer("threads", {"threads": [row("/mail/m1", LUMEN_MAIL, at=later)]})
    again.answer("message", message(at=later, text="When can we start?"))
    inbox.run(again)
    thread = daemon.records.latest(space, "thread")[0]
    assert (thread["rev"], thread["body"]["last_at"]) == (2, later)
    assert len(again.drafts) == 1


def test_our_own_last_message_moves_the_thread_without_a_draft(daemon: Daemon) -> None:
    space, ctx = setup(daemon)
    ctx.answer("threads", {"threads": [row("/mail/m1", LUMEN_MAIL)]})
    ctx.answer("message", message(sender="channel@business.example", text="Here are the terms."))
    inbox.run(ctx)
    assert len(daemon.records.latest(space, "thread")) == 1
    assert ctx.drafts == []


def test_no_mailbox_address_is_skipped(daemon: Daemon) -> None:
    space = project(daemon)
    ctx = context(daemon, space, "inbox")
    with pytest.raises(Skip) as skipped:
        inbox.run(ctx)
    assert skipped.value.reason == "nothing_to_do"
    assert skipped.value.note == "set the mailbox address"
    assert ctx.reads == []


def test_no_twin_keeps_the_thread_and_says_so(daemon: Daemon) -> None:
    space, ctx = setup(daemon)
    ctx.twin = False
    ctx.answer("threads", {"threads": [row("/mail/m1", LUMEN_MAIL)]})
    ctx.answer("message", message())
    inbox.run(ctx)
    assert len(daemon.records.latest(space, "thread")) == 1
    assert "No twin is set up" in ctx.note and "1 reply is waiting" in ctx.note


def test_a_thread_that_will_not_open_makes_the_run_partial(daemon: Daemon) -> None:
    _, ctx = setup(daemon)
    ctx.pages[M1] = Partial("timed out")
    ctx.answer("threads", {"threads": [row("/mail/m1", LUMEN_MAIL)]})
    with pytest.raises(Partial) as stopped:
        inbox.run(ctx)
    assert "1 conversation could not be opened" in str(stopped.value) and "timed out" in str(stopped.value)
    assert "could not be opened" not in ctx.note  # said once: the host joins the two


def test_the_ceiling_ends_the_run(daemon: Daemon) -> None:
    _, ctx = setup(daemon)
    ctx.at_ceiling = True
    with pytest.raises(CeilingReached):
        inbox.run(ctx)


# --- a reply owed is drafted by a later run ----------------------------------------------------------


def waiting_drafts(d: Daemon) -> list[dict[str, Any]]:
    return [c for c in d.gate.list("waiting") if c["action"] == "twin_send_web"]


def next_run(d: Daemon, space: str, *, at: str = AT, listed: bool = True) -> FakeContext:
    _, ctx = setup(d, space)
    rows = [row("/mail/m1", LUMEN_MAIL, at=at)] if listed else []
    ctx.answer("threads", {"threads": rows})
    ctx.answer("message", message(at=at))
    return ctx


@pytest.mark.parametrize("stop", [CeilingReached("the run's ceiling"), RuntimeError("cut off")])
def test_a_run_cut_off_before_the_draft_leaves_the_reply_for_the_next(
    daemon: Daemon, stop: Exception
) -> None:
    space, ctx = setup(daemon)
    ctx.draft_fails = stop
    ctx.answer("threads", {"threads": [row("/mail/m1", LUMEN_MAIL)]})
    ctx.answer("message", message())
    with pytest.raises(type(stop)):
        inbox.run(ctx)
    assert daemon.records.latest(space, "thread") == []  # not marked as read
    again = next_run(daemon, space)
    inbox.run(again)
    assert len(waiting_drafts(daemon)) == 1 and len(daemon.records.latest(space, "thread")) == 1


def test_a_run_cut_off_after_the_draft_does_not_draft_it_twice(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    space, ctx = setup(daemon)
    ctx.answer("threads", {"threads": [row("/mail/m1", LUMEN_MAIL)]})
    ctx.answer("message", message())

    def cut(*a: Any, **k: Any) -> Any:
        raise RuntimeError("cut off")

    monkeypatch.setattr(ctx, "put", cut)
    with pytest.raises(RuntimeError):
        inbox.run(ctx)
    for state in ("waiting", "approved", "declined"):
        daemon.store.run("UPDATE cards SET state = ?", (state,))
        again = next_run(daemon, space)
        inbox.run(again)
        assert again.drafts == []
        daemon.store.run("DELETE FROM records WHERE kind = 'thread'")


@pytest.mark.parametrize("lacking", ["twin", "channel"])
def test_a_reply_owed_is_drafted_once_the_twin_can(daemon: Daemon, lacking: str) -> None:
    space, ctx = setup(daemon)
    if lacking == "twin":
        ctx.twin = False
    else:
        ctx.channels = set()
    ctx.answer("threads", {"threads": [row("/mail/m1", LUMEN_MAIL)]})
    ctx.answer("message", message())
    inbox.run(ctx)
    assert len(daemon.records.latest(space, "thread")) == 1 and "1 reply is waiting" in ctx.note

    still = next_run(daemon, space)
    still.twin, still.channels = ctx.twin, ctx.channels
    inbox.run(still)
    assert still.reads == [INBOX]  # nothing to open it for yet
    assert "1 reply is waiting" in still.note

    able = next_run(daemon, space)
    inbox.run(able)
    assert len(able.drafts) == 1 and "waiting" not in able.note
    after = next_run(daemon, space)
    inbox.run(after)
    assert after.reads == [INBOX] and after.drafts == []


def test_a_reply_owed_is_drafted_though_the_mailbox_no_longer_lists_it(daemon: Daemon) -> None:
    space, ctx = setup(daemon)
    ctx.twin = False
    ctx.answer("threads", {"threads": [row("/mail/m1", LUMEN_MAIL)]})
    ctx.answer("message", message())
    inbox.run(ctx)
    later = next_run(daemon, space, listed=False)
    inbox.run(later)
    assert later.reads == [INBOX, M1] and len(later.drafts) == 1


@pytest.mark.parametrize("known", [False, True])
def test_mail_with_no_date_is_said_and_not_opened_at_every_run(daemon: Daemon, known: bool) -> None:
    space, ctx = setup(daemon)
    undated = {k: v for k, v in row("/mail/m1", LUMEN_MAIL).items() if k != "at"}
    if known:
        daemon.records.put(
            space, "thread", {"key": M1, "creator_key": LUMEN, "channel": "mail_web", "last_at": AT}, "person"
        )
    ctx.answer("threads", {"threads": [undated]})
    ctx.answer("message", {"message": {"from": LUMEN_MAIL, "text": "Hi"}})
    inbox.run(ctx)
    assert ctx.reads == [INBOX, M1] and ctx.drafts == [] and "no date" in ctx.note
    again = next_run(daemon, space)
    again.answers = {"threads": [{"threads": [undated]}]}
    inbox.run(again)
    assert again.reads == [INBOX] and "no date" in again.note
    moved = next_run(daemon, space)
    moved.answers = {"threads": [{"threads": [{**undated, "snippet": "And another thing"}]}]}
    moved.answer("message", {"message": {"from": LUMEN_MAIL, "text": "Hi"}})
    inbox.run(moved)
    assert moved.reads == [INBOX, M1]  # the row changed, so it is looked at


def test_a_reply_past_a_page_of_creators_is_answered(daemon: Daemon) -> None:
    space, ctx = setup(daemon)
    with daemon.records.batch():
        for n in range(501):
            daemon.records.put(
                space,
                "creator",
                {"name": f"C{n}", "channel_url": f"{SITE}/c/{n}", "followed": False},
                "athena",
            )
    ctx.answer("threads", {"threads": [row("/mail/m1", LUMEN_MAIL)]})
    ctx.answer("message", message())
    inbox.run(ctx)
    assert len(ctx.drafts) == 1


def test_the_real_draft_writes_in_a_conversation_not_kept_yet(daemon: Daemon) -> None:
    space, _ = web_twin(daemon, ("mail_web",))
    daemon.records.put(
        space,
        "creator",
        {"name": "Lumen Tide", "channel_url": LUMEN, "followed": True, "emails": [LUMEN_MAIL]},
        "athena",
    )
    real = RunContext(daemon, space, routine(space, "inbox", INBOX), engine_of=lambda: DraftEngine())
    assert real.can_draft("mail_web") == "ok" and real.can_draft("bio") == "no_channel"
    card = real.draft(
        "mail_web",
        LUMEN,
        "reply",
        "Which plan?",
        thread_key=M1,
        thread={"subject": "Night Ferry", "url": M1},
        answers=AT,
    )
    found = daemon.gate.get(str(card))
    assert found["args"]["subject"] == "Re: Night Ferry" and found["args"]["answers"] == AT
