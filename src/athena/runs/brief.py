"""What the agent is told. Only the roadmap's words, which the person and Athena wrote: the goal, what done
means, why its priority matters, the setup and the checks. Nothing from memory, records, the conversation
or anything fetched goes in; what is in the repository the agent reads itself (LIFECYCLE.md, 6)."""

from __future__ import annotations

import re

from athena.contracts import Goal, Priority

_OPENING = (
    "You are working alone on one goal in a git working copy made for it. Nobody is there to answer you."
)
_RULES = (
    "Read AGENTS.md or CLAUDE.md first when the repository has one, and follow it.",
    "Change only what this goal needs.",
    "Leave git to Athena: she commits what you changed on this branch after you finish, and a person merges "
    "it when they sign. Run no git command that commits, pushes, merges or changes remotes or branches.",
    "Work only inside this folder.",
    "End with a short summary: what you changed, what you checked and what is left. Say nothing about "
    "committing, pushing or merging: Athena commits what you changed on this branch after you finish.",
)


def brief(goal: Goal, priority: Priority | None, checks: tuple[str, ...], setup: tuple[str, ...] = ()) -> str:
    lines = [_OPENING, "", f"Goal: {goal['title'].strip()}"]
    if done := goal["done_when"].strip():
        lines.append(f"Done when: {done}")
    if priority is not None:
        why = str(priority.get("why") or "").strip()
        lines.append(f"Why it matters: {why or priority['title'].strip()}")
    if setup:
        lines += ["", "These commands have been run here already, to set the copy up:"]
        lines += [f"- {c}" for c in setup]
    if checks:
        lines += ["", "When you finish, these commands are run and must pass:", *[f"- {c}" for c in checks]]
    lines += ["", "Rules:", *[f"- {rule}" for rule in _RULES]]
    return "\n".join(lines) + "\n"


def branch_name(title: str, run_id: str) -> str:
    """`athena/<words of the goal>-<id>`; a title without Latin letters or digits is `goal`."""
    words = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:32].strip("-")
    return f"athena/{words or 'goal'}-{run_id[-6:]}"
