"""One money parser (ADR 0057, under ADR 0042): every notation reads one exact way or is refused.

The table is the contract the records, the senses, the claim checker and the redactor share: `,` and
`.` told apart by their places, a scale applied after the decimals, a number with no currency marker
never money, and what reads two ways refused rather than guessed."""

from __future__ import annotations

from decimal import Decimal

import pytest

from athena.money import MoneyError, bare, find, number, parse, read

#: (as printed, its exact value as `bare` writes it, or None when it reads two ways and is refused)
NUMBERS: list[tuple[str, str | None]] = [
    ("1200", "1200"),
    ("50", "50"),
    ("0", "0"),
    ("1,200", "1200"),
    ("1,200.00", "1200"),
    ("1,200.50", "1200.5"),
    ("1,234,567.89", "1234567.89"),
    ("1,200,000", "1200000"),
    ("1.200,00", "1200"),
    ("1.200,50", "1200.5"),
    ("1.200.000", "1200000"),
    ("1.200.000,50", "1200000.5"),
    ("1 200", "1200"),
    ("1\u00a0200", "1200"),  # a no-break space groups
    ("1\u202f200,50", "1200.5"),  # a narrow one too, before a decimal comma
    ("1 200.50", "1200.5"),
    ("12.50", "12.5"),
    ("1.5", "1.5"),
    ("0.5", "0.5"),
    ("0.500", "0.5"),  # a lone 0 never heads a group of three
    ("1234.567", "1234.567"),  # neither does a head of four digits
    # two readings: refused, never guessed
    ("12,50", None),  # 12.50 or 1250
    ("1,5", None),
    ("0,50", None),
    ("1.200", None),  # 1.2 or 1200
    ("1234,567", None),
    # grouping not in threes, or mixed: refused
    ("1,2,3", None),
    ("1,20,000", None),
    ("12,345,67", None),
    ("1.200,000.50", None),
    ("1,200 300", None),
    ("1.2.3", None),
]


@pytest.mark.parametrize(("printed", "value"), NUMBERS)
def test_a_number_reads_one_way_or_is_refused(printed: str, value: str | None) -> None:
    if value is None:
        with pytest.raises(MoneyError, match=r"could mean|not grouped in threes"):
            number(printed)
    else:
        assert bare(number(printed)) == value


def test_a_refusal_says_both_readings() -> None:
    with pytest.raises(MoneyError, match=r"^12,50 could mean 12\.50 or 1250; write it so it reads one way"):
        number("12,50")
    with pytest.raises(MoneyError, match=r"^1\.200 could mean 1\.2 or 1200;"):
        number("1.200")


