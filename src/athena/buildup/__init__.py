"""The project build-up (ADR 0080, ADR 0091): one sentence becomes a project through a few questions, each
of which visibly changes the blueprint.

Athena writes the plan under a strict schema (`plan`); the daemon computes everything else from it and
the answers (`blueprint`), applies the framework's rules itself (`rules`: the budget, the intake and the
archetype, the gates and the locks), keeps the session (`store`, `session`) and, at the signature,
creates or grows the project and its workspace spec. The scripted engine replays the 50 golden paths
(`golden`), so the showcase, the tests and the other tracks' walks run offline."""

from __future__ import annotations

BUILDUP_PREFIX = "bld_"
