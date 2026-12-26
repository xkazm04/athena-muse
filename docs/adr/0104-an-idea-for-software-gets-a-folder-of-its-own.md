# 0104 - An idea for software gets a folder of its own

Status: accepted
Date: 2026-12-26

## Context

A sentence that asks for an app was planned like any other request. Its signature made a project of empty
panels, and its page then said "Built", "delivered" and "In use" while nothing had been built. In one night of
trial (25 to 26 December 2026) the test person, invented, played by a model and no programmer, asked where the
app was. Athena said she cannot build it there, and named no way to where she can.

Software is files in a folder, and Athena builds only in a git repository that already has a commit (ADR
NEXT-a, [open work](../features/open-work.md#decisions)). Somebody with nothing but an idea has none and may
not know what one is; in the trial a second person, who programs, had to make it by hand. The questions she then
asked about it (which commands check it, which program works, in what containment) were for that second person
too.

## Decision

1. **She asks where it is built before she plans anything.** The reading of a first sentence may answer that
   it asks for software somebody has to build, with a name for it, in the place of a plan. Then there is one
   question with three answers: a folder made for it, a folder it has already, or only the plan.
2. **The folder is made by the signature, not by the button.** It gets a readme with the idea, a list of what
   stays out of the history (keys first) and a git history that starts with both. Until then nothing is on the
   disk, so an idea that is discarded leaves nothing there. When a step after it fails, exactly what was put
   there is taken back, and nothing else that lies in it by then.
3. **The questions are about the idea.** What it is for, what it must be able to do, at most four more of her
   own, when she may build, and whether the program that builds may run. What the person asked for is ticked;
   what she would add is only offered. What only somebody who programs could answer she settles, the signature
   says it, and How she works changes it. The last question she never answers for them.
4. **The readme is written by rule.** The person's words stand in it whole, with what they answered. No model
   writes it, so whoever builds reads what was said and not a retelling.
5. **She offers `Athena/<name>` in the home folder.** The person may name any other. Not Documents, which a
   cloud drive often keeps: it would copy the history while git writes it.
6. **One folder is one project's**, also when the folder is gone: its project would work on in whatever stood
   there next. She offers no such place and refuses one that is typed.
7. **In a folder that is there** the request becomes that folder's onboarding, with the person's sentence at
   its head. A folder whose questions were discarded is taken up again with the empty project it left. **With
   only the plan** she is told that nobody builds from it, so it may promise nothing built.

## Consequences

- From the signature on it is an adopted folder like any other: the same roadmap, runs, line and signatures.
  Nothing in those had to learn about ideas.
- An idea costs one more question and one more call to the engine. On the one real walk (Claude Code, Sonnet, 26
  December 2026, n = 1) her eight questions were there 16 seconds after the folder was named, and the folder
  was signed less than two minutes after the sentence.
- git has to be on the computer. Where it is not, the question says so and looks again when asked. A computer
  with neither Claude Code nor Codex is said too and stops nothing: the folder and the roadmap are made, and
  building waits for whichever of the two is put on it.
- When a step fails and another program holds a file of what was made, she tries again for two seconds. What
  still stays is said with its place, not passed over.
- In a folder of another repository the new folder is a repository of its own inside it. That is not said.
- **Open:** a request her reading takes for something else still gets an ordinary plan. A project that grows
  is not asked, though the growth may be software.
- Rejected: making the folder when the button is pressed (discarding would leave a folder, or delete one);
  building it beside and renaming it into place (Windows refuses that while any program holds a file in it);
  starting from a template for each kind of app (it picks a technology before anybody asked for one).
