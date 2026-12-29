# NEXT-R - One agent's work is read by another before it is signed

Status: accepted
Date: 2026-12-29

## Context

A single agent wrote its own tests and passed them. Its card told the person "I have not read the change myself.
Look at it before you sign", which leaves the reading to somebody who may not read code. A swarm has a second
reader for each piece (ADR 0180), and that reader was the part of the swarm that found what the tests did not.

On 29 December 2026 the same goal went to one agent and to a swarm (`docs/concepts/swarms/EXERCISES.md`, 2). The
agent's work passed its own tests and 40 hidden ones, and held one serious fault: a check that never ends when
records link in circles. Its whole change, 139,000 characters, was then given to a reader with no tools: in all
four readings it named that fault, in about ten seconds and 56,000 tokens each when read whole. The work had cost
11.4 million.

## Decision

1. **Every run whose checks pass is read before its card**, by a model of the project's own engine that is told
   the goal and shown the change, not what the agent says of it. It has no tools and changes nothing.
2. **What it finds goes back once** (`run_sent_back`, 0 to 3; 0 turns the reading off). An agent gets the remarks,
   fenced, and is told to look whether each is a fault and to leave the others. The checks run again. Its answer
   goes to the reader at the second reading, as a claim to look up in the goal and the change.
3. **A mend can only help.** When it fails its checks or breaks, the version before it stands.
   No reading ever fails a run or holds a card back.
4. **What is still open is said before the signature**, in the reader's words, on the same card a swarm's chapter
   uses. The card also says when it was read and nothing was found, and that a reader can miss something.
5. **The change is read whole** up to 160,000 characters, a swarm's pieces too. Read in parts, a reader asked for
   tests that stood in another part.

## Consequences

- A run costs one or two readings more, and a mend when something is found. It takes that long to reach its card.
- The reader is no proof. It is a model, and it reads what an agent wrote, which can try to talk to it; that is
  fenced and told apart, and the worst it can do is to let through what the person was going to see anyway.
- With an engine of another maker than the agent's, the project's code goes to both, as before (ADR 0135).
- **Measured the same night on two more changes.** The first real run read this way (13 remarks mended, 5.0 million
  tokens) ended with one open objection, and it was wrong: the reader missed a line of the document that the agent
  had named in its answer. That is why the answer is shown.
- **It never runs dry.** A reader given a mended change finds the next, rarer case. So the number of times is fixed,
  and what is left is the person's to weigh.
