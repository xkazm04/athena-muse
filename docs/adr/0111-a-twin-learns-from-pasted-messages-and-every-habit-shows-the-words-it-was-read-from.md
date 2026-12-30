# 0111 - A twin learns from pasted messages, and every habit shows the words it was read from

Status: accepted; §6 to 8 amended by [0207](0207-twins-belong-to-projects.md) and [0210](0210-a-twin-is-reached-from-its-project.md) on 2026-12-30 (the first meeting makes no twin)
Date: 2026-12-27

## Context

A twin learned how a person writes from sent mail, so it needed a connected account (ADRs 0008 to 0010, 0097), or a
WhatsApp chat they exported. In the first meeting nobody has connected anything yet.

What it learned stood there as a claim: "Ends with one clear question", with the messages it was seen in, but not where in
them. The person had to believe it or read their own mail again.

## Decision

1. **A message can be pasted for the voice as a whole.** `PasteBody.channel` may be left out. The twin learns from such a
   message as from sent mail, and picking only pasted ones asks for no account. To whom it went is not known, so it is
   never shown to a draft as an example of what the person wrote to somebody.
2. **A habit stands with the words it shows in.** The model names each message and copies a few words from it. Code then
   looks for them in what the model was given: only words that stand there are shown, as the message writes them (spaces
   and quotation marks may differ, because programs change them). At most two pieces of 120 characters from one message,
   and twelve for a habit. Words that do not stand there are left out and the habit stays.
3. **The person keeps or drops each habit.** Only what they kept shapes a draft.
4. **They see what would be read before it is.** From a connected account, the first meeting shows the last messages they
   sent, to whom and when (`GET /sent-messages`). Each can be left out, and only a yes to these lets her read them, not
   the Enter that answers other questions. Until then nothing is stored, no engine has seen anything, and there is no twin.
5. **Only their own words count.** What a mail program marks as somebody else's is cut from a message, pasted or sent,
   before anything reads it. What no program marked cannot be told apart.
6. **In the first meeting she learns how they write, and nothing about them** (`facts: false`). A twin that is set up on
   its own page asks for both, as before.
7. **What is taken out again is gone** (`DELETE /twins/{id}/paste/{sample}`): the text, the words a habit was shown in,
   and every proposal that stood on it alone. What the person confirmed stays theirs.
8. **A twin that works already is left alone.** The meeting says that there is one, and where.

## Consequences

- The words prove whose they are. They do not prove the habit: that is the model's reading, and the reason why both stand
  side by side for the person to judge.
- Of sent mail only the excerpt of 200 characters is kept, as before; the words of a habit are kept with the habit.
- The engine gets each chosen message once, up to 4,000 characters of their own words, with whom it went to, its subject and
  its date; the paper the person signed for the engine does not name mail, so the page says it again where they choose.
- The twin's own page still lists such a message under Gmail.
