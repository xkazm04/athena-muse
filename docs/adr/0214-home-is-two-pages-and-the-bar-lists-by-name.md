# 0214 - Home is two pages, and the bar lists by name

Status: accepted; amended by [0232](0232-home-is-one-thing.md) on 2026-12-31 (*Panels* is gone)
Date: 2026-12-31

## Context

The owner went through the window on sample data on 30 December 2026 and ordered these changes. Four kinds of Home had
been kept side by side (ADR 0117) to be compared. The projects stood in the bar as dots in the order they came, and the bar
listed every account of every computer. There were two pages for devices. On Monitoring and Settings words and controls lay
on the open ground.

## Decision

1. **Home is *One thing* and *Panels*.** *Today* and *Everything* are gone, code and words. Who had chosen one of them
   comes to *One thing*.
2. **No picture beside her on *One thing*.** The hourglass was named; the other eight were of the same set, so all went.
   The room above the line on the right is free for what comes there next.
3. **The projects are one list, by name,** opened beside Athena's name on every page. The Pages list is by name too and has
   no description.
4. **The bar shows the accounts in use now,** on any computer that is on, and counts the rest. Its panel has the monthly
   subscriptions and the paid keys in two columns, each kind once with its number and its accounts under it. An account
   shows one line until it is pressed; the one in use here has all its limits open.
5. **One page for devices, `#devices`.** The old one in Settings is gone; `#settings/devices` leads to the new page. What only
   it could do moved there: writing to Athena on another computer, the apps this computer offers, and the figures behind
   "room for work".
6. **What belongs together lies on one card** on Monitoring and Settings: one glass, one hairline, one corner, in every palette.
7. **What she is made of has 30 % of the strength it had** behind the pages: at most 3.6 %, 2.1 % on the sky of the projects.

## Consequences

- Amends ADR 0117 (its kinds two and three), 0118 (which accounts the bar shows), 0197 (threads became cards) and 0211 (its
  figures).
- *What happened, and what comes* and *where everything stands* have no page of their own any more. The daemon still answers
  with them in `GET /home`; her days on Athena's page and the sky of the projects show most of it.
- She sets a device up on the Devices page alone. Her small window has no part in it any more: its side of the conversation,
  the event of ADR 0017 and the shell command for it were taken out on 2026-12-31.
- One computer keeps one key for each provider, so five keys of one provider are five computers. The panel holds them; keys
  with names of their own would need the daemon.
