# 0114 - In the meeting the microphone may stay open, and what it hears never signs

Status: accepted
Date: 2026-12-27

## Context

ADR 0096 lets a person hold a key and talk; the microphone is open only while it is held, and the words go into the
question box for the person to send. That is right for work. The first meeting (ADR 0113) is a conversation: she asks
some fifteen short questions, and somebody who has just met her does not know her key yet.

The prototype was played with the microphone left open, with small models in the window that hear, judge whether a
thought is whole and write it down. It was measured with made-up voices only (2,260 clips of five of them, plain and with
a Slavic accent, in a quiet and in a noisy room; and whole meetings by an injected microphone). Nobody has spoken to it
with a voice of their own yet.

## Decision

1. **The microphone opens because the person did something for it, and only in the meeting:** a yes to her question
   whether she may listen, the dot beside the field, or "start listening", typed. No other yes opens it, no setting does,
   and a meeting that is taken up again begins with it closed. The platform asks as it does for ADR 0096, 9.
2. **While it is open, that is on the page:** the dot, and "Listening" at the top, both in the person's colour. One touch
   on either, or "stop listening", closes it. A window that is out of sight hears nothing, and with the end of the
   meeting it closes.
3. **No sound leaves the window.** Finding speech, judging it and writing it down happen in workers of the window. Nothing
   goes to the daemon or to a provider, and none of it is kept. The words go to an engine only where they are a question
   for her mind or belong to it, after the first message is signed (ADR 0113, 7).
4. **What was meant is decided by rules, without a model** (`lumen/meeting/understand/`), and one rule settles every
   doubt: nobody is taken to have chosen what they did not choose. A choice that was only found by its sound is shown and
   asked about.
5. **A spoken answer may choose a card, and never signs.** That is the one point in which the meeting differs from ADR
   0096, 5: here an answer is what she asked for, she says back what she took from it, and "go back" undoes it. Reading a
   mailbox needs more than a yes: she says first what she would read. There is no meaning "sign" that a sentence could
   have, and the signature is made by hand (ADR 0113, 5).
6. **It is their turn as long as their thought is not whole.** How a sentence sounded and which words it ends with both
   count: a whole one is answered as soon as it is over, and one that breaks off ("and", "because", a verb whose thing is
   missing) is waited for, up to 3.2 s. While she speaks, a "mm-hm" does not stop her and a word does. What she plays is
   known to her ears, so that she does not take her own voice for theirs. Spoken over, she takes a sentence up again when
   little of it was heard and they tell her to go on.
7. **Under another language than English it is not offered.** Her ears know English only.
8. **Outside the meeting ADR 0096 stands as it is.** Whether the open microphone comes to the dock is another decision,
   and it needs people who have used it.

## Consequences

- Amends ADR 0096, 5, for the meeting alone.
- Measured on 27 December 2026 (Windows, ARM64, a browser without a window and without sound, made-up voices through an
  injected microphone). Of 98 whole sentences she answered half within 0.48 s, 80 within 0.7 s, and the slowest after
  1.54 s; with the computer slowed down, after 1.1 to 2.8 s. Of 12 pauses in the middle of a thought she waited through
  10, and through 12 of 12 sentences that broke off and that the rule had not been tuned on. She stopped for a person in 12 of 12
  tries, after 0.4 s in the middle, 0.74 s with her own voice coming back into the microphone, and 1.3 s on a slow
  computer; she went on after a nod in 8 of 8, and never stopped for herself (0 of 40).
- It needs about 0.8 GB in the window and 1.15 GB on the graphics card while the meeting is open, and 2.4 GB for a moment
  while it loads. On a small computer the quick voice can be left out; whether it is, is the owner's decision.
- A window that cannot run it (it needs WebAssembly that can wait for the graphics card, and an audio worklet) says so
  nowhere: the question is not asked, and everything can be typed.
- A television in the room can answer a question. It can choose a voice or a light, and "we talk", at the question about
  hearing, starts the download whose size stands on the card. It cannot sign or give a key, and a mailbox takes two
  answers in a row.
- Speech is lost now and then. Twice in a row without a word understood, she asks to say it again or to pick a card.
- Rejected: holding a key in the meeting, too (fifteen times in four minutes, by somebody who does not know it yet); an
  open microphone without a sign on the page; asking the engine what a sentence meant (a second or more for every "yes",
  it costs, and before the first signature there is none).
