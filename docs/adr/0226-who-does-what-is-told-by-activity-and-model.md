# 0226 - Who does what is told by activity and model

Status: accepted
Date: 2026-12-31

## Context

[The right model for each kind of work](../concepts/model-fit/README.md) begins with a table that changes nothing: which
activity took what, on which model. The ledger files a call under the place in the program that made it. That is finer than
what a person would choose a model for, and `design` holds several things that only the tag tells apart.

## Decision

1. **Twelve activities.** `activities.activity_of(surface, tag)` is the one place that says which call is which. It is read
   from the row, so earlier calls have an activity too. To the eight of the design came planning, web search, pictures and
   the trying out of engines, because each runs on a model of its own or is large by itself.
2. **`GET /ledger/activities`**, for a month or the last 30 days, for one project or all: a row for each activity and model
   with its calls, tokens, cost, failures and the middle one of its waiting times.
3. **One table in Settings, "Who does what"** (`#settings/who`), and a way to it from Monitoring. Time, project, model and
   order are set in its head. An activity done by several models opens into them.
4. **What is not known is said.** A call on a plan shows tokens and "on your plan", never a price; calls that did not tell
   their tokens are "not known".

## Consequences

- The table does not say how well the work went, and nothing can be chosen in it. Both belong to the next steps of the design.
- An activity's waiting time is a span over its models, not one figure: a middle of middles would be wrong.
- "By kind of work" in Monitoring keeps the finer kinds.
