"""What `scripts/lab_table.mjs` puts on its table: a drawn design with all that its eight jobs need."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

from athena.app import Daemon
from athena.errors import ApiError
from athena.lab import session

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

import lab_try


@pytest.mark.parametrize("which", list(lab_try.FRONT))
def test_a_drawn_design_lies_there_whole_and_what_is_done_to_it_goes_back(which: str, tmp_path: Path) -> None:
    made = json.loads((lab_try.DRAWN / f"{which}.json").read_text(encoding="utf-8"))
    ((name, space),) = lab_try.lay(tmp_path / "data", which).items()
    daemon = Daemon.open(tmp_path / "data", peers=False)
    try:
        lab = session.view(daemon, space)
        assert (name, lab["name"]) == (made["name"], made["name"])
        for part in ("areas", "points", "links"):
            assert lab[part] == made[part]  # type: ignore[literal-required]
        assert [i["id"] for i in lab["ideas"]] == [i["id"] for i in made["ideas"]]
        assert any(p["state"] == "draft" for p in lab["points"]) and len(lab["clashes"]) == 1

        ask = lab["asks"][0]
        assert ask["id"] == lab_try.FRONT[which] and len(ask["options"]) == 3
        assert sorted(a["id"] for a in lab["asks"]) == sorted(a["id"] for a in made["asks"])
        # nothing is behind the beginning, and nothing of hers is too old to be taken
        with pytest.raises(ApiError):
            session.undo(daemon, space)
        moved = session.answer(daemon, space, ask["id"], ask["options"][1]["id"])
        assert moved["round"]["changed"] and "dropped" not in moved["round"]
        assert lab_try.FRONT[which] not in {a["id"] for a in moved["lab"]["asks"]}
        back = session.undo(daemon, space)["lab"]
        assert (back["points"], back["links"], back["clashes"]) == (
            lab["points"],
            lab["links"],
            lab["clashes"],
        )
        for idea in lab["ideas"]:
            # one of them names a decision the drawn file has no more, so not all of it can come
            assert {c["what"] for c in session.idea(daemon, space, idea["id"], take=True)["round"]["changed"]}
    finally:
        daemon.store.close()
