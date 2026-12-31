# 0231 - An app looks after projects on one signature

Status: accepted; amends [0068](0068-a-connected-app-reaches-athena-until-revoked.md) (5, 10), [0206](0206-one-project-on-both-computers.md),
[0213](0213-finished-work-goes-in-by-a-standing-word.md) (1) and [0215](0215-several-projects-at-once.md)
Date: 2026-12-31

## Context

Adding a project, saying how it is worked, letting finished work go in and having it on a second computer each took steps in
the window, and some said that nothing but the window reaches them. The owner wants LLM agents to look after projects without
them, on both computers.

## Decision

1. **Eight tools for a connected app:** `project_show`, `project_add`, `project_configure`, `project_plan`, `project_share`,
   `project_offers`, `project_take`, `work_settings`. Each is ticked by name; an app connected before gains none.
2. **The one signature is on the card of the connection, which says it in full:** which commands run, with or without a sandbox,
   and that finished work goes in and is sent on without a signature. After it nothing here files a card.
3. **The same functions as the window's routes,** so each refusal holds: no way in without a check that tests, no word for
   work without a sandbox that was not named, no other repository as a project's folder.
4. **Each change writes a receipt** with the app's name.
5. **A consent stays on its computer.** A project taken from another one arrives with its commands and agents. That it may
   work without a sandbox, and that finished work goes in, is said again on each.
6. **What is left out is what the folder declares,** in a sandbox, and finished work waits. The plan changes by what is named, so two
   who keep one plan do not undo each other.
7. **Adding, taking and the computer's limits need an app for every project.** One for certain projects stays with them.
8. **No tool signs a card, approves a computer, closes a project or erases one.**
9. **`athena-apps`** asks for the connection from the command line and uses it with the connection's own key. It cannot sign.

## Consequences

- An app with `project_configure` can have any command run as the person, unasked. For Claude Code that is no more than it can
  do already; for an app that only talks it is much more, which is why the card says it.
- Her own agents cannot reach these: their runs load none of the person's MCP servers.
- Words an app reads elsewhere can lead it to a change nobody asked for. The receipt shows it; nothing prevents it.
