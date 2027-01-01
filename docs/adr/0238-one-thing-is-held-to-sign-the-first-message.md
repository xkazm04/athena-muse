# 0238 - One thing is held to sign the first message, and "Why?" is gone

Status: accepted; which of its three forms stays is being tried. Amends [0113](0113-the-first-run-is-a-meeting-and-her-first-message-is-the-persons-own.md) and [0229](0229-the-meeting-sets-her-up-and-makes-nothing.md)
Date: 2027-01-01

## Context

After the name and the engine the meeting showed their name in dashes on the line, a paper with six facts under it, and a
sentence with three ways to sign: trace it, hold Enter, type it. The owner could not tell what the page wanted. They asked
for three much simpler forms with one element that confirms and signs, and for "Why?" to go from the whole setup.

## Decision

1. **One thing is held until it is full** (1.15 s), with the pointer, with Enter anywhere, or with Enter or Space on it. Let
   go before, it empties and she says so. A click, a typed name, a spoken word and a key that was held since the step before
   sign nothing. Drawing and typing the name are gone, with their code.
2. **What is seen at once is little:** her sentence, the thing that is held, one line with where the message goes and what it
   costs in the daemon's words, "Read everything that goes out", and "Not now".
3. **All of it stays one touch away, whole:** every row that lay on the paper before, in the same words. It covers what is
   held, and nothing can be signed while it is open. It cannot be signed before it is complete either.
4. **Three forms stand behind tabs in a development build** (`meeting/page/sign/registry.ts`); a build for people shows the
   first:
   - **One button** hangs from the line: "Hold to start with Claude".
   - **The letter** shows the message with the maker's mark as its address; their name writes itself on its last line.
   - **Join the line:** the line is open in the middle, they stand at one end and the maker at the other, and holding closes it.
5. **"Why?" is gone** from the strip, and no question carries a reason of its own. Asked in words, she still says why a
   message has to be signed and why she cannot be without a mind; any other "why" is for her mind, as every open question is.

What is sent, what the daemon checks and what follows when no answer comes (again, another one, later) are as before.

## Consequences

- The choice between the three is open. The two that are not taken go, with the tabs, `pick.ts` and, without the third, the
  gap of the line.
- Whoever can use neither a pointer nor a held key has no way to sign here any more: the typed name was one. A screen
  reader's own "click" does nothing either. They can take "Not now" and choose an engine in Settings.
- 13 of her recorded lines went out of the packs. Her answer to "how do I sign?" has new words and is said by her quick voice
  until it is recorded.
- Rejected: a plain button (one slip sends), and a tick box beside one (two elements).
