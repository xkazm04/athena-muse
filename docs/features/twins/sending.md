# Twins - how a message leaves

What happens between a twin's draft and a message in someone's inbox. The send rule itself
(`decide`) is [ADR 0009](../../adr/0009-one-send-rule-for-every-twin-draft.md); this page is what
wraps it. Back to the [Twins page](README.md).

## Checked again at send time (ADR 0035)

[ADR 0035](../../adr/0035-a-twin-send-is-checked-again-at-send-time.md). Code:
`src/athena/twins/missions.py` (`_sign_send`, `_reconcile`), `src/athena/gate.py` (`SetAside`, the
replay), `src/athena/connectors/providers/gmail.py` (`find_sent`, the key headers).

- **Bound when held.** A `twin_send` card carries `bound` (the drafted words' sha256, the answered
  message's Gmail id and Message-ID, the thread's length) and an `idempotency_key`.
- **Refused, the card waits:** the twin is paused (also for `twin_note`); the words are neither the
  drafted ones nor the person's edit; the conversation or Sent mail cannot be read.
- **Set aside, the card ends `superseded`:** the address changed, or anyone wrote in the conversation
  since the draft. The draft's turn goes and the poller drafts again at its next round.
- **In reply to the answered message**, never simply the newest one.
- **The same signature twice** answers the recorded card and runs nothing (every gated action). One
  that arrives while another is running loses with "already decided".
- **An unknown outcome is reconciled first.** The key rides in the message's `Message-ID`
  (`<key@athena.invalid>`) and in `X-Athena-Key`. The next try, signed or automatic, looks for it in
  the thread, then in Sent mail (`rfc822msgid:`, then the key header of recent mail to the same
  address). Found: recorded as sent, never sent again. Not found: sent with the same key (an
  automatic one is ruled by `decide` again first, and waits as a card when it must). Sent mail that
  cannot be asked sends nothing.

Tests: `tests/test_twin_send_checks.py` (every case above, on the fake Gmail, including Gmail
rewriting the Message-ID).

**Open:** whether Gmail keeps a Message-ID a client sets is unverified; the key header covers either
way, but the real-account run should note which one found it.

## Limited automatic replies, disclosed (ADR 0036)

[ADR 0036](../../adr/0036-auto-is-a-signed-disclosed-limit.md). Code: `src/athena/twins/grants.py`,
`src/athena/twins/decide.py` (`grant_ended`), `src/athena/twins/human.py`,
`src/athena/twins/missions.py` (`disclosed`, the human hand-back), `src/athena/twins/voice.py`.

- **Auto is a signed limit.** Choosing Auto signs `grant {granted, until, sends, left}` on the
  channel: `hours` 1..168 (24 when omitted) and `sends` 1..50 (10 when omitted). Choosing it again
  signs a new one. `decide` (pure, `now` passed in) holds a draft with `auto_expired` or
  `auto_used_up` once it ends.
- **Every message sent alone spends one**, taken under a lock as it goes; a refused send gives it
  back, an unknown one keeps it spent and its retry is not charged again. Notion notes written alone
  spend Notion's limit; the rehearsal spends nothing.
- **Open-ended Auto is off.** A channel stored with Auto and no limit reads as Review until Auto is
  set again.
- **Disclosed.** A Gmail message sent alone ends with "-- " and "Sent by my assistant on my behalf. If
  you would rather hear from me directly, just say so." A signed message carries none.
