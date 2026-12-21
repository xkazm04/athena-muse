# 0040 - Athena's manner is the person's choice, and hers alone

Status: accepted
Date: 2026-12-21

## Context

Every turn told Athena one fixed manner: "Be brief and plain" (`turn.LAW`). The vision asks for
"warmth, brevity, willingness to challenge and frequency of check-ins as editable preferences" and
to "default to no unsolicited emotional check-ins". It also keeps two voices apart: "The twin
represents you to other people. Athena's own manner determines how she speaks to you... One should
never teach the other by accident." A twin already has its own eight style dials
(`twins/style.py`, compiled into its drafts by `twins/voice.py`, ADR 0009).

## Decision

- **Four preferences**, stored as settings rows (`manner_length`, `manner_warmth`,
  `manner_challenge`, `manner_checkins`; an unknown or missing row reads as its default):
  length `brief | balanced | detailed` (brief), warmth `plain | friendly | warm` (plain),
  challenge `rarely | sometimes | often` (sometimes), check-ins `off | sometimes | often` (off).
  On the wire as `Manner` on `SettingsView.manner`, written by `POST /settings/manner` (any of the
  four, all or none, answering the whole view), like the look (ADR 0012).
- **Her instructions read them.** `turn.LAW` keeps what holds in every turn (who she is, the
  signature rule, memory only from the sections given) and loses "Be brief and plain". Beside it,
  `manner.instructions(settings.manner())` adds "How to speak to this person": one line per
  preference, then one rule that is not a preference: never ask how the person feels or offer
  emotional support unless they raise it first, and never guess their mood from their work. A
  check-in, when chosen, is about progress or the next step. The defaults keep today's brief, plain
  manner.
- **Hers alone.** `athena/manner.py` imports nothing from `twins/`, and nothing in `twins/` imports
  it or reads the settings rows; a twin's compiled voice is byte for byte the same whatever her
  manner, and her frame is the same whatever a twin's dials. A twin's setup conversation is Athena
  speaking to the person, so it is in her manner; the twin's drafts are not.
- Not here: the setup conversation for devices (`peer/setup.py`) keeps its own fixed instruction,
  and the "Listen / Help me plan / Give me space" session modes of the vision are not built.

## Consequences

The person can make her longer, warmer or more challenging without touching a twin. A preference
is an instruction to the model, not a guarantee: the engine may drift. Tests:
`tests/test_manner.py` (every value reaches the prompt and only its own line, the defaults, refusals,
reopen, the twin's voice unchanged both ways, the import wall).
