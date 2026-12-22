# Lumen: one Athena workspace from start to end

Working spec for the [prototype](index.html). Five projects run through the same three phases with
fictional records. Everything runs offline from disk; every number is computed in the page and
labelled as simulated.

## The shared bar

Every project carries:

- **An answer with its uncertainty.** A forecast with a distribution, a price with a range, an
  accuracy with a severity weighting. Never a single unexplained number.
- **Something to steer.** Levers, thresholds or prices you change and watch the consequences
  recompute, including the counterintuitive ones Athena flags.
- **Provenance in reach.** Every figure leads to its records: a ship date to the stream that sets
  it, an OCR field to the box on the scan, a price to the comparables on the map.
- **Work in motion.** Workers, reviews and checks that progress while you look, and land as new
  decisions.
- **A trusted frame.** Anything that leaves the computer (a reply, a brief, a publication, an
  invitation, access to your sources) waits for a signature, shows what was checked, and says
  plainly that it is simulated.

## The stage

A dark spatial stage. Athena is present on it: her attention is a light (the lens) that travels
to what she is reading, while she narrates in one caption line. Where the words she points at
already name the thing (a question's own heading, a panel's name, a path's card), the lens rests
beside them without a label, so it covers nothing you are about to read. Panels reserve their space as
dashed outlines, then materialize when their data arrives. Threads of light connect a claim to
its evidence. A Blueprint mode shows which panels were reused from saved views and which were
composed for this question; the Blueprint chip in the header turns it on in the Use phase. In a
build-up and in the setup the same chip opens the whole blueprint, as B does; Develop has no
blueprint, so the chip is disabled there and its tooltip says why. Setup and Blueprint are lit
while they are on. You can point at anything (Alt and click, or the target button) and ask about
it.

Runtime: [lumen.js](lumen/lumen.js). A scene registers with `L.scene({...})`: panels with
blueprint metadata, a `build(ctx)` that renders into them, a `script` of narrated steps
(`source`, `reveal`, `look`, `label`, `say`, `do`, `wait`), follow-up `prompts`, and calls to
`ctx.sign(...)` for the trusted frame. Reference: [Relay](lumen/scenes/relay.js). A scene with
`stage(ctx, phase)` and its own `phases` draws the whole canvas itself; the first-run setup uses
this.

The stage has a fixed design height of 860 px and scales to the window, so text keeps its
proportions from 1280 × 720 to 1920 × 1080. The 16:9 sizes share one layout, about 1,529 design
pixels wide. 1440 × 900 gives the narrowest stage, about 1,376 wide; the frame carries the class
`narrow` there and a few layouts adapt, among them an interview's wings, the pick intake's
three-way choice, the place intake's side column (its two locked steps keep their names and give
their reasons to the tooltip), Eldervale's verdict tags and the dock's signature card.

Where a row cannot hold all its labels, whole items step aside and nothing is cut mid-word. The
line above the title drops its last items and keeps the full line as its tooltip. A panel's
subtitle hides when it would be cut; it shows again at L1 and as the header's tooltip. The
question panel's Then list and the blueprint's footer show only the items that fit. Labels are
10.5 design px or larger, and a field label drawn on a scan never reads smaller than that,
whatever the scan's zoom; the scan facsimiles themselves are pictures of documents and are exempt.

### Layers of detail

