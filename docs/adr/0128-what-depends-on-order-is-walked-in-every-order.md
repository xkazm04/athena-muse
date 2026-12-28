# 0128 - What depends on order is walked in every order

Status: accepted
Date: 2026-12-28

## Context

Much of what went wrong in runs, cards and sharing between people went wrong by order: a goal run again while its
merge waited (`0723ea12`), a merge into a branch that had moved (`c9873bad`), one parcel by two ways at once
(`7f3f53a5`). Tests named an order somebody had thought of. The people simulator (ADR 0070) tried many, by dice,
but nothing said which cases its worlds had met, or whether it would notice a bug.

The ideas are those of model checkers; the nearest at hand was the `verify` package of the Blood language, read
and tried on 2026-12-28. A model checker walks a model, a second telling of the rules that can be right while the
code is wrong. Here the code itself is walked.

## Decision

1. **`tests/orders_kit.py` walks every order** of a world's events up to a depth, breadth first, on the product's
   own code, and looks at the rules after each event. The first break found is a shortest one, told as a list.
2. **It says how far it went.** `whole` when no state was left, `cut` otherwise. A cut walk is no proof and is not
   called one.
3. **Every rule is shown a bug it must catch,** planted for the test, and must catch it as that rule. A walk or a
   simulator also names the cases it has to meet; one that is never met fails.
4. **What is stood in for is held to the real thing** by a test that plays the same script on both, and a break
   is a bug only once it shows on the real one.
5. **When to use which.** A walk, where a few kinds of event act on state one computer holds: runs and goals now,
   cards and leases when they are next changed. Dice, where there are too many orders to walk: copies on several
   computers. A named order, for each bug found.

No dependency: hypothesis was looked at, and it samples.

## Consequences

- A world is some hundreds of lines and has to be kept beside the code it walks. It pays where an order can lose
  or repeat something, not everywhere.
- The walks see what happens between events and between two writes. Two threads inside one event are the dice's
  (`people_world_kit`) or a named test's.
- The gates give the walks about half a minute; `ATHENA_ORDERS_DEPTH` goes deeper by hand.
