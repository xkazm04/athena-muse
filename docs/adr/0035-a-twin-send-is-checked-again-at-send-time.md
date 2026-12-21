# 0035 - A twin's send is checked again at send time

Status: accepted; amended 2026-12-21 by [ADR 0056](0056-an-action-is-recorded-before-it-is-dispatched.md): the
Message-ID and the key header are evidence, not a guarantee. A Sent mail search that finds nothing no
longer lets a send go again: the person decides (§4).
Date: 2026-12-21

## Context

A twin's draft that waits becomes a `twin_send` card ([ADR 0009](0009-one-send-rule-for-every-twin-draft.md)). The person may sign it minutes or days later. Until now the signature sent whatever the card held:
- it replied to the newest message from the other side, read fresh, even when that message came after the draft and the draft never answered it;
- it ignored a paused twin;
- a second approval of a signed card answered "already decided", so a client that lost the first answer could not learn what happened;
- a send whose answer never came (`outcome_unknown`, ADR 0008) returned the card to waiting with "check your Sent mail before you sign again", and nothing stopped a second signature from sending it twice. An automatic send in that state handed the conversation back.

The product vision (personal agent, section 04) asks for the opposite: at send time, check again; bind approval to the content and the current thread revision; pause on a new message or recipient; a duplicate request reuses the recorded result; if delivery is unknown, reconcile with sent mail before retrying; revoke stops future sends.

## Decision

1. **A held draft is bound.** Its card carries `bound`: the sha256 of the drafted words, the Gmail id and Message-ID of the message it answers, and the thread's length then. It also carries an `idempotency_key`, deterministic for the mission, the turn and the draft (`send_key`). An automatic send's key is made from the mission, the turn and the message it answers. Every twin send passes its key as `params["idempotency_key"]`, the convention shared with action receipts.
2. **A signature is checked again before anything goes.**
   - A twin that is not live sends nothing, signed or not; the card waits with that reason. This holds for `twin_note` too.
   - Words that are neither the drafted ones nor the person's edit (the gate keeps the draft as `drafted`) are refused.
   - A conversation that cannot be read again is refused: nothing is sent blind.
   - If the address changed, or anyone wrote in the conversation since the answered message (the other side, or the person from Gmail), the card is **set aside**. That is a new final card state, `superseded`, with the reason as its outcome. The draft's turn is dropped and the mission forgets what it answered, so the poller drafts again from the conversation as it is.
   - Otherwise it replies `In-Reply-To` the answered message, never simply the newest one.
3. **The same signature twice is the same request.** The gate answers a second approval of a decided card with the recorded card and runs nothing. This holds for every gated action, not only twins. It still refuses a decline of a decided card, an approval of a declined one and an approval with other words than the ones signed ("already decided"). A signature that arrives while another one is running loses the race with "already decided": the gate keeps the cards being decided in memory, and the conditional UPDATE stays the guard across processes.
4. **An unknown outcome is reconciled before any retry.**
   - The key rides in the message twice: in its `Message-ID` (`<key@athena.invalid>`, a reserved name that is nobody's domain) and in an `X-Athena-Key` header.
   - Whether Gmail keeps a client's Message-ID is unverified. Old forum reports say it may rewrite one. So `find_sent` asks Sent mail by `rfc822msgid:` first, then reads the key header of the recent mail sent to the same address.
   - A signed send with an unknown outcome keeps `pending` (its key, words and when) on the card. The next signature first looks in the thread and in Sent mail. If the message is found, it is recorded as sent and is not sent again, and the outcome says so when the words that went are not the ones signed last.
   - If Sent mail cannot be asked, nothing is sent.
   - An automatic send with an unknown outcome keeps `_pending` on the mission, which stays open; the poller reconciles it before anything else. If the message is found, it is recorded as sent alone. If it is not found while the conversation is unchanged, it is ruled again by `decide` and then sent with the same key, or held as a card that carries the key. If it is not found and someone wrote since, it is dropped and the twin drafts again.
   - *Amended by ADR 0056:* "not found" is not proof that it did not go (Gmail can show a send late), so it never sends again by itself. A signed send not found asks first ("Sign once more only if you want it sent again"); the signature after that sends it once more with the same key, and looks first again. An automatic one not found is held as a card that asks whether to send it again. Sent mail is read page by page, up to 100 mails to the address.

This amends ADR 0009 §6: a failed executor still returns the card to waiting, a set-aside one ends `superseded`, and a repeated approval answers the recorded card. It amends ADR 0008 §4: a twin's send now carries a Message-ID and a key header of its own.

## Consequences

- `CardState` and `CardWord` gain `superseded` on both sides of the wire. The desktop shows "Set aside, nothing ran" on a card, and the twins page never says "sent" for a draft that was set aside.
- Tests that expected "already decided" on a second sequential approval now expect the recorded card; they changed with this decision.
- A set-aside draft is drafted again at the poller's next round (5 minutes), not at once.
- Sent mail search may lag a send by seconds. A retry runs at the person's next signature or the poller's next round, so the window is small, but it is not closed. The same Message-ID on both tries lets the receiving mail system treat a second copy as a duplicate.
- A recipient can see an `X-Athena-Key` header in a twin's message. It names no person and no account.
