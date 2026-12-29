# The look with a scene

One look of several; what holds for every page is in `DESIGNING.md`. Its sheet is `look.css`, laid in before the page's own style. A page in it: `example.html`, its words `example.json`. How the scene is drawn: `DRAWING.md`.

At the top a drawn place that belongs to this project alone stands on a lit line. The way so far runs along the line, and under it a quiet board says what is theirs, what comes and what is new.

## The overview, from top to bottom
1. **The line of places** (the frame draws it from the `places` you name): four to seven words for where things are kept in this project, in this person's words.
2. **The scene** (`athena.scene("scene")`, drawn before you came) stands on the lit line. Beside it, in the largest type, **the one or two things this project is about**: what they protect, where it is going, what they are glad of. "Move-in target 29 May"
   and "€1,600 over". Or only one: "Dad bought his own paper." Over each a short line that places it, under each a line that says what stands behind it. Each opens.
   No word stands over the drawing. Beside a drawing in the middle a fact has under a third of the width: "€1,679 for each of you", not the same amount three times in a row. A fact that needs more is `.fact.wide` alone, with the drawing at the right (`.art.right`) and no `.fact.end`.
3. **The way so far, on the line**: the months (or weeks, rounds, chapters: whatever this project counts in), each with **two or three words for what it led to**, not what was busy in it: "Rot found", "New roof", "Cables in". What is to come is there too when
   there is an end; without one the way ends today. Today is warm and has the bird, and its words say something true about today, never "You are here". Each opens.
4. **A board of two or three parts** under it, unlike in width and in form, each with a heading that opens the whole of it:
   - *theirs*: one or two surfaces (`.glass.card`), the only surfaces on the page, each with one decision or act, its last good day, and what hangs on it in one line; it may have a small drawing;
   - *what comes*: a list with days, four to seven lines, one thing in each, who and what. Name it by what it leads to ("Before plaster"), or make it the week when the week is how they live;
   - *since you were here*: three or four things that are different now, each in three words and one short line. Good news counts.
   **What stands first is what would worry them most if they knew it**: what is late and holds up the rest, a pace that has doubled, somebody who will not be there for ever. Choose it by its state and its day, never by its place in the alphabet; and when that is what this day is about, it is the large fact.
   Which parts, in which order and how wide is your decision: it follows from what they do most. A shop lives by its day, a wedding by its answers and its day in June, care by who comes this week.
5. **The writing line** at the foot (the frame draws it): whatever comes to mind is written down there.

All of it stands in the window without scrolling, in the room the app leaves a page: 1440 by 711 on a usual screen, 1280 by 628 as the app opens, 1280 by 548 in its smallest window. When it does not fit, take out a line, never make the type smaller.

## What makes it calm
- **Few words, and the right ones.** "Greta · 11 windows" and under it "€7,000 due on delivery". A title has two to five words, the line under it at most nine. No sentence twice. What they would say aloud, not what a system would print: never the name of a field, a state or a key.
- **Three sizes and no more** on the overview: the large facts, the names, the small lines. Nothing under 15 px.
- **Warm is a word**: the class `warm` and the warm edge of a `.glass` mean "this waits for you" or "this is not well". At most four warm things on the overview, the bird and the cards counted. If five things are warm, none is. A button that writes something down is not warm (`primary` is not); only the answer to what waits for them is (`primary yours`).
- **Lines, not boxes.** Lists stand on hairlines. Only the one or two things that are theirs have a surface.
- **Edges agree.** Everything hangs from the page's two outer edges and the columns between them. Parts of the board begin at one height and end at one height: put the lines of a list into a `.fill` and it shares the height out.
- **What is not known is said**, once: "No price yet". A figure or a list that leans on something nobody has told has no number and says `why`: show what is missing and where it can be told, never a nought.

## The classes that are there
You see them in `look.css`; they carry the look, and you add your own for what is only here.
- overview: `.scene` holds `.fact` (left), `.art` (a button around the drawing), `.fact.end` (right) and `.beam`; in a fact `.overline`, `.display`, then plain lines, `.dim`. `.trail` holds one button for each stop: `<i>` or the bird, a `span` with the day, a `b` with the word; `.now`, `.later`. `.board` holds the sections: a `.section-link` as the
  heading (`span`, `small`, chevron), then `.glass.card` (`.eyebrow`, `strong`, `.say`), `.fill` with `.line` (`time`, `span` with `b` and `small`, chevron) or `.news` (`b`, `span`).
- views: `.title` (a `div` with `h1` and `p`), `.split`, `.section`, `.row` (`span` with `b` and `small`, `.edge`, chevron), `.tabs`, `.table`, `.event`, `.totals`, `.note`, `.empty`, `.words`, `dl`, `form.stack.glass.inset` with `.field`, `.option`, `.primary` (and `.yours`), `.secondary`, `.link`.
- the bird of today: `el("svg", { class: "bird", viewBox: "0 0 42 39", "aria-hidden": "true" }, el("path", { fill: "currentColor", d: "M1 38l13-13 7-8q2-9 10-9L40 1l-6 10q1 10-7 15l-4 2 3 5-1 0-4-4-3 1 4 3h-2l-4-3-7 1-8 4 12-8Z" }), el("circle", { cx: 30, cy: 11.5, r: .92, fill: "var(--ground)" }), el("path", { d: "M11 28q14-5 18-11", stroke: "var(--warm)", "stroke-width": 1.2, fill: "none" }))`
- the chevron: `el("svg", { class: "chevron", viewBox: "0 0 16 16", "aria-hidden": "true" }, el("path", { d: "m6 3.5 4.5 4.5L6 12.5" }))`
