# Concepts: which of them live

One line for each folder, judged on 28 December 2026 (the two newest on the 31st) by the code and the decision records, not by what the folder says of
itself. **Alive**: code or tests read it, or it is still the target. **Built**: it is in the app; the feature page is
the truth, the folder is how it was planned. **History**: kept because a decision record or another page links to it.
Build from a feature page or from something alive, never from history.

| Folder | What it is | State |
|---|---|---|
| [website](website/README.md) | The public website: three versions of the chosen direction, four pages each, to be tried | **alive**: prototypes, paused; the owner picks one ([next steps](website/NEXT.md)) |
| [trial](trial/README.md) | A free trial on our own key: gateway, pool of accounts, the way from the website into the app | **built** up to the cloud ([trial.md](../features/trial.md)), hidden in the app; paused before Google Cloud ([next steps](trial/NEXT.md)) |
| [swarms](swarms/README.md) | Many contained agents on one goal, here and on paired computers, with Athena deciding | **built** ([swarms.md](../features/swarms.md)); open: its final look, two real computers |
| [portable](portable/README.md) | What an Athena without an installer would take, and three things it could promise | **alive**: findings, nothing built |
| [small-window](small-window/README.md) | What the small window of Ctrl+Shift+Space was, and one line over the screen instead | **built** ([her small window](../features/her-window.md)) |
| [model-fit](model-fit/README.md) | Which model does which kind of work in a project, tried on the person's own past work, proposed by Athena, applied by the person | **alive**: a design, nothing built; it begins with a table that only reads |
| [project-pages](project-pages/README.md) | How a project's own page should look and what it is good for: what is settled, two rounds that were turned down, the accepted direction, the questions | **alive**: accepted in a study, not yet in the app; [a look of its own and one table for every page](project-pages/OWN-LOOK-AND-TABLES.md) are **built**, with what is open |
| [athenas](athenas/README.md) | The contract, the viewer and the notes for her forms as living beings | **alive**: the forms themselves are in the app (`apps/desktop/public/athenas/`), the contract they keep is here ([ADR 0109](../adr/0109-who-she-is-on-the-screen-is-a-setting-and-her-light-may-follow-the-clock.md)) |
| [next-gen-ui](next-gen-ui/README.md) | Lumen: the prototype, the build-up's framework and 50 golden paths | **alive** as a test set: `golden/` feeds the golden walks ([golden-walks](../features/golden-walks.md)). The window itself is **built** ([lumen](../features/lumen.md)) |
| [personal-agent](personal-agent/index.html) | The target: what Athena should be, with a gap list against the code | **alive** as the target; its gap list is a reading of one day. [ADR 0029](../adr/0029-the-desktop-owns-delegation.md) is still proposed |
| [business-channel](business-channel/README.md) | One real business walked through Athena, in five phases | phases 0 to 2 **built** ([records](../features/records.md), [report](../features/report.md), [routines](../features/routines.md)); of 3 there is the [connection to another program](../features/apps.md) and the record of a release, but no upload; 4 is **history**: its stage is gone |
| [people-phase-2](people-phase-2/README.md) | The scan and the plan for sharing a project without losing anything | **built** ([people](../features/people.md)); a run between two real computers is open |
| [the-spread](the-spread/MIGRATION.md) | The plan that made the conversation a book of spreads | **history**: built in November, gone with the old small window ([ADR 0225](../adr/0225-her-small-window-is-one-line.md)) |
| [ai-ux-contest](ai-ux-contest/BRIEF.md) | The brief from which The Spread was chosen | **history** ([ADR 0024](../adr/0024-the-conversation-is-a-book-of-spreads.md)) |
| [universal-ui](universal-ui/README.md) | The first study: five invented projects in one view | **history**, followed by Lumen. `scripts/showcase_fixture.py` still takes its pictures from `assets/` |
| [workspace-studies](workspace-studies/README.md) | The second study: Flow and Depth compared | **history**, followed by Lumen, whose prototype still loads its `map.js` |
