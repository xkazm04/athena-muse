"""The outreach routine (business Phase 2, WP2.2): an offer goes by mail when the creator has an email,
else by bio message, else as a comment on the kept track; one per creator, never while a thread, an
agreement or a waiting offer exists; at most five a run; no twin is skipped no_twin, nothing to offer
is skipped nothing_to_do."""

from __future__ import annotations

import contextlib
from typing import Any

import pytest

from athena.app import Daemon
from athena.clock import mint
from athena.routines import outreach
from athena.routines.context import RunContext, Skip
from records_kit import project
from routine_kinds_kit import SITE, context, routine
from twins_web_kit import DraftEngine, web_twin

WHEN = "2026-11-01T12:00:00Z"


def creator(d: Daemon, space: str, n: int, **extra: Any) -> str:
    url = f"{SITE}/channel/c{n}"
    d.records.put(
        space, "creator", {"name": f"Creator {n}", "channel_url": url, "followed": True, **extra}, "athena"
    )
    return url


def kept_track(d: Daemon, space: str, who: str, n: int, verdict: str = "keep") -> str:
    url = f"{SITE}/watch?v={who.rsplit('/', 1)[-1]}-{n}"
    found = d.records.put(
        space, "track", {"url": url, "title": f"Song {n}", "creator_key": who, "found_at": WHEN}, "athena"
    )
    d.records.verdict(found["id"], {"verdict": verdict})  # type: ignore[typeddict-item]
    return url


def test_the_channel_is_mail_then_bio_then_comment(daemon: Daemon) -> None:
    space = project(daemon)
    mail = creator(daemon, space, 1, emails=["c1@creators.example"], bio_links=["https://links.example/c1"])
    bio = creator(daemon, space, 2, bio_links=["https://links.example/c2"])
    comment = creator(daemon, space, 3)
    tracks = {who: kept_track(daemon, space, who, 1) for who in (mail, bio, comment)}
    ctx = context(daemon, space, "outreach")
    outreach.run(ctx)
    chosen = {d["creator_key"]: d for d in ctx.drafts}
    assert {k: d["channel"] for k, d in chosen.items()} == {mail: "mail_web", bio: "bio", comment: "comment"}
    assert all(d["purpose"] == "offer" and d["thread_key"] is None for d in ctx.drafts)
    assert "c1@creators.example" in chosen[mail]["context"]
    assert "https://links.example/c2" in chosen[bio]["context"]
    assert f"comment under the song at {tracks[comment]}" in chosen[comment]["context"]
    assert "Song 1" in chosen[mail]["context"] and "Creator 1" in chosen[mail]["context"]
    assert "Our channel: Music channel." in chosen[mail]["context"]
    assert ctx.cards == 3


def test_one_offer_per_creator_and_an_open_card_blocks_the_next(daemon: Daemon) -> None:
    space = project(daemon)
    who = creator(daemon, space, 1, emails=["c1@creators.example"])
    kept_track(daemon, space, who, 1)
    kept_track(daemon, space, who, 2)
    first = context(daemon, space, "outreach")
    outreach.run(first)
    assert len(first.drafts) == 1  # two kept songs, one creator: one offer

    again = context(daemon, space, "outreach")
    with pytest.raises(Skip) as skipped:
        outreach.run(again)  # the first offer is still waiting for the person
    assert skipped.value.reason == "nothing_to_do" and again.drafts == []


def test_a_thread_or_an_agreement_means_they_were_written_to(daemon: Daemon) -> None:
    space = project(daemon)
    talking = creator(daemon, space, 1)
    agreed = creator(daemon, space, 2)
    passed = creator(daemon, space, 3)
    fresh = creator(daemon, space, 4)
    for who in (talking, agreed, fresh):
        kept_track(daemon, space, who, 1)
    kept_track(daemon, space, passed, 1, verdict="pass")
    daemon.records.put(
        space, "thread", {"key": "t", "creator_key": talking, "channel": "bio", "last_at": WHEN}, "person"
    )
    daemon.records.put(
        space, "agreement", {"creator_key": agreed, "state": "proposed", "thread_key": "t"}, "person"
    )
    ctx = context(daemon, space, "outreach")
    outreach.run(ctx)
    assert [d["creator_key"] for d in ctx.drafts] == [fresh]


