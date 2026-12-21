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
