"""A proposed brief is signed over the brief as it was shown: one changed since is never put back."""

from __future__ import annotations

import pytest

from athena import briefs
from athena.app import Daemon
from athena.errors import ApiError
from athena.turn import execute


@pytest.fixture
def signing(daemon: Daemon) -> Daemon:
    daemon.gate.set_executor(lambda card: execute(daemon, card))
    return daemon


def _filed(d: Daemon, *, old: bool = False) -> tuple[str, str]:
    space = d.spaces.create({"name": "Tea", "brief": "Grow tea"})["id"]
    args = {"brief": "Grow better tea"} if old else briefs.propose(d, space, "Grow better tea")
    return space, d.gate.file(space, "propose_brief", args, "Change the brief")["id"]


def test_the_card_keeps_the_brief_as_it_was_filed_over(signing: Daemon) -> None:
    space, card_id = _filed(signing)
    assert signing.gate.get(card_id)["args"] == {"brief": "Grow better tea", "was": "Grow tea"}
    assert signing.gate.resolve(card_id, "approve")["state"] == "approved"
    assert signing.spaces.get(space)["brief"] == "Grow better tea"


def test_a_brief_changed_since_filing_is_shown_before_it_is_replaced(signing: Daemon) -> None:
    space, card_id = _filed(signing)
    signing.spaces.update(space, {"brief": "Grow coffee"})
    with pytest.raises(ApiError, match="changed after this card was made") as refused:
        signing.gate.resolve(card_id, "approve")
    assert refused.value.code is not None and refused.value.code["code"] == "cards.brief.moved"
    card = signing.gate.get(card_id)
    assert card["state"] == "waiting"
    assert card["args"] == {"brief": "Grow better tea", "was": "Grow coffee", "moved": True}
    assert signing.spaces.get(space)["brief"] == "Grow coffee"
    signing.spaces.update(space, {"brief": "Grow cocoa"})
    with pytest.raises(ApiError, match="changed after this card was made"):
        signing.gate.resolve(card_id, "approve")
    assert signing.gate.resolve(card_id, "approve")["state"] == "approved"
    assert signing.spaces.get(space)["brief"] == "Grow better tea"


def test_a_card_filed_before_it_kept_the_old_brief_is_shown_once_when_the_project_changed(
    signing: Daemon,
) -> None:
    space, card_id = _filed(signing, old=True)
    signing.store.run("UPDATE cards SET created = ?", ("2026-12-01T10:00:00Z",))
    signing.spaces.update(space, {"brief": "Grow coffee"})
    with pytest.raises(ApiError, match="changed after this card was made"):
        signing.gate.resolve(card_id, "approve")
    assert signing.spaces.get(space)["brief"] == "Grow coffee"
    assert signing.gate.resolve(card_id, "approve")["state"] == "approved"


def test_a_card_filed_before_it_kept_the_old_brief_signs_when_nothing_changed(signing: Daemon) -> None:
    space, card_id = _filed(signing, old=True)
    signing.store.run("UPDATE spaces SET updated = ?", ("2026-12-01T10:00:00Z",))
    assert signing.gate.resolve(card_id, "approve")["state"] == "approved"
    assert signing.spaces.get(space)["brief"] == "Grow better tea"