def test_at_most_five_a_run(daemon: Daemon) -> None:
    space = project(daemon)
    for n in range(7):
        kept_track(daemon, space, creator(daemon, space, n), 1)
    ctx = context(daemon, space, "outreach")
    outreach.run(ctx)
    assert len(ctx.drafts) == 5 and ctx.found == 7
    assert "2 more creators wait for the next run" in ctx.note
    after = context(daemon, space, "outreach")
    outreach.run(after)
    assert len(after.drafts) == 2  # the five waiting cards block their creators


def test_no_twin_is_skipped_no_twin(daemon: Daemon) -> None:
    space = project(daemon)
    kept_track(daemon, space, creator(daemon, space, 1), 1)
    ctx = context(daemon, space, "outreach")
    ctx.twin = False
    with pytest.raises(Skip) as skipped:
        outreach.run(ctx)
    assert skipped.value.reason == "no_twin"


def test_nothing_kept_is_skipped_nothing_to_do(daemon: Daemon) -> None:
    space = project(daemon)
    kept_track(daemon, space, creator(daemon, space, 1), 1, verdict="later")
    with pytest.raises(Skip) as skipped:
        outreach.run(context(daemon, space, "outreach"))
    assert skipped.value.reason == "nothing_to_do"


def test_another_projects_waiting_card_does_not_block(daemon: Daemon) -> None:
    space = project(daemon)
    who = creator(daemon, space, 1)
    kept_track(daemon, space, who, 1)
    other = daemon.spaces.create({"name": "Other"})["id"]
    daemon.gate.file(other, "twin_send_web", {"creator_key": who}, "Send: offer")
    ctx = context(daemon, space, "outreach")
    outreach.run(ctx)
    assert len(ctx.drafts) == 1


# --- who is written to again (ADR NEXT-s) -----------------------------------------------------------


def web_card(d: Daemon, space: str, who: str, purpose: str = "offer") -> str:
    args = {"creator_key": who, "purpose": purpose, "channel": "comment", "text": "Hello"}
    return d.gate.file(space, "twin_send_web", args, "Send: offer")["id"]


def receipt(d: Daemon, space: str, card: str, outcome: str) -> None:
    d.store.run(
        "INSERT INTO receipts(id, space_id, at, version, actor, action, target, summary, idem_key,"
        " outcome, card_id) VALUES (?,?,?,1,'person','twin_send_web','','',?,?,?)",
        (mint("rcp_"), space, WHEN, card, outcome, card),
    )


def stand(d: Daemon, card: str, state: str, when: str = "2026-12-01T00:00:00Z") -> None:
    d.store.run("UPDATE cards SET state = ?, resolved = ? WHERE id = ?", (state, when, card))


def offers(d: Daemon, space: str) -> list[str]:
    ctx = context(d, space, "outreach")
    with contextlib.suppress(Skip):
        outreach.run(ctx)
    return [x["creator_key"] for x in ctx.drafts]


@pytest.mark.parametrize(
    ("state", "outcomes", "again"),
    [
        ("waiting", (), False),
        ("waiting", ("failed",), False),  # it can be signed again: the card is the offer
        ("waiting", ("unknown",), False),
        ("approved", (), False),
        ("approved", ("ok",), False),
        ("approved", ("unknown",), False),  # it may have gone
        ("approved", ("failed",), True),  # it surely did not
        ("approved", ("failed", "ok"), False),
        ("declined", (), False),
        ("declined", ("failed",), False),
        ("declined", ("unknown",), False),
        ("superseded", (), True),  # nothing went
        ("superseded", ("failed",), True),
        ("superseded", ("unknown",), False),
        ("superseded", ("ok",), False),
    ],
)
def test_every_card_state_decides_whether_an_offer_is_drafted(
    daemon: Daemon, state: str, outcomes: tuple[str, ...], again: bool
) -> None:
    space = project(daemon)
    who = creator(daemon, space, 1)
    kept_track(daemon, space, who, 1)
    card = web_card(daemon, space, who)
    if state != "waiting":
        stand(daemon, card, state, "2099-01-01T00:00:00Z")  # decided after the song was kept
    for outcome in outcomes:
        receipt(daemon, space, card, outcome)
    assert offers(daemon, space) == ([who] if again else [])


