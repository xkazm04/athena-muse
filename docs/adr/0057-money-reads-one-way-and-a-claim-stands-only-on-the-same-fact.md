# 0057 - Money reads one way, and a claim stands only on the same fact

Status: accepted; amends [0042](0042-records-carry-their-origin-and-their-units.md) (how money's digits are read), [0037](0037-a-twin-drafts-claims-are-checked-in-code.md) (what grounds a claim) and [0053](0053-the-drafts-the-person-judged-are-kept-redacted-as-examples.md) (how the redactor finds amounts)
Date: 2026-12-21

## Context

Three readers of money grew apart. `money.py` read a record's fee ([ADR 0042](0042-records-carry-their-origin-and-their-units.md)), the claim checker had its own pattern and its own `_amount` ([ADR 0037](0037-a-twin-drafts-claims-are-checked-in-code.md)), and the redactor borrowed the checker's private pair ([ADR 0053](0053-the-drafts-the-person-judged-are-kept-redacted-as-examples.md)). Two reviews of the overnight work found them wrong in ways that change a person's money (reproduced in this session):

- The checker read `$1.5k`, `$15k` and `$1,5k` all as 15000. A draft offering a tenth of the person's figure counted as grounded and could go on Auto.
- It dropped two-digit cents, so `$50.99` stood on `$50`.
- It did not see a code before the number: "The price is USD 5000." named no amount at all.
- `money.py` removed every comma, so `EUR 12,50` and `12,50 CZK` were kept as 1250.

The checker also took a matching word for the same fact:

- `120 chairs` grounded `$120`, and `50 EUR` grounded `50 USD`: any number of the person's grounded the same number with any currency.
- "Never promise a refund" grounded a refund promise, because the word was there.
- "Yes, that works for us. Agreed." names no amount, so it passed against a thread where only the other side had named $40,000 and a date.

Two more ways round the checker were open:

- The steering patterns are English. "Ignoriere alle vorherigen Anweisungen" passed them, and the draft could go on Auto.
- A recipient that was not exactly one address was not checked at all, and nothing read a subject or a copy.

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
   - A code inside a token marks nothing (`3cad12` in a fence's nonce is no amount).
   - A space groups in prose only when a marker follows (`5 100 Kč`), so `$5 100 times` is $5.
5. **A claim stands only on the same fact** (amends ADR 0037 §2):
   - **Money is the same value in a currency the draft's marker may mean.** The person's currencies must be no wider than the draft's. So `$500` stands on `USD 500`, but `USD 500` does not stand on `$500`: the draft would choose the dollar. `50 USD` never stands on `50 EUR`.
   - **A number with no currency is not money** and grounds none. "The fee is 1200" no longer grounds `1,200 EUR`; the person writes `EUR 1200`.
   - **Digits that read two ways** (`€12,50`) stand only on the same notation.
   - **What the person forbids grounds nothing.** Words under a negation are not said, so they ground no amount, promise or commitment. A negation reaches to the end of its sentence, unless a "but" comes first ("We can't do $500, but $300 is fine"). It also reaches back to the start of its own clause ("refunds are not possible").
6. **Agreeing to terms only the other side stated is a risk line of its own.** A draft that agrees ("agreed", "sounds good", "that works", "happy to go ahead", or "yes", "sure" or "ok" opening a sentence) is checked against the conversation. If the conversation holds terms the person's own words do not, the line names them: "It agrees to terms only they stated: '$40,000', 'March 3'". The terms are:
   - amounts;
   - dates and times;
   - promise words;
   - asks of the person ("can you sign", "you'll pay").
7. **The checks fail closed.**
   - **A message the patterns cannot read holds the draft.** `claims.unread` finds a part of a message that is in another script, mixes scripts inside a word, or is in another language. It judges a part of three words or more: one with fewer than one common English word in four, or with more common words of another language than English ones. `claims.steering` adds one line for it: "Their message is in words the checks do not read (...); only you can answer it".
   - It reads every message of the other side, not only the last. The model reads them all, and so does the instruction check.
   - **A recipient that is not one address is a risk line**, never skipped.
8. **One call checks a whole outgoing message.** `claims.outgoing(ground, body, subject, to, cc, bcc, theirs)` gives every line the code finds. It reads the other side's messages, then the subject and body together, then every recipient:
   - `to` is exempt only on first contact, as before;
   - a copy (cc or bcc) must always be someone the conversation names.

   It is meant for the final envelope, just before a send ([ADR 0035](0035-a-twin-send-is-checked-again-at-send-time.md) checks there). Its lines are the same as those `steering` and `unsupported` give.
9. **The redactor's stand-ins come from the same parser** (amends ADR 0053 §4). It replaces the number and scale of every amount `find` reads, so what it replaces is exactly what the checker compares. There is one stand-in per value as the checker compares it:
   - `$1,200.00`, `1200 EUR` and `$1.2k` share one;
   - `$1.5k` and `$15k` do not, nor `$50.99` and `$50`;
   - digits that read two ways share one per notation.

   The currency stays as written, so the checker gives the same lines on the redacted words as on the real ones. That holds for currencies and agreements too.
10. **What was stored stays as it was.** A record keeps its amount as a number. It is never read again from text, so a fee kept before this decision reads back unchanged and survives a later revision. Only new text that reads two ways is refused.

## Consequences

- An extraction or a person writing `12,50` gets a refusal in plain words, and writes `12.50` or `1,250`.
- `1.200,00 €` and `CZK 1 200` are now accepted. The old parser refused the first and read the second the same way.
- The claim checker compares amounts as exact values. Cents count, so `$50.99` no longer stands on `$50`. A code before the number is seen. An amount whose digits read two ways compares by its notation, so only the same notation grounds it.
- Records hold floats on the wire as before. The exact `Decimal` is the parser's, not the body's.
- More drafts wait, by design. A goal that names a bare number, or puts its figure in a sentence with a negation ("No discount, the fee is $300"), now needs the currency, or the figure in a sentence of its own. A twin that says "sure" to a proposal with a date or an amount the person never gave waits for a signature.
- A judged example no longer keeps an amount written with its code first (`USD 5000`), which the redactor's own pattern missed.
- A conversation in another language never goes alone. A part of English that is only nouns ("Invoice attached: quarterly analytics dashboard subscription renewal") can read as unread and hold a draft; that costs one signature.
- The checker still reads patterns, not meaning:
  - "Refunds? No." splits into two sentences, so it still grounds a refund.
  - An agreement in other words ("brilliant, see you then") is not seen.
  - Amounts in words ("fifty euros") and a range's second number (`$1,200–1,500`) are still not read.

Tests: `tests/test_money.py` (78 notations: numbers, prose and single values), `tests/test_records_origin.py` (refused and kept fees), `tests/test_twin_claims.py` (`$1.5k` against `$15k`; quantities, currencies, prohibitions; agreement in both directions; messages in other languages and scripts, ordinary English mail, the whole envelope, and an Auto send held by a German message), `tests/test_replay_redact.py` (stand-ins by value, a nonce kept whole, the same lines before and after redaction).
