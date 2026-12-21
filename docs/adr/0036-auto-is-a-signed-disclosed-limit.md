# 0036 - Auto is a signed, disclosed limit

Status: accepted
Date: 2026-12-21

## Context

[ADR 0009](0009-one-send-rule-for-every-twin-draft.md) made `auto` a level a channel holds until the person changes it, with no end and no count. A twin on Auto could reply for months after the person last looked.

It was also told never to claim to be "an assistant or a program". So it would deny being an assistant to someone who asked. The only thing that handed a conversation back in code was a money ask: a request to talk to a person went to the model like any other message.

The product vision (personal agent, section 04) asks for three things:
- limited automatic replies: begin automatic sending only with a fixed, disclosed acknowledgment and a signed limit on count and duration;
- identify Athena as acting on the owner's behalf;
- honor requests for a human.

## Decision

1. **Auto carries a signed limit.**
   - Choosing Auto (alone or on either side of a split) through `POST /twins/{id}/autonomy` signs a `grant` on the channel: `granted`, `until`, `sends` and `left`.
   - The body may name `hours` (1 to `AUTO_HOURS_MAX` = 168) and `sends` (1 to `AUTO_SENDS_MAX` = 50). Omitted, they are `AUTO_HOURS_DEFAULT` = 24 and `AUTO_SENDS_DEFAULT` = 10.
   - Choosing Auto again signs a new limit. Choosing a level without Auto drops the limit, and naming hours or sends with it is refused.
   - `TwinChannel.grant` shows the limit on the wire.
2. **The send rule reads the limit.** `decide(channel, draft, *, twin_live, now)` stays pure; the caller passes `now`. After the level, the limit is checked:
   - `auto_expired` when there is none or `now >= until`;
   - `auto_used_up` when `left` is 0.

   Both are new `WaitReason`s. The rest of the order is ADR 0009's.
3. **A message sent alone spends one send, checked again as it is spent.**
   - `grants.take` reads the channel again and spends one under a lock, so two missions never both spend the last send. If the limit ended meanwhile, the message waits with that reason.
   - A send Gmail or Notion refused gives its send back, to the same limit only. An unknown outcome keeps it spent, and its retry ([ADR 0035](0035-a-twin-send-is-checked-again-at-send-time.md)) is not charged again.
   - Notion notes written alone (an outcome, the task inbox's "Taken:" note) spend Notion's limit. The rehearsal rules with `now` and spends nothing.
4. **Open-ended Auto is switched off now.** A channel stored with Auto and no limit reads as Review (the split's Auto side too) until the person chooses Auto again. Nothing is rewritten in the store.
5. **A message sent alone says so.** Every Gmail message sent alone ends with a fixed line after a signature separator: "Sent by my assistant on my behalf. If you would rather hear from me directly, just say so."
   - The mission turn shows the message as it went.
   - A signed message is the person's own and carries no line, unless the person keeps one in their words.
6. **A request for a human is honored in code.** `twins.human.asks_for_human` is a pure detector over the other side's last message. It catches requests to talk to a person, "is this a bot", "are you real" and their common variants, in English, German, French, Spanish and Czech.
   - On a match the mission is handed back before any judgement or draft, with the reason in its note.
   - The detector errs toward handing back.
7. **The voice never denies being an assistant.** The voice still writes as the person. Asked whether a person, a bot or a program is writing, it says plainly that the person's assistant writes on their behalf and that the person will answer themselves.

This amends ADR 0009 §2-§4 (the limit is a condition of sending alone, with two more reasons) and its open-ended Auto.

## Consequences

- Twins live before this change stop sending alone until the person sets Auto again. That is on purpose: no one signed a limit for them.
- A recipient of an automatic reply learns that an assistant sent it, and that they can ask for the person. The detector then hands the conversation back.
- The detector is keyword patterns, not understanding. A request phrased another way reaches the model, whose voice now answers it honestly. A false positive hands back a conversation the twin could have answered, which costs the person one reply.
- The fixture's Client desk signs its limit again on the morning its missions run, since its September limit had run out.
- The desktop shows the two new reasons in plain words. Setting hours and sends on the slip is not built yet: the slip sends neither, so the defaults apply.
