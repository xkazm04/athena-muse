# ADR NEXT-up: Every question of a build-up is asked in words

Status: accepted
Date: 2026-12-31

## Context

A build-up could ask in four ways beside words: pick between pictures, sort cards, place a pin, correct samples
(`pick`, `sort`, `place`, `calibrate`, ADR 0080 and 0092). No real engine ever asked so. The schema a model writes its plan
in (`buildup/reading.py`) offers `choice`, `multi`, `scale`, `assume` and `words` and never names the material the four
needed, and an adopted folder or an idea for software asks choices only. The four came from the scripted golden paths 2 to 5
alone (ADR 0098), so a person saw them in a demonstration and never in a project of their own. The owner decided on
31 December 2026 to take them out.

## Decision

1. **The four kinds are gone, end to end:** their material on a question, the `payload` of an answer, their cards, words and
   checks, the rule that asked them first, and the pictures a blueprint drew from them.
2. **The golden paths ask the same questions in words,** with the ids, options and meaning they had. A kind an engine makes up
   becomes a choice, or words when it brings no options.
3. **A project built up before opens as it was answered.** The answers were always values of the question's options, so they
   read in words; a question that took several still takes several. What was done on the picture itself (a verdict on
   each sample, where a card lay, the pin's spot) is not shown. A signed build-up's row stays on disk as it was; one that is
   not signed loses that part the next time it is answered.

## Consequences

- Supersedes the parts of ADR 0080, 0092 and 0098 on registered kinds and their material.
- `intake` stays on the plan: a real engine writes it, and it decides how wide the plan's panel is. The archetypes stay.
- With no plan drawn any more, every build-up from a sentence is a talk ([build-up](../features/build-up.md)). The older question card
  is reached only before the plan of a folder or of an idea, and to show a signed build-up.
- Asking on real pictures would have to begin with where an engine gets them.
