# 0195 - One signed plan, several agents, chapters at the end

Status: accepted
Date: 2026-12-28

## Context

One run is one agent on one goal, and each run asks for its own signature. A goal that is too large for one
agent waits for a person between its parts. Several agents at once would be quicker, but three things go
wrong with them: an agent says it is done when it is not, two agents write in one file, and nobody knows
afterwards what was decided without the person. The design is in `docs/concepts/swarms`.

## Decision

1. **The signature is on the plan that was read.** A plan has pieces, areas, an order, chapters, limits, devices
   and the way one test file is run. Each change before the signature gives it a new `rev`. The signature names
   the one that was read, and another one is refused in the transaction that would sign. What was looked at
   when the plan was drafted is looked at again. Only the window's routes draft, change, sign, stop or answer.
2. **A row in the store is the whole truth.** Every step reads it, changes it and writes it in one transaction,
   and acts on the world afterwards. What starts now is reckoned by a function without effects
   (`next_moves`). Tokens set aside are reckoned from the tries that work, never kept as a sum, so they cannot
   outlive a try.
3. **An agent's own verdict is not read.** Athena puts the yardstick's files back, checks the area, runs the
   tests on her own instrument, and then asks a reader that sees the goal and the change. Tests must fail on
   the start commit, and they must load there: a file that breaks while it is imported has tested nothing.
4. **The reader is the project's own engine.** A second maker's model would read better, but it would get the
   person's code without a yes that names it (ADR 0032, 0135). So it is of another family than the worker where
   the project's engine is one. A scripted engine drafts a plan that says Simulated, and cannot sign one.
   It gets what the planner and the agents get: the files the goal names, what the tests are for, and that a
   build's tests are another agent's. It sends work back only for a fault, all of them at once. **A piece
   goes back twice at most.** The third version goes in when its tests hold, and what the reader still says
   against it stands on the chapter's card before the signature. A reader finds a rarer fault every round: the
   measured swarm dropped its best part that way, with every test passing. The person can weigh an objection,
   and cannot weigh what was thrown away.
5. **Athena alone writes the swarm's branch.** A piece starts from what is joined, and its tests and those of all
   joined pieces pass on the joined tree before it goes in.
6. **Chapters are ordinary finished runs**, written in the transaction that ends the swarm, stacked as ADR 0102
   stacks runs. Signing, declining, lifting and checking again are that service's, unchanged. The last
   chapter's files are the tested branch's, by the tree's id. The goal is done when the last chapter is
   decided and one of them went in. A chapter cannot be built again by one agent.
7. **One at a time.** A swarm and an ordinary run on this computer keep each other out, both ways, and the
   refusal says which one works. A swarm that waits for an answer still holds the place.
8. **A limit stops what starts, not what works.** At a limit the joined pieces are handed over and the rest is
   named. At the plan's own line she waits when the plan opens again within the swarm's time, and hands over
   when it does not.

9. **The whole is checked once, and somebody looks after it** (added 29 December 2026, after [measuring](../concepts/swarms/EXERCISES.md)). The
   project's checks run on everything together; a chapter known only from there is checked by itself when it is signed, before it goes in.
   After several parts one more agent tidies up, in a chapter of its own.

## Consequences

- One signature can carry a night, and every chapter can still be refused.
- An agent that works when the minutes run out ends its try, so a swarm can take a little longer than its limit.
- With `swarm_tries` 1 a plan has no try to spare, so she cannot split a piece in it.
- Two chapters that change the same place of a file hang together: when the first is declined, the second ends
  with it and says why, as with any two runs.
- Where the project's engine is of the same family as the workers, the reader is too.
- A chapter can go in with a known fault. It is named where it is signed, in the reader's words.
- One agent did the measured goal whole for about an eighth of the tokens (`docs/concepts/swarms`, Measured). The plan
  therefore says when one agent would do.
- **Open:** for which goals a swarm pays at all, and with it the limits' defaults.