A panel on the overview (L0) carries one figure or graphic and a line of words: the chance of
the date, a short label with its value, a status. Nothing on it is cut mid-word. Body text on
L0 reads at 12 px or more at 1366 × 768 (measured); at 1280 × 720 the stage scales to 0.84 and
the same text reads at about 11.3 px. The expand button in its corner, or clicking into it, opens
L1: the panel takes the stage, the others step back, a breadcrumb reads "Overview › Forecast",
and a column beside it explains the figure and shows all of its data. Any row there, or a mark
on the panel itself, opens L2: the record behind it (the stream with its open issues, the CI
series, the worker's files and log). Escape goes back one layer at a time.

Each panel definition may give `more(ctx)` for its L1 column; `ctx.focus`, `ctx.drill`,
`ctx.unfocus` and `ctx.back` move between layers, `onFocus` lets a scene redraw a chart at
its new size, and `onBack` lets a scene step back inside a panel of its own first (Eldervale's
single guardian returns to all three before Escape leaves the panel). A prompt may carry
`when(ctx)`, so it is offered only while it makes sense. The detail vocabulary (`.lead`, `.rows`, `.row`, `.stats`, `.record`, `.from`) is
shared so every project's L1 reads alike. The same layers apply in the build-up: the blueprint
shows Athena's understanding as one strip (a ring, the need in a sentence and five facets with
what just changed), and its full picture opens at L1. The sentence has two to four lines there,
by the room its wing has; a longer one ends in an ellipsis, keeps the whole of itself as its
tooltip and reads whole at L1. In Develop, the outcome is a band of four facts; its receipts open
at L1.

## The journey: build-up, use, develop

