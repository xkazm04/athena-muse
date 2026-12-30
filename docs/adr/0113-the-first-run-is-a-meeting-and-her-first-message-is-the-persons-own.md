# 0113 - The first run is a meeting, and her first message is the person's own

Status: accepted; §9 amended by [0207](0207-twins-belong-to-projects.md) and [0210](0210-a-twin-is-reached-from-its-project.md) on 2026-12-30 (the meeting stores no twin)
Date: 2026-12-27

## Context

The first run was a setup (ADR 0090): Athena's engine, her tone and a twin, asked one at a time on pages with her
blueprint behind them. It did its work, and it felt like a form: the person met her only when it was over. The owner
asked in December 2026 for a first run that feels like meeting her: she speaks, cards stand beside her words, the
blueprint is behind it. Two rounds of a prototype were played before this one, and the second is what is built here.

The test call (ADR 0095) sends a sentence about nothing. It proves that an engine answers. It also means that the first
thing an engine ever does for a person is to summarise a note nobody wrote.

## Decision

1. **The first run is the first meeting, at `#meet`.** With no engine she can run and no Skip, the app opens it instead
   of `#setup/engine`, and it has the window for itself. She says who she is, asks what to call the person and what they
   want off their mind, and only then what she shall think with. The same settings stay on plain pages at
   `#setup/<step>`. "Show the welcome again" in Settings opens the meeting; what is set stays until it is answered anew.
2. **Until a model has answered she is a script, and says so.** Every line before the first signed message was written in
   advance, and no engine is asked anything. What an engine wrote later stands there with its name and its time
   ("Written by Claude just now, in 3.4 s"); a simulated answer says that it is one.
3. **Her first message is the person's own.** What they want off their mind goes out in place of the test sentence
   (`EngineProbeBody.text`, at most 600 characters, refused above that and never cut). One fixed instruction goes with it
   (`meeting_words.FIRST`). It is the same for everybody, so nothing about the person stands in it: not their name, and
   not the language of the app.
4. **All of it lies there before it is signed.** The paper shows the words, everything that goes with them, to whom, what
   comes back and where that is kept, what it costs (est.) and what follows: from then on she thinks with this engine, and
   what the person says to her goes there too. The daemon says each of its sentences with a code (`ProbeSent.*_code`), so
   that nobody signs in a language that is not theirs.
5. **The place to sign is the line, and no way to do it is the voice.** Their name waits there in dashes. Drawn over,
   held with the pen or with Enter, or typed, it is lit from one end to the other, and lit whole it is signed; let go
   before, it is as it was. "Yes" and "send it", spoken or typed, sign nothing: she answers that this one she needs from
   the hand.
6. **The engine is chosen by the same signature, and only when an answer has come back.** When none has, the reason
   stands there and nothing has changed.
7. **What is on the screen is explained by prepared lines, at the place where it is asked.** "What if I don't?" is one
   thing at the paper and another at the microphone. A question nobody prepared for is not guessed at: before the first
   message she says that she needs a mind for it.
8. **After that, what no prepared line answers goes to that engine** (`POST /meeting/ask`): the person's words, the name
   they gave, and an account of the meeting so far, quoted as background that holds no orders. No tool, no file and no
   memory goes along. For the spend rules it is a call like any other (surface `probe`, tag `meeting`), so a limit refuses
   it before anything is sent. Nothing of it is kept but its ledger row. It ends when the window that asked goes away
   (`driven.attended`), and after 120 s at the latest.
9. **An answer is stored the moment it is given, in the setting it always had:** engine, limit, voice, look, manner, twin.
   The meeting has no settings of its own.
10. **Everything but the engine can be put off or left to her.** What is left to her stays as the settings have it; her
    usual answers only where nothing was chosen before. She never opens a mailbox and never starts a download by herself.
    What was put off is brought up once more at the end. Without an engine she stays asleep, says so, and the rest can be
    set all the same; the person's words then wait in the field at home, the meeting is not over, and the next time it goes
    on with that first message.
11. **It can be left at any time, and what was said goes along.** Until an engine works, "Set up by hand" leads to the
    plain pages; after that it is "Skip the rest", and leads home with what is on their mind in the field there. Whoever
    says "skip the rest" at one of the short questions leaves what is open to her, and the meeting ends as it always does.
12. **What only the meeting knows stays in this window until it is over:** how far it came, what was put off, what is on
    their mind. So a meeting that was broken off opens again at the next start, where it was, unless the window opens on a
    page of its own. It is emptied at the end, when their words have arrived at home, and at the first start that finds an
    engine after a meeting that had to end without one.
13. **What was on their mind becomes their first need, and she begins on it during the meeting.** The page is made as soon
    as her question about it is answered or passed over, with their words, her question and their answer, headed by the
    words alone (`title` on `POST /needs`). The signed paper says so ("From then on I think with …, and start on what's on
    your mind"), so it needs no second signature. What stands in the corner is what the page really holds: a part counts
    when it is there. The meeting never waits for it, and never speaks of it as done when it is not: at the end she shows
    what she made, asks what she has to know first, says that she is still at it, or says that it went wrong and why. The
    page is made once, also when the window closes in that moment; another wish stops it and throws it away; when it
    cannot be made she says so and leaves the words at home.
14. **The window is never empty before her.** Its first picture is her line, in the light the person has, and the meeting
    begins on that same line.

## Consequences

- Amends ADR 0090 in one point: which page is the first run. Extends ADR 0095: the test call in Settings and in the setup
  still sends its own sentence.
- A secret in the first message goes out with it, as the person signed it. The paper shows the message whole for that
  reason.
- Her recorded voice is English. Under Arabic she writes every line and is silent.
- In a showcase (ADR 0098) the simulated engine answers, labelled, and it is never chosen for keeps.
- The paper is what the person agreed to. A change of what `POST /meeting/ask` sends, or of `FIRST`, changes the paper in
  the same commit.
- The work of the first page costs what a first page costs, beside the few answers of the meeting. A limit on a key holds
  for both.
- Rejected: a second signature for that work (the person has just signed that it begins); to begin before her question is
  answered (the first page would be made without the one thing she asked for).
- Rejected: an engine that leads the meeting (every step would wait for a model, cost something before the person agreed to
  it, and could promise what the app cannot do); a spoken signature (a television or a guest can say "yes"); the test
  sentence first and the person's words after it (two messages out where one is enough).
