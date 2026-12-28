"""What a model wrote, as plain text (ADR 0101, lab/plain.py): marks that surround words go, and nothing
that only looks like one does."""

from __future__ import annotations

import pytest

from athena.lab.plain import LONG, cut, plain, plain_all, shortened


@pytest.mark.parametrize(
    ("text", "read"),
    [
        ("**A bell**: it _rings_ at `five`.", "A bell: it rings at five."),
        ("***All*** and __bold__ and *so* and ``c`d``", "All and bold and so and c`d"),
        ("**a *b* c**, (_d_)", "a b c, (d)"),
        ("## Ideas\nThe **first** one", "Ideas. The first one"),
        ("Four ideas:\n1. **The oath**\n2. **The moon** pays.", "Four ideas: The oath. The moon pays."),
        ("- A lamp\n- A bell", "A lamp. A bell"),
        ("* A lamp\n\n* A bell!", "A lamp. A bell!"),
        ("1) A lamp", "A lamp"),
        ("这是**重点**内容", "这是重点内容"),
        ("**https://a.example/x**", "https://a.example/x"),
    ],
)
def test_marks_around_words_and_before_lines_go(text: str, read: str) -> None:
    assert plain(text) == read and plain(read) == read


@pytest.mark.parametrize(
    "text",
    [
        "snake_case, a_b_c and p_x",
        "https://a.example/_x_/*y*/b_c_ and www.a.example/_x_/",
        "2*3*4 or 2 * 3 * 4",
        "free* on Sundays*",
        "***** five stars",
        "a **b",
        "24. December",
        "1. Mai",
        "- 5 degrees",
        "# of players",
        "#1 is first",
        "C# and F#",
    ],
)
def test_what_only_looks_like_a_mark_stays(text: str) -> None:
    assert plain(text) == text


def test_every_text_of_an_answer_is_read_plain_and_no_name_or_number_is_touched() -> None:
    made = {"asks": [{"ask": "*Rye*?", "id": "a_b_c", "n": 2, "ok": True, "none": None}], "_said_": "`x`"}
    assert plain_all(made) == {
        "asks": [{"ask": "Rye?", "id": "a_b_c", "n": 2, "ok": True, "none": None}],
        "_said_": "x",
    }


def test_marks_without_end_cost_nothing() -> None:
    for bad in ("_x ", "*x ", "`x ", "**x ", "**", "https://"):
        plain((bad * LONG)[:LONG])  # done, and quickly


def test_a_text_that_is_too_long_ends_with_its_last_whole_sentence_that_fits() -> None:
    three = "It is free now, e.g. on 24. December. It opens at 7.30 for all! And that is the third."
    assert cut(three, 200) == three
    assert cut(three, 80) == "It is free now, e.g. on 24. December. It opens at 7.30 for all!"
    assert cut(three, 50) == "It is free now, e.g. on 24. December."
    assert cut(three, 20) == "It is free now…" and len(cut("x" * 30, 20)) == 20
    assert cut("هل هذا جيد؟ نعم، هذا جيد جدا لكل الجيران.", 20) == "هل هذا جيد؟"
    assert shortened("How the game looks", 12) == "How the…"


def test_a_title_before_a_name_ends_no_sentence() -> None:
    from athena.lab.plain import sentences

    assert sentences("Two desks share Dr. Hallam's times. Is Mrs. Ito told, e.g. by Prof. Lind? No. We ask.") == 4
    assert sentences("It opens on 24. December. Then we rest.") == 2
