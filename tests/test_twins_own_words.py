"""Whose words a sent mail holds (ADR 0111): its own_words end where somebody else's begin, however the
mail program that wrote it marks a quotation. The mails are made up; their shapes are those of the programs.
"""

from __future__ import annotations

import time

import pytest

from athena.connectors.providers import slack
from athena.twins.reach import own_words

THEIRS = "The doctor says the scan is fine, but please do not tell mother yet."
LINE = "_" * 32
#: Outlook writes a line and a block of headers over the mail it answers, and marks no line of it.
OUTLOOK = (
    f"{LINE}\r\nFrom: Jana Novak <jana@example.com>\r\nSent: Monday, December 21, 2026 9:12 AM\r\n"
    f"To: Alex <alex@example.com>\r\nSubject: The scan\r\n\r\n{THEIRS}\r\n"
)

QUOTATIONS = {
    "Outlook": OUTLOOK,
    "Outlook without its line": OUTLOOK.removeprefix(f"{LINE}\r\n"),
    "Outlook in German": (
        "Von: Jana Novak <jana@example.com>\r\nGesendet: Montag, 21. Dezember 2026 09:12\r\nAn: Alex\r\n"
        f"Betreff: Befund\r\n\r\n{THEIRS}"
    ),
    "Outlook in Czech, with a copy": (
        "Od: Jana Nováková <jana@example.com>\r\nOdesláno: pondělí 21. prosince 2026 9:12\r\nKomu: Alex\r\n"
        f"Kopie: Petr\r\nPředmět: Nález\r\n\r\n{THEIRS}"
    ),
    "Outlook in Arabic": (
        f"من: Jana <jana@example.com>\nتم الإرسال: 21 ديسمبر 2026\nإلى: Alex\nالموضوع: الفحص\n\n{THEIRS}"  # noqa: RUF001
    ),
    "Outlook on a phone, in bold": (
        f"{LINE}\n*From:* Jana <jana@example.com>\n*Sent:* Monday\n*To:* Alex\n*Subject:* The scan\n\n"
        f"{THEIRS}"
    ),
    "Outlook's line over words nobody listed": f"{LINE}\nFeladó: Jana\nTárgy: valami\n\n{THEIRS}",
    "an old Outlook": f"-----Original Message-----\nFrom: Jana\nSubject: The scan\n\n{THEIRS}",
    "an old Outlook in German": f"-----Ursprüngliche Nachricht-----\nVon: Jana\n\n{THEIRS}",
    "Gmail": f"On Mon, Dec 21, 2026 at 9:12 AM Jana <jana@example.com> wrote:\n\n> {THEIRS}\n",
    "Gmail, broken in two": (
        f"On Mon, Dec 21, 2026 at 9:12 AM Jana Novakova-Whittaker <jana@example.com>\nwrote:\n\n> {THEIRS}\n"
    ),
    "Gmail in Czech": (
        f"po 21. 12. 2026 v 9:12 odesílatel Jana Nováková <jana@example.com> napsal:\r\n\r\n> {THEIRS}\r\n"
    ),
    "Gmail in French, broken in two": (
        f"Le lun. 21 déc. 2026 à 09:12, Jana Nováková <jana@example.com> a\nécrit :\n\n> {THEIRS}"
    ),
    "Gmail in a language nobody listed": f"Hétfőn, 2026. dec. 21-én Jana ezt írta:\n\n> {THEIRS}",
    "a mail handed on in Gmail": (
        "---------- Forwarded message ---------\r\nFrom: Jana <jana@example.com>\r\n"
        f"Date: Mon, Dec 21, 2026\r\nSubject: The scan\r\nTo: Alex\r\n\r\n{THEIRS}"
    ),
    "a mail handed on in Apple Mail": (
        f"Begin forwarded message:\n\nFrom: Jana <jana@example.com>\nSubject: The scan\nTo: Alex\n\n{THEIRS}"
    ),
    "Apple Mail in German, no line marked": (
        f"Am 21.12.2026 um 09:12 schrieb Jana <jana@example.com>:\n\n{THEIRS}"
    ),
    "in Arabic": f"في 21 ديسمبر 2026، كتبت Jana <jana@example.com>:\n\n> {THEIRS}",
    "lines only": f"> {THEIRS}\n> and more",
}


@pytest.mark.parametrize("quotation", QUOTATIONS.values(), ids=QUOTATIONS.keys())
def test_a_mail_s_own_words_end_where_somebody_else_s_begin(quotation: str) -> None:
    mine = "Thanks, Friday works.\r\n\r\nAlex"
    assert own_words(f"{mine}\r\n\r\n{quotation}") == "Thanks, Friday works.\n\nAlex"
    assert own_words(quotation) == ""  # a mail handed on without a word holds none


@pytest.mark.parametrize(
    "mine",
    [
        "Here is the plan:\nFrom: Prague\nTo: Vienna\nBring: water\n\nSee you there,\nAlex",
        "Two things:\n- the keys\n- the cat\n\nLove, A",
        "First part\n---\nSecond part\n-- \nAlex",
        "I read what you wrote: it is lovely.\nAnd thanks for the 2 books.",
        "She wrote:\nthat it is done.",
        "a line with 3 > 2 in it\nand another",
        "Name: ______________________\nDate: ______________________",
        "",
    ],
)
def test_what_only_looks_like_a_quotation_stays(mine: str) -> None:
    assert own_words(mine) == mine


@pytest.mark.parametrize("sign", ["Sent from my iPhone", "Get Outlook for iOS", "Odesláno z iPhonu"])
def test_what_a_phone_signs_with_is_not_theirs_either(sign: str) -> None:
    assert own_words(f"Running late, ten minutes.\n\n{sign}\n\n{OUTLOOK}") == "Running late, ten minutes."


def test_a_very_long_mail_is_cut_at_once() -> None:
    """A mail is anybody's text: no shape of it may keep the daemon busy."""
    started = time.perf_counter()
    for text in (
        ("word " * 30 + "2026 @ x\n") * 4000,
        "a1" * 200_000,
        "From: x\n" * 20_000,
        ("wrote " * 40 + "\n") * 4000,
        "-" * 200_000,
        "_" * 200_000,
        "- " * 100_000,
    ):
        own_words(text)
    assert time.perf_counter() - started < 5


@pytest.mark.parametrize(
    ("said", "own"),
    [
        ("yes, let's do it", "yes, let's do it"),
        ("&gt; can you come at nine?\nyes, see you there", "yes, see you there"),
        ("sure\n> can you come?\nand bring the cat", "sure\nand bring the cat"),
        ("this one:\n&gt;&gt;&gt; all of it is theirs\nand this too", "this one:\n"),
        ("3 &gt; 2, always", "3 &gt; 2, always"),
    ],
)
def test_a_line_quoted_on_slack_is_somebody_else_s(said: str, own: str) -> None:
    assert slack.own(said) == own
