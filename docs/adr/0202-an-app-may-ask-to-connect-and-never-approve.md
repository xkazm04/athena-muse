# 0202 - An app may ask to connect two computers, and never approve it

Status: accepted
Date: 2026-12-30

## Context

The owner wants to start the connection from Claude Code: ask there, and then only approve. What Claude Code may use
on this computer can reach every route of the window, since the window's token lies in a file of the same person. So
what it is given has to be drawn by us; the token does not draw it.

## Decision

1. **Ask, wait, read, check.** The command line `athena-devices`, the skill `/connect` and five tools for connected apps
   (`devices_list`, `device_connect`, `device_connect_status`, `device_message`, `device_check`) do these four things.
   None approves, and a test holds that none of them reaches a route that does.
2. **The tools are ticked by name** on the card the person signs ([0068](0068-a-connected-app-reaches-athena-until-revoked.md)). An app
   connected before does not gain them.
3. **An app's message to the other computer is the app's there too.** It arrives with the app's name, is kept under
   the role `app`, and taints the turn from its start. That turn stands outside any project, so it holds none of the
   person's memory or conversation, and all it can do is ask to keep a fact, on a card. An app connected for certain
   projects only may not send one, and an older Athena, which would keep the words as the person's, is not sent any.
4. **The check tries each thing** and says `works`, `failed` or `not_ready` for each. It leaves nothing in either
   memory, asks its one question under its own name, and never starts work on the other computer.

## Consequences

- An answer the other Athena gives an app knows nothing of the person. That is the price of not telling an app what
  she remembers.
- A program of the same person that reads the token itself can still do what the window can. That was so before.
