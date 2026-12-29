"""How a figure is said, held to the table of the page's twin as well (`tests/pages/spoken.test.mjs`)."""

import json
from pathlib import Path

from athena.pages import spoken

TABLE = json.loads((Path(__file__).parent / "pages" / "spoken.json").read_text(encoding="utf-8"))


def test_the_daemon_says_a_figure_as_the_page_does() -> None:
    own = TABLE["stand"]
    assert {k: spoken.loose(own, k) for k in TABLE["loose"]} == TABLE["loose"]
    for c in TABLE["beside"]:
        assert spoken.beside(own, c["key"], c["values"], c["figures"]) == c["are"]
    assert {k: spoken.harder(own, k) for k in TABLE["harder"]} == TABLE["harder"]
    for n, others, said, digits, about, *way in TABLE["near"]:
        assert tuple(spoken.near(n, others, *way)) == (said, digits, about), n
    for text, name, number, about, language, said in TABLE["put"]:
        assert spoken.put(text, name, number, about, language) == said
    for key, n, is_ in TABLE["said"]:
        now = spoken.said(own, key, {}, {key: n})
        assert (None if now is None else list(now)) == is_, (key, n)
