# 0120 - The window draws as much as its computer draws in time

Status: accepted
Date: 2026-12-27

## Context

The look is made of light behind frosted glass: three drifting lights under a 70 px blur, a 22 px blur of what is under
every panel, a grain blended over the whole window. On a computer with a graphics card of its own that is nothing. On a
weak one each of the eight steps a second of the light, and each scroll, draws all of it again.

The owner asked for a window that is "beautiful for normal and high end computers, performant without lags for low end
devices". Only one look existed, and the one switch (calm motion) stills it without making it cheaper to scroll.

## Decision

1. **Three tiers.** `full` is the look as it was, and no rule of the tiers touches it. `light` keeps the light, still and
   drawn as soft gradients, and gives the panels a ground in place of the blur. `plain` keeps one glow and solid panels.
   Only paint differs: sizes, places, words, contrast rules and what she does are the same.
2. **The window measures its own pictures; it never guesses from what the computer says of itself.** Once open and idle
   it takes stretches of 90 pictures (or 3 seconds) and looks at the time that 95 of 100 stay under. Over 40 ms it goes
   down one tier, over 100 ms to `plain`. Under 25 ms four times in a row it goes up one. Between the two it stays,
   and the run begins again. After a step down it does not go above it again in the same look.
3. **It looks for 30 seconds at most, then stops.** It looks again when the person comes back after five minutes, and when
   the window has grown by a third. It does not measure while the person is in another window.
4. **This computer's result is kept in the window's own storage,** not with the settings: another computer has its own. The
   next start opens with it and tries to go up. What was too much twice is left for a week.
5. **The person's choice goes before all of it:** `Look.effects` is `auto` (the default), `full` or `light`, in Settings,
   Look. `plain` is not offered: it is a floor for a computer, not a look somebody picks.
6. **A change of tier is one attribute on the root.** Nothing is mounted again. The rules are in one sheet,
   `lumen/theme/tiers.css`.

## Measured

27 December 2026, the owner's computer (20 cores, its own graphics card), headless Edge, 1440 × 900, one run each:
`node scripts/perf/probe.mjs --only idle,hands --scale 500 --places use-relay --tier <tier>`, with `--no-gpu` for a
computer without a graphics card. The times are between two pictures while the page scrolls, 95 of 100 under it.

| Without a graphics card | `full` | `light` | `plain` |
| --- | --- | --- | --- |
| Relay's page at rest, drawing (share of a core) | 71 % | 0 % | 0.4 % |
| Home scrolled | 87 ms | 18 ms | 18 ms |
| Projects scrolled | 96 ms | 40 ms | 18 ms |
| A key typed at home, middle | 52 ms | 3 ms | 4 ms |

With the graphics card and a processor four times slower: projects scrolled 53, 50 and 39 ms; home 25, 18 and 19 ms.
Left to itself without a graphics card the window went from `full` to `light` between 6 and 14 seconds after it opened and
stayed there; with one it stayed at `full`. A real weak laptop and the app's own window were not tried.

## Consequences

- A weak computer shows `full` for the first seconds of its first start and then changes. Starting everyone low and
  going up would hide that, but every good computer would then open in a lesser look each time it is new.
- A picture is at least as long as the screen's own beat, so the measurement sees that a tier is too much and not how
  much room is left. That is why going up is an attempt, and why a second fall ends the attempts for a week.
- The edge of light round a lit panel now stands still while the person is in another window, in every tier.
- Her small window follows only the choice's attribute; its own backdrop has no tiers.
- `scripts/look.mjs` and `scripts/perf/probe.mjs` name the tier they show (`--tier`, `full` unless said), so a picture or
  a figure does not depend on how fast the computer was at the time.
- Rejected: going by the number of processor cores, the memory or the name of the graphics card (they say nothing true
  about a window's drawing); a tier for each effect on its own (nobody can test the combinations).
