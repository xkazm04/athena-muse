"""The redactor (ADR 0053), table by table: addresses, amounts, phone numbers and names become stable
stand-ins of their own shape; dates, times, the untrusted fence and plain words stay; the claim checker
reads the redacted words as it read the real ones."""

from __future__ import annotations

import pytest

from athena.connectors._fence import wrap_untrusted
from athena.replay.redact import Redactor, redact
from athena.twins import claims


@pytest.mark.parametrize(
    ("given", "expected"),
    [
        ("write to lumen@vale.example", "write to contact1@example.invalid"),
        ("Lumen.Vale+news@mail.vale.example!", "contact1@example.invalid!"),
        ("<m2@mail.example>", "<contact1@example.invalid>"),  # a Message-ID carries a domain
        ("a@x.example and A@X.example", "contact1@example.invalid and contact1@example.invalid"),
        ("a@x.example, b@y.example", "contact1@example.invalid, contact2@example.invalid"),
        ("no address here", "no address here"),
    ],
)
def test_addresses(given: str, expected: str) -> None:
    assert redact([given])[0] == [expected]


@pytest.mark.parametrize(
    ("given", "expected"),
    [
        ("it costs $1,200.00", "it costs $9001"),
        ("$1,200 or 1200 EUR", "$9001 or 9001 EUR"),  # one bare value, one stand-in
        ("2k USD then $ 300", "9001 USD then $ 9002"),
        ("€450 and £450", "€9001 and £9001"),
        ("300 dollars", "9001 dollars"),
        ("track 3 of 12", "track 3 of 12"),  # a number is not money
        # ADR 0057: the one parser finds them, one stand-in per exact value
        ("The price is USD 5000.", "The price is USD 9001."),  # a code before the number
        ("$1.5k or $1,500, not $15k", "$9001 or $9001, not $9002"),
        ("$50.99 then $50", "$9001 then $9002"),  # cents count
        ("€2 million or €2,000,000", "€9001 or €9001"),
        ("5 100 Kč", "9001 Kč"),
        ("€12,50 or 12,50 EUR, not €12.50", "€9001 or 9001 EUR, not €9002"),  # two readings: by notation
        ("ref 3cad12 or 12cad3", "ref 3cad12 or 12cad3"),  # a code inside a token marks nothing
    ],
)
def test_amounts(given: str, expected: str) -> None:
    assert redact([given])[0] == [expected]


@pytest.mark.parametrize(
    ("given", "expected"),
    [
        ("call +420 777 123 456", "call +1-555-0101"),
        ("call (555) 123-4567 now", "call +1-555-0101 now"),
        ("555.123.4567", "+1-555-0101"),
        ("order 123456789", "order +1-555-0101"),  # nine digits in a row read as a phone: the safe side
        ("on 2026-03-03 15:00", "on 2026-03-03 15:00"),
        ("on 03.12.2026 at 3pm", "on 03.12.2026 at 3pm"),
        ("from 10:00 to 12:30", "from 10:00 to 12:30"),
        ("room 1234567", "room 1234567"),  # too short
    ],
)
def test_phones_never_dates(given: str, expected: str) -> None:
    assert redact([given])[0] == [expected]


@pytest.mark.parametrize(
    ("given", "names", "expected"),
    [
        ("Hi Lumen, about Lumen Vale's track", ["Lumen Vale"], "Hi Person A, about Person A's track"),
        ("Vale here", ["Lumen Vale"], "Person A here"),
        ("Hi Mira, thanks", [], "Hi Person A, thanks"),
        ("Dear Mr Smith,", [], "Dear Mr Person A,"),
        ("Thanks again! hello Jo-Ann", [], "Thanks again! hello Person A"),
        ("Hi there, Thanks Friday works", [], "Hi there, Thanks Friday works"),
        ("Hi all", [], "Hi all"),
        ("Talk soon.\ncheers\nAlex", [], "Talk soon.\ncheers\nPerson A"),
        ("Best,\nSam Reed", [], "Best,\nPerson A"),
        ("Al said hi", ["Al Green"], "Al said hi"),  # a short part alone is not looked for
        ("from: lumen vale", ["lumen vale"], "from: lumen vale"),  # a lower-case header names no one
    ],
)
def test_names(given: str, names: list[str], expected: str) -> None:
    assert redact([given], names)[0] == [expected]