The phase stepper in the header shows where a project stands: **1 Build-up**, **2 Use**,
**3 Develop**. Keys B, U and D switch phases; the address is `lumen/index.html#<project>/<phase>`.
The engine is [journey.js](lumen/journey.js) with its styles in [journey.css](lumen/journey.css).
Each project's content is a flow in `lumen/flows/`, registered with `L.flow(id, { build, next })`.
Reference: [Relay's flow](lumen/flows/relay.js).

### 1 Build-up: from one sentence to a workspace

The person types one sentence. Athena's job is to compose the full picture, from the need to the
final output, through a short series of questions. The person needs no technical vocabulary;
Athena does the technical work in the background and explains it in plain words.

- **Questions that decide something.** As many as the project's profile allows (the budget in
  the [framework](FRAMEWORK.md#3-question-budget) is a ceiling), each of which visibly changes
  what gets built: which sources are read, which panels exist, what waits for a signature. A
  question can be a choice, a multi-select (some options required; a long list scrolls between
  the question and its confirm button, which stays in view), a scale between two ends, or
  an assumption to confirm ("Not quite" opens the alternatives). Projects register their own
  kinds with `J.kind(name, { render, key })`: picking between drafts, correcting a sample,
  sorting cards, placing a pin. Questions can depend on earlier answers.
- **One philosophy, five intakes.** `intake` sets who has the stage. Every build-up uses the
  setup's center layout: the question in front, the blueprint behind it. In an interview the
  question stands mid-stage, 640 wide, with Athena's understanding and what you said (your request,
  every answer, each one opens again) in the wing to its left and the blueprint, drawn narrow, in
  the wing to its right. At 1440 × 900 the wings are narrow, so the reads and the results stand
  two abreast without their second lines, and Change on an answer becomes an arrow. In pick,
  calibrate, sort and place modes the material needs the stage, so the panel keeps its width, the
  blueprint keeps a wing on the right, and your request rides in the panel's header. The header
  also counts the questions answered ("✓ 4 of 7"); the foot keeps the three ways out of a question
  and, after Then, the questions still to come. **B** (or Blueprint on the panel, or the Blueprint
  chip in the header) opens the blueprint whole, beside Athena's full picture; a pill in a strip
  under it names the question to return to, and B, Enter or Escape bring it back. The top of the
  panel names what the last answer changed ("In the blueprint: + Critical path", with Show). A
  project may also draw its own blueprint shape with `J.archetype(name, { render })`.
- **Every question explains itself.** "Why I ask" says what the answer changes. One option is
  suggested, with the reason. Options that would break a safety rule are shown but locked, with
  the rule ("Merging always needs your signature.").
- **No dead ends.** "Decide for me" takes the suggestion and marks it as Athena's. "Not sure yet"
  assumes it and flags it for later; assumptions reappear in the access signature. "In my own
  words" attaches a note. "Decide the rest for me" answers the remaining questions at once.
  Every answer stays in the list and can be changed; changing one prunes questions that no
  longer apply.
- **The blueprint redraws as you answer.** Sources run into panels, and panels run into what you
  get. A first sketch drawn from the sentence alone shows dashed question marks. Each answer adds,
  drops or resizes tiles with an animated reflow, draws new links, and marks outputs that need
  a signature. Hovering an option previews its effect before you choose: what it would add, drop
  or change, on the blueprint and in the picture.
- **Athena's picture.** A live summary in plain words: the need, what you get, when it is done,
  what Athena does and what you decide, what happens behind the scenes (copies, simulations,
  sandboxes), and how well she understands the project so far.
- **Allow access, then build.** The last answer produces one signature: read-only access to the
  chosen sources, with the checks and any assumptions listed. Signing turns each blueprint tile
  into its panel's outline, and the Use phase composes in place.

### 2 Use: the workspace does the job

The scenes described under the five projects below. Once the use case is fulfilled, "It's
delivered. What next?" moves the project on.

### 3 Develop: what happens after delivery

A simulated time jump ("Four weeks later") shows the outcome with its receipts. Athena then
lays out three ways to continue and suggests one, based on the build-up answer about what happens
after delivery:

- **Grow.** The project continues and expands over time: a software release train, a growing
  game world. A timeline runs into the future, lists what carries over, and shows that the next
  build-up asks only what changed (two questions instead of seven).
- **Reuse.** The project does not grow, but repeats: the next hire, next month's receipts. A
  playbook keeps the shape (sources, panels, signatures). Efficiency bars show the measured time
  of this run against estimated later runs.
- **Close.** Done for good. The archive keeps decisions and receipts, removes copies and caches,
  and revokes access to every source, with the retention stated.

**What I'll remember** lists the decisions from the build-up and what worked in use, each with a
switch to forget it. One signature commits the chosen path. This phase is mostly solution design;
the prototype shows the shape of the decision, not the machinery behind it.

### The five journeys

One engine and one set of rules: a suggestion with its reason, a preview before you choose, locks
that show their rule, Decide for me, Not sure yet, your own words, and a single signature at the
end. What differs is what takes the stage, how many questions the project earns (the budget in
[FRAMEWORK.md §11](FRAMEWORK.md#11-the-five-projects)) and the shape of the blueprint.

| Project | The sentence | Intake · blueprint | Questions | What the person does | After delivery (suggested) |
| --- | --- | --- | --- | --- | --- |
| Relay | "Can we ship 1.0 on 18 March? Mara needs a date by Friday." | Interview · flow | 7 of 7 | Answers in a question column while the blueprint redraws: odds, a safe date or status only; sources; measured pace or estimates; dependencies; sandboxed agents (auto-merge locked); who hears; what follows 1.0 | Grow into 1.1 |
| Eldervale | "Noor sent three guardian concepts. Which one should guard the valley gate?" | Pick · canvas | 5 of 5 | Reacts to the frames: keep, borrow or "not here" for each guardian, with clicks on the parts that work; tries six lenses over the art; drags a size slider until a guardian stops reading; confirms how the team's voices count; chooses how round 4 reaches Noor (sending locked) | Grow with each region and guardian |
| Papertrail | "Please file my 2026 expense scans for the VAT return. There are about 1,200." | Calibrate · pipeline | 5 of 9 | Corrects three of their own scans, which answers which reader to trust and where it fails; picks a point on the curve between checking time and wrong amounts; previews the masked request a doubtful scan would send to the cloud; confirms the filing rules; chooses what happens after filing | Reuse every month |
| Forma | "Five people passed the screen for the backend role. Who should we bring onsite?" | Sort · matrix | 6 of 9 | Drags criteria into order ("culture fit" locked out); pairs each criterion with what may count as evidence; chooses how panel notes are read and how invitations go out (no automatic rejections); confirms the reply promise; chooses what happens after the hire | Reuse for the next hire |
| Vinohrady | "I'm selling my flat in Vinohrady. Help me price it and get it listed." | Place · map | 6 of 9 | Pins the building and floor on the map; checks size, rooms and condition on the floor plan; ticks the papers already in hand (the energy certificate is required); sets a point between price and speed; chooses where the listing goes and sees what buyers will see (publishing locked); chooses what happens after the sale | Close, or grow into the next flat |

A flow's `next` may be a function of the answers, so the develop outcome follows what was
chosen: a Vinohrady seller who picks the higher price sees a longer sale at a higher figure,
scaled from the example story and still labelled simulated. `B.carry` says on the last card
which answers reach the workspace. Where a flow asks fewer questions than its budget, Athena reads the rest from sources or takes a
safe default and marks it. Forma and Vinohrady carry the answers into the Use phase (criteria and
evidence pairs; the flat, price stop, papers and portals); the others continue with the example
workspace and say so on the last card.

## First run: setting up Athena

[`lumen/index.html#welcome/engine`](lumen/index.html#welcome/engine) is built up the way a project
is, in two layers. Behind, Athena's blueprint: one structure for the whole setup, empty and dashed
at first. In front, her reply and one question at a time, in the build-up's grammar: a suggestion
with its reason, a preview on hover, Decide for me or Not sure yet, and locks that show their
reason. The blueprint changes as soon as an answer is confirmed: the part it fills redraws and
pulses where it stands, and nothing travels across the screen. Each part reads in two rows, what it
is and its value; anything longer opens with a click. The blueprint shifts its focus with the step
and comes together whole on the summary. L1 is Details on the panel or a click on a part; L2 is a
record opened from there (a test call, the key vault). The order is engine, tone, twin, then the
summary.

Brand marks stand where a brand is meant. Athena's mark, the seal from the header, is on her part of
the blueprint, the greeting and each of her replies. Anthropic and OpenAI are on the provider matrix,
the sign-in frame and the provider part; Slack, Outlook and Gmail are on the twin's accounts. The
marks are the monochrome paths the desktop app's icon set uses
([`lumen/brands.js`](lumen/brands.js)). WhatsApp has no mark there yet, so it keeps a plain chat
icon.

1. **Engine (required).** One matrix: Anthropic or OpenAI × your plan (sign in, est. $0 extra) or
   an API key (pay per use). A model on this computer is shown as planned. A plan signs in on the
   provider's own page; a key goes to the system key vault. Only a key is asked for a monthly cap
   ($5 to $50, suggested $10): a plan has no per-request bill, so the blueprint shows "inside your
   plan". Private matters are not asked. They default to "ask you first", which the blueprint and
   the summary's Revisit later show. A test call shows exactly what would leave, and one signature
   stores the connection.
2. **Tone (optional).** Writing and talking are tuned separately, because a sentence you hear works
   differently from one you read. Writing: three rounds of "which reply sounds right?" move four
   dials (warmth, brevity, challenge, initiative), then a sample reply to confirm or adjust. Talking:
   text only (suggested), short spoken summaries, or talk with me. With a voice comes a pick of four
   Kokoro voices, the engine the desktop app's voice settings use (on this computer, est. 400 MB).
   Two spoken moments follow, each said two ways, to tune pace, detail and delivery, with a speed
   slider (0.8 to 1.2×). "Talk with me" adds hearing: Whisper on this computer (suggested; audio
   never leaves), the system speech service (audio goes to the vendor's cloud, and its lane turns
   amber), or type only, with a hold-to-talk key. The blueprint shows three lanes between you and
   Athena: writes to you, talks to you, hears you. From here on, Athena's own setup lines follow the
   tone you chose.
3. **Twin (optional, after tone).** Set up per channel: chat, email, or both one after the other.
   Each channel has its own account (Slack or WhatsApp; Outlook or Gmail), three to five examples,
   and a voice read from them with its evidence ("4 of 4 start lowercase"). Limits are a matrix per
   channel; sending alone and writing to someone new are locked. One signature covers the twin.
   "Not now" returns to the summary, which keeps offering the twin.

The twin's preview is the **mirror**, chosen over a pipeline view and a voiceprint radar. Per
channel it shows an incoming message, the twin's draft in that channel's voice with the part a
limit holds highlighted, the voice in words, the messages it learned from, and how many traits match
them. Chips above it take the channels, the limits and the signature. Both columns show until a
channel is chosen; after that, only the chosen ones. The match count compares the twin's traits
with your picked examples; it is not a model score.

### The layout: center

A full question, Athena's reply and a readable blueprint rarely fit one screen side by side. Of three
arrangements prototyped (center, a wide dock under the blueprint, and a conversation thread beside
it), **center** was chosen. The panel stands mid-stage, 640 wide (sizes are design pixels on the
580-high stage): what the last answer changed (with Show), then the question. The blueprint stands
all around it: the current step's parts move to the two sides, and the twin's chat and email columns
stand either side; behind the summary and the greeting it softens until B. **B** (or the Blueprint
button, or the Blueprint chip in the header) hides the panel and gives the blueprint the whole
stage, with a pill that names the question to return to; B, Enter or Escape bring the same question
back. The project build-ups use the same layout (see the build-up's intakes above).

### Where Athena's replies appear

The corner of the dock fits the spacing but sits far from where the attention is, so three
placements are prototyped to compare, perhaps to offer all three. The Replies chip in the header
switches them on every page; the choice is kept on this computer.

| Placement | Where | Good at | Costs |
|---|---|---|---|
| Floating (default) | At the top of the panel that asks (the setup, a build-up); elsewhere a bubble beside what she points at, with a tail that reaches the lens, clear of the lens and its label, or above the question box when she points at nothing. When she presents a panel as a whole (the outcome in Develop, the three paths), the bubble stands beside that panel. A finished reply with nothing to point at folds to one line above the suggestions after a few seconds (longer for a longer reply), and at once when you open a panel or the signature sheet; hovering or focusing the line opens it again, and so does her next reply. The bubble keeps to the left of an open signature sheet. × hides it until her next reply | Her words stand where the eye already is | The bubble covers part of a panel while she speaks |
| Header | An island in the middle of the header, two lines; it opens downward while she speaks and while hovered. The projects shrink to icons (the open one keeps its name) and Setup and Blueprint to icons | Always in the same place, never over the work | Far from what she points at |
| Corner | The dock's first cell, beside the question box, three lines; a longer reply is cut there and keeps the whole of itself as the line's tooltip | Calm and predictable | Hard to connect with the focus on the stage; a long reply is read from a tooltip |

### Looks for viewers in the UAE: Pearl, and Dune to compare

The prototype is shown to audiences in the UAE, so the setup carries two looks beside the default,
switched by the Look chip in the header while the setup is on the stage and kept on this computer.
Pearl is the secondary look; Dune stays to compare. The projects keep the default look, each in its own
tint: the accent comes from the project's hue, as the scenes tint each project (the owner, second round:
the parity walk's differences, built in the port's `differences` track). The looks live
in `lumen/looks.css` and `lumen/looks.js`, on top of the setup's own styles: they change colour, type
and ornament, never layout or behaviour.

| Look | Palette and type | Ornament |
|---|---|---|
| Lumen (default) | Deep blue night, cyan blueprint | A square grid |
| Pearl (secondary) | Daylight: ivory and sand, sea teal (#0f5a53) for primary buttons, bronze gold (#8c5f1c) for accents and focus | Only the shared touches |
| Dune | The desert at night: warm dark, gold (#e8c07a) and turquoise (#7fd3c0); headings in Instrument Serif; gold primary buttons | Dunes along the foot of the blueprint |

Pearl and Dune share three touches. The blueprint's grid becomes an eight-point star lattice, the
geometry of the region's screens and tiles, fading towards the panel. The greeting stands under an
arch: the seal, "أهلاً وسهلاً" (welcome), then "Hi. I'm Athena.". Arabic stands beside the English, as on
the city's signs: the brand (أثينا), and each step's title at the right of the title row (تعرف على أثينا,
محرك أثينا, أسلوب أثينا, توأمك الرقمي, أثينا جاهزة). Arabic is set in Noto Kufi Arabic (bundled, SIL Open Font
License), never letter-spaced, without diacritics except the greeting's conventional tanween, with
Western digits. The signature sheet keeps its warm dark in every look, so the trusted frame always
looks the same; in Pearl the dock's signature card turns light and the sheet it opens stays dark.
The Arabic copy is a first draft for a native speaker to review before anyone outside the team sees
it. Not done yet: a right-to-left layout, Arabic for the rest of the copy, and the looks in the
projects.

The summary lists engine, tone and twin, each with Change, a Revisit later box (the private-matters
default and anything marked Not sure yet), Start your first project, and Set up a twin while there
is none. The Setup chip in the header reopens it. Everything is simulated: no account is contacted,
nothing is downloaded, and a voice sample plays only with a voice already built into the computer.

Vertical scrollbars in Lumen and Golden are themed to match: thin, a soft blue thumb that turns the
accent colour while dragged.

## The five projects

All dates are relative to Wednesday 24 February 2027. People, companies and records are fictional.

### Relay: can we ship 1.0 on 18 March?

Eight workstreams with remaining points, dependencies and eight weeks of team pace. A Monte Carlo
of 2,000 schedules gives the chance of 18 March (26% as planned), the likely date and the date
you can promise (85%), and how often each stream sets the date. Five levers: descope conflict UI
(strong), freeze scope (strong), read-only mobile beta, an early canary, and lending L. Diaz to
Sync, which backfires because it moves the critical path to Storage. Signals: flaky tests,
crash-free sessions, P1 bugs, restore drill, paging. A coding worker patches R-428 in a sandbox,
an independent reviewer checks it, and the merge waits for a signature. Mara Okafor asks for a
date; the twin drafts a reply that follows the levers and never promises a date.

### Eldervale: which guardian keeps the valley gate?

Concept round 3 of three guardians (Grovekeeper, Sunforged, Tideborn), each with a portrait,
vista and detail frame. Athena runs the checks an art director would: a value study and a
64 px read test, palette against the valley's colour script, six art-bible rules (single eye at
38%, vermilion traveller, faction motifs), silhouette similarity to the existing roster, and a
24-person five-second recall test. The tension: Sunforged reads best but 9 of 24 players
confused it with the Act 1 Ash Warden; Grovekeeper fits the valley lore but blends into foliage
at thumbnail size; Tideborn belongs in the Act 3 fjord. Athena's synthesis: keep Grovekeeper,
borrow Sunforged's backlit disc for readability, move Tideborn to the fjord gate. Pinned notes on
the images become a round-4 brief for the concept artist, which waits for a signature.

### Papertrail: which reader should file 2026 expenses?

1,184 documents for the annual VAT return; 60 are labelled (480 fields). Three readers: Tesseract
(local), a cloud vision model, PaddleOCR with validation (local). Field accuracy is weighted by
severity: a lost minus sign on a credit note or a wrong total costs far more than a typo in a
merchant name. Each method's confidence is calibrated against the labels, so an auto-accept
threshold trades review hours against residual errors. Athena proposes a route: PaddleOCR first,
the cloud model only for low-confidence or handwritten documents with card numbers redacted, and
the rest to your review queue. Hovering a cell lights the field's box on the scan. Running the
January batch sends some images to the cloud, so it waits for a signature.

### Forma: who should we bring onsite?

Five backend applicants past the screen. Athena never scores or ranks people. She maps evidence
to six role criteria as direct (work sample or demonstrated), stated (claimed in the CV) or
missing, each with its quote and source. She flags panel disagreement and notes that describe an
impression rather than evidence, proposes the one or two questions that would close each gap,
and watches process health: who has waited longest and who has a competing deadline. A blind
review mode hides names. Invitations are drafts that wait for a signature.

### Vinohrady: what should we ask for the flat?

A 68 m² 3+kk on the third floor with a lift and a 5 m² balcony, renovated in 2022. Twelve nearby
asking prices on the OpenStreetMap geometry of Vinohrady, adjusted for size, floor, balcony,
condition and distance into a range and a recommended list price, shown as a waterfall. A
price-strategy curve trades list price against expected days on market and the chance of a sale
within 60 days. Photos are decluttered with disclosure. Copy is ready in Czech and English, and
the missing energy certificate class (required in Czech listings) is flagged. Publishing to the
portals waits for a signature.
