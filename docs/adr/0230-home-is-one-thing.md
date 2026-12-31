# 0230 - Home is one thing at a time, and the whole talk opens over it

Status: accepted
Date: 2026-12-31

## Context

ADR 0214 kept two kinds of Home beside each other: *One thing*, where she is, and *Panels*, the older page, to compare. The
owner compared them and wants *One thing* only, as the one there is. *Panels* had two things that stood nowhere else: the whole
conversation outside any project, and the needs that were not kept yet.

## Decision

1. **Home is *One thing*.** The panels, the switch in the bar, the keys 1 and 2 and the choice that was kept are gone. The bar
   has nothing in its middle at Home, so what stands on each side has half of its width.
2. **"Everything we said" opens the whole talk over Home,** beside "Everything I did" at the end of her thread. It is in the
   frame of that table (`home/Over.tsx`): it takes the focus, Escape or its button closes it, and leaving Home does too.
3. **What was not kept yet stands beside the talk,** where most of it began: open it, keep it or forget it.
4. **The rest had a place already.** Projects are in the bar and on their page, what waits is on the line, what she cost is on
   Monitoring, what she remembers on her own page.

## Consequences

- Amends ADR 0117 and 0214 (the kinds of Home and the switch), 0118 (the sides of the bar) and 0220 (the table's frame).
- A small window shows as many of the last three things she did as have room over the question box, each whole.
- The sample now holds a talk outside any project, so the page has something to show.