def test_one_stand_in_per_value_across_every_field_and_the_same_every_time() -> None:
    fields = [
        "from: Lumen Vale <lumen@vale.example>\n\nHi Alex, is $1,200 fine? Call +420 777 123 456.",
        "Alex <alex@studio.example> wrote: we said 1200 EUR",
        "Hi Lumen, $1,200 works. lumen@vale.example",
    ]
    first, counts = redact(fields, ["Lumen Vale", "Alex"])
    assert first == [
        "from: Person A <contact1@example.invalid>\n\nHi Person B, is $9001 fine? Call +1-555-0101.",
        "Person B <contact2@example.invalid> wrote: we said 9001 EUR",
        "Hi Person A, $9001 works. contact1@example.invalid",
    ]
    assert counts == {"addresses": 2, "phones": 1, "amounts": 1, "names": 2}
    assert redact(fields, ["Lumen Vale", "Alex"]) == (first, counts)  # stable: replays stay comparable


def test_the_fence_and_its_nonce_stay_whole() -> None:
    fenced = wrap_untrusted("Hi Lumen, $50 to lumen@vale.example", "gmail", nonce="0123456789abcdef")
    (out,), _ = redact([fenced])
    assert out.startswith("<<<gmail:0123456789abcdef\n") and out.endswith("\ngmail:0123456789abcdef>>>")
    assert "Hi Person A, $9001 to contact1@example.invalid" in out


def test_a_nonce_that_holds_a_currency_code_stays_whole() -> None:
    fenced = wrap_untrusted("Hi Lumen, $50 to lumen@vale.example", "gmail", nonce="3cad12aed45f0b1c")
    (out,), _ = redact([fenced])
    assert out.startswith("<<<gmail:3cad12aed45f0b1c\n") and out.endswith("\ngmail:3cad12aed45f0b1c>>>")
    assert "$9001" in out


def test_counts_name_only_what_was_replaced() -> None:
    redactor = Redactor()
    redactor.learn(["Nobody Here"], ["plain words"])
    assert redactor.text("plain words") == "plain words"
    assert redactor.counts() == {"addresses": 0, "phones": 0, "amounts": 0, "names": 0}


def test_the_claim_checker_reads_the_stand_ins_as_it_read_the_values() -> None:
    """An amount the person said grounds the same amount in the draft after redaction; an amount only
    the other side named still does not; an address the conversation never named is still flagged."""
    mine = "Offer them $1,200 for the feature"
    theirs = "We usually ask $2,500. Write to lumen@vale.example"
    draft_ok = "Happy to offer $1,200 for it."
    draft_theirs = "Sure, $2,500 it is. I'll write to boss@other.example"
    (r_mine, r_theirs, r_ok, r_bad), _ = redact([mine, theirs, draft_ok, draft_theirs])
    ground = claims.grounds([r_mine], [r_theirs], ["contact1@example.invalid"])
    assert claims.unsupported(r_ok, ground) == []
    found = claims.unsupported(r_bad, ground)
    assert any(line.startswith("It names an amount you have not given") for line in found)
    assert any(line.startswith("It names an address or a link") for line in found)
    # and before redaction the same lines were found
    raw = claims.unsupported(draft_theirs, claims.grounds([mine], [theirs], ["lumen@vale.example"]))
    assert [line.split(":")[0] for line in raw] == [line.split(":")[0] for line in found]


def test_the_claim_checker_reads_currencies_and_agreements_the_same_after_redaction() -> None:
    """ADR 0057: the redactor finds what the checker finds (a code before the number too), and a
    stand-in keeps the currency, so the same lines come out before and after."""
    mine = "Offer them USD 5,000. Never go above EUR 4,000."
    theirs = "We ask EUR 4,000, delivered by March 3."
    drafts = ["It is USD 5,000.", "It is EUR 5,000.", "Agreed, EUR 4,000 works.", "It is $5k."]
    fields = [mine, theirs, *drafts]
    redacted, counts = redact(fields)
    assert counts["amounts"] == 2  # 5000 and 4000, whatever their notation and currency
    assert "USD" in redacted[0] and "5,000" not in redacted[0]

    def lines(texts: list[str]) -> list[list[str]]:
        ground = claims.grounds([texts[0]], [texts[1]], [])
        return [[line.split(":")[0] for line in claims.unsupported(d, ground)] for d in texts[2:]]

    assert (
        lines(fields)
        == lines(redacted)
        == [
            [],
            ["It names an amount you have not given"],
            ["It names an amount you have not given", "It agrees to terms only they stated"],
            [],  # `$` may be US dollars: the person's USD 5,000 grounds it
        ]
    )
