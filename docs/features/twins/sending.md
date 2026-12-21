# Twins - how a message leaves

What happens between a twin's draft and a message in someone's inbox. The send rule itself
(`decide`) is [ADR 0009](../../adr/0009-one-send-rule-for-every-twin-draft.md); this page is what
wraps it. Back to the [Twins page](README.md).

**Every line the same way** ([ADR 0097](../../adr/0097-twin-channels-on-the-persons-own-apps-and-whatsapp-by-export.md)).
Missions run on Gmail, Outlook and Slack through one runner (`src/athena/twins/lines.py`, one `Line`
each): the rule, the signed limit, the rules, the claims, the check again at send time, the record
before dispatch and the reconcile below hold on all three. Where a send is looked for: Gmail's Sent
mail by the key header, Outlook's Sent Items by Athena's own named property (Graph answers a send with
no id, so the message is known by its key when it shows, and a first message's conversation is
learned from it), the Slack conversation by the message's metadata or else by the person's exact
words since the try. A Slack message carries the fixed line as its last paragraph, with no "-- ". A
rate limit (429) is a refusal: nothing sent, nothing spent, never retried. Tests:
`tests/test_twin_channels.py`, against fakes of Graph and Slack. A WhatsApp chat (dropped in from an
export) is read the same way, but nothing is sent there: its every draft waits (`by_hand`, whatever
the level), signing it records that the person sends it themselves, and a draft signed after a fresh
export shows the chat moved on is set aside like any other.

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
  address, page by page up to 100). Found: recorded as sent, never sent again. Sent mail that cannot
  be asked sends nothing.
- **Not found is not proof** (ADR 0056, amending ADR 0035). Gmail can show a send late, so an uncertain
  send never goes again by itself. A signed one says "It is not in your Sent mail yet ... Sign once
  more only if you want it sent again", is marked `resend` and relabelled "Send again to ...? Its
  first try may have gone"; the next signature looks first again, then sends once more with the same
  key. An automatic one is held as that card (reason `risk`, with the line "Its first try may have
  gone"), so a retry never spends a limit signed since (`tests/test_send_uncertain.py`). Its text is
  the twin's words without the line that says an assistant sent it: what the person signs is theirs
  (ADR 0036), while `pending` keeps the words as they went (`tests/test_send_settled.py`).
- **Found later, settled with a receipt.** A send found on waking or at the mission's next check
  writes an `ok` receipt with its key, so the pending list stops saying it may have gone.

- **Recorded before it goes** (ADR 0056). A signed send is its own operation, keyed by its idempotency
  key, written before the message is handed to Gmail and confirmed with what the mission records. A run
  that broke or an app that closed after the hand-over keeps the key `pending` and says it may have gone,
  never "nothing changed"; the next start settles the card (`tests/test_send_crash.py`).
- **An automatic send is recorded with the send it spends** (ADR 0056). One transaction spends one
  send of the limit, keeps the send `_pending` on the mission with the limit's id, and records the
  operation as dispatching; only then is it handed to Gmail. Its receipt, the operation's end, its
  turn and the mission (with the thread Gmail gave a first message) commit together after. A process
  that dies anywhere leaves exactly one message in Gmail and one send spent
  (`tests/test_send_auto.py`).
- **The conversation is read again right before an automatic send.** A message that came while it
  drafted (a reply, a request for a person, a new participant) sends nothing and spends nothing; the
  next check answers the conversation as it is. Then the whole message, the subject the model chose (a
  first message's; a reply's is the conversation's) and its words together, is read once more (the
  never lines, the other side's instructions, claims nothing grounds) in one function,
  `_envelope_risks`; any line holds it as a card.
- **A twin paused while a signature waited** for its conversation sends nothing: the state is read
  again once the signature holds the conversation.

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
- **Every message sent alone spends one**, taken in the transaction that records the send (ADR 0056);
  a refused send gives it back to the limit it was spent from, never to one signed since; an unknown
  one keeps it spent and its retry is not charged again, to that limit or a new one. Notion notes written alone
  spend Notion's limit; the rehearsal spends nothing.
- **Open-ended Auto is off.** A channel stored with Auto and no limit reads as Review until Auto is
  set again.
- **Disclosed.** A Gmail message sent alone ends with "-- " and "Sent by my assistant on my behalf. If
  you would rather hear from me directly, just say so." A signed message carries none.
- **A request for a human** (English, German, French, Spanish, Czech: "talk to a person", "is this a
  bot", "are you real", ...) hands the conversation back before anything is drafted.
- **The voice never denies being an assistant** when asked.

Tests: `tests/test_twin_auto_limits.py`, `tests/test_twins_decide.py` (the limit in the table),
`tests/test_send_auto.py` (the limit spent with the send, given back to its own limit).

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
  they keep, their picked pages' titles, their messages in the conversation above what they quote,
  never a message a twin sent), a promise (guarantee,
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
on Auto and Review, a later message and an injected judgement), `tests/test_claims_ground.py` (a twin's
earlier message and quoted history ground nothing).

**Open:** the web channels' drafts (always held, `web_channel`) do not list their claim lines yet.
Claims are read by patterns, in English: a conversation in another language now waits for the person
instead of being read; reading its amounts, promises and dates is a table row each. The mission's send
does not call `claims.outgoing` on its final envelope yet; the send-safety work (ADR 0056) wires it.

## Rules on who and what (ADR 0047)

[ADR 0047](../../adr/0047-a-twin-has-rules-on-who-and-what-it-handles-alone.md). Code:
`src/athena/twins/rules.py` (setting them), `src/athena/twins/decide.py` (`outside`, `mentions`,
`addressed`, `holding`; pure), read in `src/athena/twins/missions.py` and `rehearse.py`.

- **Rules on the Gmail, Outlook and Slack channels** (Slack: `topics` and `ask` only, since its
  message goes into the conversation the person picked), each with up to three lists: `to` (addresses or `@domains` it may
  write to alone), `topics` (it may handle alone; one must come up) and `ask` (always go to the
  person). The channel's own rule holds in every conversation; a rule with `thread` holds in that
  thread as well, so it narrows the channel's, never widens it. `POST /twins/{id}/rules
  {channel: "gmail" | "outlook" | "slack", thread?, to?, topics?, ask?}` replaces the rule there; all sides empty removes
  it. At most 20 rules, 20 items a side.
- **Read by `decide`** after the level and the signed limit, before the risk list and the bar:
  `your_topic`, then `recipient`, then `off_topic`. A topic comes up when each of its words (filler
  aside) is a word of the draft or of their message, in any order, as it is or with s, es, d, ed,
  ing. An address matches exactly; a domain matches exactly (a subdomain is another domain).
- **Only sending alone is ruled.** A signed draft is the person's. The rehearsal reads the topics,
  never a recipient. A send whose outcome is unknown is never retried alone, so no rule rules it: it
  waits as a card (ADR 0056).

Tests: `tests/test_twin_rules.py` (the tables, the route, a mission's reply held or sent by each kind
of rule, a retried send waiting for the person whatever the rules).

**Open:** no window sets the rules yet (the twin page shows the three reasons). Notion notes and the
web channels have none: Notion writes to the person's own pages, a web channel's message always
waits. A connection per account (several Gmail addresses, each with its own rules) is out of scope.
Topics are words: "shipped" is not a plain ending of "ship", so the person names that form too.
