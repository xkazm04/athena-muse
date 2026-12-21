# 0057 - Money reads one way, and a claim stands only on the same fact

Status: accepted; amends [0042](0042-records-carry-their-origin-and-their-units.md) (how money's digits are read)
Date: 2026-12-21

## Context

Three readers of money grew apart. `money.py` read a record's fee ([ADR 0042](0042-records-carry-their-origin-and-their-units.md)), the claim checker had its own pattern and its own `_amount` ([ADR 0037](0037-a-twin-drafts-claims-are-checked-in-code.md)), and the redactor borrowed the checker's private pair ([ADR 0053](0053-the-drafts-the-person-judged-are-kept-redacted-as-examples.md)). Two reviews of the overnight work found them wrong in ways that change a person's money (reproduced in this session):

- The checker read `$1.5k`, `$15k` and `$1,5k` all as 15000. A draft offering a tenth of the person's figure counted as grounded and could go on Auto.
- It dropped two-digit cents, so `$50.99` stood on `$50`.
- It did not see a code before the number: "The price is USD 5000." named no amount at all.
- `money.py` removed every comma, so `EUR 12,50` and `12,50 CZK` were kept as 1250.

The product rule is to refuse what cannot be read without a guess. ADR 0042 already does that for the currency; it did not do it for the digits.

## Decision

1. **One parser, `athena/money.py`, reads every amount.** Records, the senses, the claim checker and the redactor all use it.
   - `number(digits)` gives the exact `Decimal` or refuses.
   - `read(value, context)` gives `(Decimal, ISO code)` for one value. `parse` is the same as a float, for a record's JSON body.
   - `find(text)` gives every amount of money in prose, each with its value, the currencies its marker may mean, and its span.
2. **The digits read one way or are refused.**
   - `,` and `.` are told apart by their places, and a space only ever groups.
   - With a mark of each kind, the last is the decimal mark and the others group in threes: `1,200.50` and `1.200,50` are both 1200.50.
   - One `,` before three digits groups (`1,200`). One `.` that cannot be a group is the decimal mark (`12.50`, `0.500`, `1234.567`).
   - What could mean two numbers is refused, and the refusal names both: `12,50` "could mean 12.50 or 1250", `1.200` "could mean 1.2 or 1200". So is grouping that is not in threes (`1,2,3`, `1,20,000`).
3. **A scale applies after the decimals.** `k`, `thousand`, `m`, `mn`, `million`, `bn` and `billion` multiply the exact value: `1.5k` is 1500, `0.5m` is 500000.
4. **In prose, money is a number with a currency marker** before or after it: a code (`USD 5000`, `5000 USD`), a symbol (`€`, `US$`, `Kč`), or a word (`dollars`, `euros`).
   - A number with no marker (`120 chairs`, `in 3 days`) is not money.
   - Both markers together must agree: `$500 USD` is US dollars, `€500 USD` is refused.
   - A code that is also an English word counts only in capitals (`3 TRY`, never "give it 3 try").
   - A space groups in prose only when a marker follows (`5 100 Kč`), so `$5 100 times` is $5.
5. **What was stored stays as it was.** A record keeps its amount as a number. It is never read again from text, so a fee kept before this decision reads back unchanged and survives a later revision. Only new text that reads two ways is refused.

## Consequences

- An extraction or a person writing `12,50` gets a refusal in plain words, and writes `12.50` or `1,250`.
- `1.200,00 €` and `CZK 1 200` are now accepted. The old parser refused the first and read the second the same way.
- The claim checker compares amounts as exact values. Cents count, so `$50.99` no longer stands on `$50`. A code before the number is seen. An amount whose digits read two ways compares by its notation, so only the same notation grounds it.
- Records hold floats on the wire as before. The exact `Decimal` is the parser's, not the body's.
- Amounts in words ("fifty euros") and a range's second number (`$1,200–1,500`) are still not read.

Tests: `tests/test_money.py` (77 notations: numbers, prose and single values), `tests/test_records_origin.py` (refused and kept fees), `tests/test_twin_claims.py` (`$1.5k` against `$15k`).
