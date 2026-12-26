# 0106 - How a project stands is read from what is in it

Status: accepted
Date: 2026-12-26

## Context

The three steps in a project's head and the word beside its name in every list were worked out from its phase
alone. The phase says whether the person delivered or closed a project; it says nothing about what was made. So a
project read "In use" from the second it was signed, over empty panels, and the build-up it came from read
"Built". In one night of trial (25 to 26 December 2026) the test person, invented and played by a model, asked
whether the app was really built: "it says 'In use' and there is nothing here to use." Athena said it was not,
and the page went on saying "In use".

## Decision

1. **An open-ended project says how many of its goals are done.** Dropped ones are not counted. With none it
   says so.
2. **A project with a folder whose onboarding nobody signed says that it is not set up yet.** Its Build-up step
   still reads "Questions", and whatever was said in it makes nothing of it.
3. **A project with nothing in it says it is empty so far.** For one that a build-up made, nothing means nothing
   its page could show: no record, file, site, app or twin. A conversation there does not count, because it is not
   what the panels promised. For any other project a word said or kept counts as well.
4. **The daemon answers this** (`goals`, `empty`, `onboarding` on the project's summary), in the one read that marks the
   list. The window only words it, by one function for the head, home, the project list and the project's page.
5. **"Built" is not said of panels.** A signed build-up is "Set up", and its panels stand empty until something
   goes in. Before the signature the step after it reads "After you sign".
6. **Delivering is not suggested for an empty project.** The step Develop stays, so nobody is kept from it.

## Consequences

- "Delivered" and "Closed" stay the person's own words: they come from a button.
- A goal is done when its merge is signed or the person says so. How good it is, the number does not say.
- An empty project with a schedule reads as empty until the schedule brings something.
- Rejected: asking in the window from the counts it has (it knows no twin, file or site, and would call a
  project empty in which a twin answers letters); a percentage (goals are not of one size).