def test_a_declined_offer_rests_until_another_song_of_theirs_is_kept(daemon: Daemon) -> None:
    space = project(daemon)
    who = creator(daemon, space, 1)
    old = kept_track(daemon, space, who, 1)
    stand(daemon, web_card(daemon, space, who), "declined", "2030-01-01T00:00:00Z")
    assert offers(daemon, space) == []
    # the song that was offered about, kept again, is not another song
    track = daemon.records.latest(space, "track", old)[0]
    daemon.records.verdict(track["id"], {"verdict": "later"})
    track = daemon.records.latest(space, "track", old)[0]
    daemon.records.verdict(track["id"], {"verdict": "keep"})
    daemon.store.run("UPDATE records SET created = '2031-01-01T00:00:00Z' WHERE rev > 2")
    assert offers(daemon, space) == []
    new = kept_track(daemon, space, who, 2)
    daemon.store.run("UPDATE records SET created = '2031-01-01T00:00:00Z' WHERE key = ?", (new,))
    ctx = context(daemon, space, "outreach")
    outreach.run(ctx)
    assert [d["creator_key"] for d in ctx.drafts] == [who]
    assert "Song 2" in ctx.drafts[0]["context"]
    assert offers(daemon, space) == []  # the new card waits


def test_a_creator_the_twin_cannot_reach_is_named_and_the_others_go_on(daemon: Daemon) -> None:
    space = project(daemon)
    fine = creator(daemon, space, 1)
    mail = creator(daemon, space, 2, emails=["c2@creators.example"])
    for who in (fine, mail):
        kept_track(daemon, space, who, 1)
    ctx = context(daemon, space, "outreach")
    ctx.channels = {"comment"}
    outreach.run(ctx)
    assert [d["creator_key"] for d in ctx.drafts] == [fine]
    assert "Creator 2 (business mail)" in ctx.note and "Drafted 1 offer" in ctx.note
    assert "wait for the next run" not in ctx.note


def test_those_nobody_can_reach_do_not_use_up_the_runs_five(daemon: Daemon) -> None:
    space = project(daemon)
    reachable = creator(daemon, space, 0)
    kept_track(daemon, space, reachable, 1)
    for n in range(1, 7):
        kept_track(daemon, space, creator(daemon, space, n, emails=[f"c{n}@x.example"]), 1)
    ctx = context(daemon, space, "outreach")
    ctx.channels = {"comment"}
    outreach.run(ctx)
    assert [d["creator_key"] for d in ctx.drafts] == [reachable]
    assert "and 3 more" in ctx.note and len(ctx.note) <= 280


def test_when_nobody_can_be_reached_the_run_is_skipped_no_channel(daemon: Daemon) -> None:
    space = project(daemon)
    kept_track(daemon, space, creator(daemon, space, 1, emails=["c1@creators.example"]), 1)
    ctx = context(daemon, space, "outreach")
    ctx.channels = set()
    with pytest.raises(Skip) as skipped:
        outreach.run(ctx)
    assert skipped.value.reason == "no_channel"
    assert "Creator 1" in skipped.value.note and "add business mail" in skipped.value.note


def test_the_real_twin_tells_no_channel_from_no_twin(daemon: Daemon) -> None:
    space, _ = web_twin(daemon, ("comment",))
    who = creator(daemon, space, 1, emails=["c1@creators.example"])
    kept_track(daemon, space, who, 1)
    ctx = RunContext(daemon, space, routine(space, "outreach"), engine_of=lambda: DraftEngine())
    with pytest.raises(Skip) as skipped:
        outreach.run(ctx)
    assert skipped.value.reason == "no_channel"


def test_past_a_page_of_records_nothing_is_forgotten(daemon: Daemon) -> None:
    space = project(daemon)
    old = creator(daemon, space, 1)
    written = creator(daemon, space, 2)
    kept_track(daemon, space, old, 1)
    kept_track(daemon, space, written, 1)
    daemon.records.put(
        space, "thread", {"key": "t", "creator_key": written, "channel": "bio", "last_at": WHEN}, "person"
    )
    with daemon.records.batch():
        for n in range(501):
            daemon.records.put(
                space,
                "thread",
                {"key": f"f{n}", "creator_key": "x", "channel": "bio", "last_at": WHEN},
                "person",
            )
            kept_track(daemon, space, "https://x.example/c", n, verdict="pass")
    assert offers(daemon, space) == [old]
