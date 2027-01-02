# 0242 - An app sets Athena up on one signature

Status: accepted; amends [0032](0032-a-chosen-engine-that-cannot-run-stops-and-asks.md) (who chooses the engine), [0068](0068-a-connected-app-reaches-athena-until-revoked.md) and [0231](0231-an-app-looks-after-projects-on-one-signature.md) (2, 9)
Date: 2027-01-02

## Context

With no engine chosen Athena's answers are simulated, and she never takes an installed program for the person. Only the window could
choose: an app that looks after projects could give one project an engine, not her. The owner wants her set up without the
window as the setup does it: what she thinks with, her voice, who draws.

## Decision

1. **Two tools for a connected app:** `setup_show` reads how she stands and what each choice lacks here; `setup_change` changes the engine
   and its model, how she hears and speaks, and who draws. Each is ticked by name; an app connected before gains neither.
2. **The person still chooses:** the one signature on the card of the connection, which says that what they tell her, their voice and
   what is to be drawn then go to the company behind it, on their plan or key. Without it nothing changes, and no program is picked by itself.
3. **The same functions as the window's,** so each refusal holds: an engine that cannot run here, local-only, a project that replays before
   it switches. Only the person switches over that. A program that says it is signed out is refused here too: nobody is at the
   window to see her stop.
4. **A change is whole or none.** `try_first` sends the setup's small fixed message before anything is written, and nothing is written without an answer. It counts as
   one of the app's questions. A model nobody lists is taken only that way.
5. **No key, no password and no sign-in comes through a tool,** because what a tool is given stands in a model's conversation. Spending
   limits and local-only are not changed either.
6. **Each change writes a receipt** with the app's name. An app for certain projects changes nothing here.

## Consequences

- An app with `setup_change` decides to whom the person's next words go. The card says it; words the app reads elsewhere could lead it there, and the receipt and
  the bar at the top show it.
- Pictures on a key cost money within the limit the person set.
- A name, her form, her light and how she puts things are not among it: they are judged by eye and ear.
- Turned down: an engine as one more setting of `project_configure` (it is no project's), and a variable or a file that the app reads at its start
  (`ATHENA_ENGINE` stays for tests: it never shows as the person's choice).
