# The view from above, seat opus

**The form.** The design as a page seen from a height. Its middle is a band across the window; its areas hang on it, half above, half below, each over as many columns as it needs. Places run down the columns in their own order: names where there is room, short lines for the rest, as print looks from far away. A new thing comes in at the band; light runs along the branches to every place it touches. Those stand out as words where they are, the rest sinks into lines.

**What else I thought of.** A ring wastes the corners and has no names for the outer places. A treemap is boxes, and one place more reshuffles it. In a drawn country names soon lie across each other. A graph is never the same twice. A grid of areas against kinds of impact loses the design. Words need lines and columns, so the page won.

**Best at.** The four clashes are read in place without a press at 1440x772 and 1920x952; "11 of 177" beside an area says how far it reaches. Finding, open places, what she speaks of and what rests on what use the same standing out.

**Weak at.**
- At 1280x592 one or two clash reasons end in dots (whole when pointed at), and some touched places are only bright lines.
- Of 16 changes, 9 show their reasons at once at 1440x772.
- Two areas side by side have nothing to do with each other.
- With 2,408 places about 70 have names at 1440x772; the rest when pointed at, or one level in.
- More than twice as many areas as columns fall back to one list (`data=full`).

**Measured** (shared computer, headless browser, page settled).
- An impact coming in: 22 to 35 ms of script at 2,408 places. Mounting the view anew: 39 and 48 ms. A cold first opening was not measured.
- Moving: 1 or 2 late pictures as an impact comes in, 50 ms at worst, else 60 a second.
- One place more, tried at about 150 spots per design and size, with estimated letter widths: half the time under 0.3 % of places move over 40 px; in the worst tenth 1 to 18 %; at most 28 %.

**Not tried.** A real screen reader, touch, a real daemon.

**What the lab must give it.**
- The band has its own field, so CSS from here hides the app's dock. The microphone and the card for signing are in that dock: both need a place before this ships.
- Never hide that dock with `display: none`: she sits in it, and without a size her first drawing froze the window for 5 seconds. It is `visibility: hidden` here. Why it takes so long I did not find out.
- A steady `impact.id` while she refines a finding.
- An answer to `ask` goes through `onSay` without places, and looks like a new wish. It needs a call of its own.
