# 0198 - Several agents may stand in one working copy

Status: accepted
Date: 2026-12-30

## Context

A swarm gives each agent a copy of its own (ADR 0195). In two nights of exercises
(`docs/concepts/swarms/EXERCISES.md`, 6 to 8) the joining of those copies was what made swarms slow and dear: each
piece needs its own packages, its own reading, and every check anew on the whole. 23 small faults took one agent 20
minutes, a swarm of four 186 and a swarm of eight 244.

Four contained agents were then put into one copy, each with a part, and a fifth went over the whole at the end. 23
such faults took them 12 minutes, and a feature whose parts need each other 29, against 42 for one agent. No agent
overwrote another's work in either run. It cost a quarter to three quarters more tokens than one agent.

## Decision

1. **A run may have several hands** (`run_hands`, 1 to 6). The default is 1: it buys time and pays in tokens, and that
   is the person's choice.
2. **A model without tools cuts the goal** into parts, or says that one agent should do it. Code holds the number to
   the setting; no usable answer means one agent.
3. **Each is told the whole goal, its own part, and the others' parts by name**, to read a file again right before
   changing it, and to leave alone what fails elsewhere.
4. **Then one minds the whole**, alone in the copy: what is missing, what does not fit, what two did twice. It hears
   which part broke off. That one breaks off fails nothing; that all do fails the run.
5. **From there it is a run like any other:** the checks, the second reader (ADR 0190), one card, one signature.
6. **Contained agents only**, and never over work that is there already: that is one agent's to look at.

## Consequences

- One copy, one installation of packages, one round of checks. Nothing is joined, so nothing clashes at the end.
- The parts are not separate commits and cannot be left out one by one. Who wants chapters to sign takes a swarm.
- While they work, a check of the whole says nothing: something is always half done. So each runs the tests of its
  own part, and nobody can tell from outside which of them broke something.
- They all share the time of one run (`run_max_minutes`) and stop together.
- They stand in one sandbox, so one can reach the files of the others. That is the point, and it is no more than one
  agent could reach already.
- A swarm stays for goals that do not touch, for several computers and for work that is signed in parts.
