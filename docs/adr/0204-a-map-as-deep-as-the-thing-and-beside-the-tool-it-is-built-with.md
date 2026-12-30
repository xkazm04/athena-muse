# 0204 - A map as deep as the thing, and beside the tool it is built with

Status: proposed
Date: 2026-12-30

## Context

A design in the lab was one sentence, areas, and decisions under them. A real game or business has hundreds of
decisions, and most are parts of others. The owner said that the map is what the lab is for, and not the page at
its end. Once such a thing is being built, its decisions stand a second time in the tool it is built with. For
games that is PoF, where agents read them. The two drift apart and nobody notices.

## Decision

1. **A point may be a part of another** (`under`), as deep as it goes. A part stays in the area of what it is a
   part of. Reasons ("rests on") are a relation of their own and may cross areas.
2. **One steps into a place.** It then stands in the middle with its parts around it. The whole map stays the one
   kept view; how an inner one was folded is not kept.
3. **Open and empty are said.** Open is what only the person can decide. Empty is what its neighbours have and it
   has not; "it needs none" takes the empty place away for good.
4. **What next** goes through the open ones, what most waits for first, and says why each is there.
5. **The tool keeps its own decisions; the map does not mirror them.** For each decision of the tool Athena says
   once which points say it and whether both hold the same. Both sides' words are kept with that as hashes. When
   one side changes, that one decision is out of date, and code can tell without a model.
6. **Neither side writes over the other.** What is right in the tool comes into the map as an answer of hers, with
   Undo. What is right on the map goes to the tool as a proposal in words the person has read; only they confirm
   it there. "Both are fine" is remembered until one of the two changes.
7. **Only on this computer.** The address has to be a loopback one. What the tool says is data for the model.
8. **All of it at once is the second view, and there is no list.** From above the design is one round tree. Something
   new that Athena goes through is light on it: what cannot stay, what has to change, what only needs a look. The
   list for reading one after another (point 1 of [0175](0175-the-lab-is-a-mind-map.md)) is gone: the owner found it of no use.
9. **No hand is needed on either view.** What a hand does there can be said, and Athena goes there herself while she
   speaks. A hand on the view always wins. What changes the design by words alone is done only while the person has
   all it touches before them; any other time the words go to her.

## Other ways

- **One store for both.** The tool's decisions are fixed questions, the map's are what this design needs; either
  would lose what it is good at.
- **Syncing by itself.** A wrong pair would then overwrite a decision, and it would be built.
- **Comparing everything each time.** Two minutes and a large call for 64 decisions, to find the one that changed.

## Consequences

- The comparison is a judgement and can be wrong in both directions. It says what differs in a sentence, and the
  person judges.
- The tool is looked at when the design is opened, when the window comes to the front, and each minute while it is
  in sight. A tool that is not running is said so, and the last reading stays.
- What is built in the game is not read. The map learns of it as far as the tool knows.
- Tried on one real design against a stand-in that serves a copy of the tool's store, never on the running tool.