#: (text, every amount of money in it as (as written, value, currencies), value None when refused)
PROSE: list[tuple[str, list[tuple[str, str | None, tuple[str, ...]]]]] = [
    # a scale applies after the decimals
    ("We can offer $1.5k.", [("$1.5k", "1500", ("USD", "CAD", "AUD", "NZD", "HKD", "SGD", "MXN"))]),
    ("We can offer $15k.", [("$15k", "15000", ("USD", "CAD", "AUD", "NZD", "HKD", "SGD", "MXN"))]),
    ("2m EUR", [("2m EUR", "2000000", ("EUR",))]),
    ("0.5m EUR", [("0.5m EUR", "500000", ("EUR",))]),
    ("1.5m USD", [("1.5m USD", "1500000", ("USD",))]),
    ("€2 million", [("€2 million", "2000000", ("EUR",))]),
    ("€1,200k", [("€1,200k", "1200000", ("EUR",))]),
    ("1,5k EUR", [("1,5k EUR", None, ("EUR",))]),  # 1.5k or 15k: refused
    ("€1.200k", [("€1.200k", None, ("EUR",))]),
    # a code before or after, a symbol, a word
    ("The price is USD 5000.", [("USD 5000", "5000", ("USD",))]),
    ("5000 USD", [("5000 USD", "5000", ("USD",))]),
    ("EUR 12,50", [("EUR 12,50", None, ("EUR",))]),
    ("12,50 CZK", [("12,50 CZK", None, ("CZK",))]),
    ("EUR 12.50", [("EUR 12.50", "12.5", ("EUR",))]),
    ("1.200,00 €", [("1.200,00 €", "1200", ("EUR",))]),
    ("1 200 Kč", [("1 200 Kč", "1200", ("CZK",))]),
    ("1500 Kč", [("1500 Kč", "1500", ("CZK",))]),
    ("€450 and £450", [("€450", "450", ("EUR",)), ("£450", "450", ("GBP",))]),
    ("US$ 40 or C$40", [("US$ 40", "40", ("USD",)), ("C$40", "40", ("CAD",))]),
    ("CHF 9.50", [("CHF 9.50", "9.5", ("CHF",))]),
    ("50 euros", [("50 euros", "50", ("EUR",))]),
    ("100 kr", [("100 kr", "100", ("SEK", "NOK", "DKK"))]),
    ("$500 USD", [("$500 USD", "500", ("USD",))]),  # both markers: what both may mean
    ("€500 USD", [("€500 USD", None, ())]),  # two currencies: refused
    ("costs 3 TRY", [("3 TRY", "3", ("TRY",))]),
    # not money
    ("We need 120 chairs", []),
    ("in 3 days", []),
    ("give it 3 try", []),  # a code that is also a word counts only in capitals
    ("track 3 of 12", []),
    ("v2 EUR", []),
    ("nonce 3cad12aed45 or 12cad3", []),  # a code inside a token marks nothing
    # a space groups only before a marker that follows
    ("pay $5 100 times", [("$5", "5", ("USD", "CAD", "AUD", "NZD", "HKD", "SGD", "MXN"))]),
    ("5 100 Kč", [("5 100 Kč", "5100", ("CZK",))]),
]


@pytest.mark.parametrize(("text", "expected"), PROSE)
def test_every_amount_in_a_text_is_found_with_its_currency(
    text: str, expected: list[tuple[str, str | None, tuple[str, ...]]]
) -> None:
    found = find(text)
    read_as = [(f.said, bare(f.amount) if f.amount is not None else None, f.currencies) for f in found]
    assert read_as == expected
    for f in found:
        assert text[f.span[0] : f.span[1]].split() == f.said.split()
        assert (f.amount is None) == (f.problem is not None)


def test_a_refused_amount_compares_by_its_notation() -> None:
    (one,) = find("EUR 12,50")
    (two,) = find("12,50 EUR")
    assert one.value == two.value == "12,50" and one.amount is None
    assert find("€1.5k")[0].value == find("€1,500")[0].value == "1500"
    (found,) = find("Sum: $1.5k now")
    assert "Sum: $1.5k now"[found.number[0] : found.number[1]] == "1.5k"


@pytest.mark.parametrize(
    ("value", "context", "expected"),
    [
        ("€1,200", None, (Decimal("1200"), "EUR")),
        ("1.200,50 €", None, (Decimal("1200.50"), "EUR")),
        ("1 200 GBP", None, (Decimal("1200"), "GBP")),
        ("€1.5k", None, (Decimal("1500"), "EUR")),
        ("$500 USD", None, (Decimal("500"), "USD")),
        ("$300", "USD", (Decimal("300"), "USD")),
        (40, "CAD", (Decimal("40"), "CAD")),
    ],
)
def test_one_value_reads_exactly(value: object, context: str | None, expected: tuple[Decimal, str]) -> None:
    assert read(value, context) == expected
    assert parse(value, context) == (float(expected[0]), expected[1])


@pytest.mark.parametrize(
    ("value", "said"),
    [
        ("EUR 12,50", "12,50 could mean 12.50 or 1250"),
        ("12,50 CZK", "12,50 could mean 12.50 or 1250"),
        ("€1.200", "1.200 could mean 1.2 or 1200"),
        ("€1,2,3", "not grouped in threes"),
        ("€500 USD", "names two currencies"),
        ("$50", "could be any of USD"),
    ],
)
def test_one_value_that_reads_two_ways_is_refused(value: str, said: str) -> None:
    with pytest.raises(MoneyError, match=said):
        read(value)