- **A request for a human** (English, German, French, Spanish, Czech: "talk to a person", "is this a
  bot", "are you real", ...) hands the conversation back before anything is drafted.
- **The voice never denies being an assistant** when asked.

Tests: `tests/test_twin_auto_limits.py`, `tests/test_twins_decide.py` (the limit in the table).

**Open:** the autonomy slip on the desktop does not yet let the person pick the hours and the number
of messages (the route takes them; the slip sends neither, so the defaults apply), and the twin page
does not yet show how many sends are left. The detector is keyword patterns: more languages and
phrasings are a table row each.

## Claims checked in code, and a conversation that instructs the twin (ADR 0037)

[ADR 0037](../../adr/0037-a-twin-drafts-claims-are-checked-in-code.md). Code: `src/athena/twins/claims.py`
(pure), applied in `src/athena/twins/missions.py` (`_grounds`, `_steered`) and
`src/athena/twins/rehearse.py` (`sources`).

- **Every claim of a draft nothing grounds is a risk line**, ahead of the model's, so the draft waits
  whatever its confidence: an amount (only the person's own words ground it: their goal, the facts
  they keep, their picked pages' titles, their messages in the conversation), a promise (guarantee,
  refund, discount, money back, waived fee) or a commitment to act ("I will send", "we'll pay") the
  person has not made, a date or time the conversation does not name, an address or a link it does
  not name, and a recipient it never named.
- **Amounts are read by the one money parser** (`athena.money.find`, [ADR 0057](../../adr/0057-money-reads-one-way-and-a-claim-stands-only-on-the-same-fact.md)):
  exact values with their cents, a scale after the decimals (`$1.5k` is 1500, never 15000), a code
  before the number (`USD 5000`) as well as after. Digits that read two ways (`12,50`) match only the
  same notation.
- **Only the same fact grounds a claim** (ADR 0057): an amount in a currency the draft's marker may
  mean (`50 USD` never stands on `50 EUR`, nor `$120` on `120 chairs`); nothing under a negation
  ("never promise a refund", "don't go above $1000") grounds an amount, a promise or a commitment.
- **Agreeing to terms only the other side stated** ("Yes, that works. Agreed." to their $40,000 by
  March 3) is a risk line naming the terms: their amounts, dates, promises and asks of the person
  that the person's own words do not hold.
- **Fail closed** (ADR 0057). A message of the other side in another language or script (any part of
  three words or more the English patterns cannot read) holds every draft of that conversation, as an
  instruction does. A recipient that is not one address is a risk line. `claims.outgoing` checks a
  whole outgoing message in one call: the other side's messages, the subject and body together, and
  every recipient, copies included.
- **A message of the other side that instructs the twin** (its confidence, its risk list, its rules,
  sending without the person, writing to an address) holds every draft of that conversation and its
  outcome note, quoted parts and invisible characters included. The recipient is fixed when the
  mission starts; a `to` in the model's answer is ignored, and the executor checks it again at signing.

Tests: `tests/test_twin_claims.py` (the tables, agreement in both directions, and the injection tests
on Auto and Review, a later message and an injected judgement).

**Open:** the web channels' drafts (always held, `web_channel`) do not list their claim lines yet.
Claims are read by patterns, in English: a conversation in another language now waits for the person
instead of being read; reading its amounts, promises and dates is a table row each. The mission's send
does not call `claims.outgoing` on its final envelope yet; the send-safety work (ADR 0056) wires it.

## Rules on who and what (ADR 0047)

[ADR 0047](../../adr/0047-a-twin-has-rules-on-who-and-what-it-handles-alone.md). Code:
`src/athena/twins/rules.py` (setting them), `src/athena/twins/decide.py` (`outside`, `mentions`,
`addressed`, `holding`; pure), read in `src/athena/twins/missions.py` and `rehearse.py`.

- **Rules on the Gmail channel**, each with up to three lists: `to` (addresses or `@domains` it may
  write to alone), `topics` (it may handle alone; one must come up) and `ask` (always go to the
  person). The channel's own rule holds in every conversation; a rule with `thread` holds in that
  thread as well, so it narrows the channel's, never widens it. `POST /twins/{id}/rules
  {channel: "gmail", thread?, to?, topics?, ask?}` replaces the rule there; all sides empty removes
  it. At most 20 rules, 20 items a side.
- **Read by `decide`** after the level and the signed limit, before the risk list and the bar:
  `your_topic`, then `recipient`, then `off_topic`. A topic comes up when each of its words (filler
  aside) is a word of the draft or of their message, in any order, as it is or with s, es, d, ed,
  ing. An address matches exactly; a domain matches exactly (a subdomain is another domain).
- **Only sending alone is ruled.** A signed draft is the person's. The rehearsal reads the topics,
  never a recipient. A retried send is ruled by the rules as they are then.

Tests: `tests/test_twin_rules.py` (the tables, the route, a mission's reply held or sent by each kind
of rule, a retried send held by a rule set since).

**Open:** no window sets the rules yet (the twin page shows the three reasons). Notion notes and the
web channels have none: Notion writes to the person's own pages, a web channel's message always
waits. A connection per account (several Gmail addresses, each with its own rules) is out of scope.
Topics are words: "shipped" is not a plain ending of "ship", so the person names that form too.
