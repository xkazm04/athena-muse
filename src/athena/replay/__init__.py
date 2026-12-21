"""Replay before switching (ADRs 0053-0055): the drafts the person judged, kept redacted as examples, and
replayed on two engines side by side before a project's engine changes.

- `redact`: the pure redactor; addresses, phone numbers, amounts and names become stable stand-ins.
- `examples`: a twin draft the person judged (signed as is, signed with their edit, declined, or marked
  in a rehearsal) becomes one example of its project, with what the model read, redacted.
- `run`: a replay of a project's examples on two engines side by side, ruled as live drafts are, with
  agreement, forbidden sends, similarity, cost (est.) and latency; `python -m athena.replay` runs one.
- `hold`: a project that replays before switching keeps its engine until the new one has passed.
- `savings`: what a reused report layout saves, replayed over the project's record changes (simulated).
"""
