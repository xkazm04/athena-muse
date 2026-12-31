# Athena next: Lumen, from start to end

Open [index.html](index.html) locally in a current Chromium-based browser and pick a project and a
phase, or start at [Relay's first sentence](lumen/index.html#relay/build). Each of the five
projects of the [earlier studies](../workspace-studies/README.md) runs through three phases, with
deeper, fictional records. The design intent and per-project content are in [DESIGN.md](DESIGN.md);
the rules that let each project start differently are in [FRAMEWORK.md](FRAMEWORK.md), and
[50 golden paths](golden/index.html) test how far they stretch. Before any project,
[set up Athena](lumen/index.html#welcome/engine): the engine she thinks with, then optionally how
she writes and talks, and a twin that drafts in your voice, per channel.

**[Lumen](lumen/index.html)** is a dark spatial stage. Athena's attention is a light that moves to
what she reads, panels reserve their space and compose when results arrive, and threads tie a claim
to its evidence. The stepper in the header shows the phase:

1. **Build-up.** You type one sentence; Athena asks only what the project needs, in the way that
   suits it: Relay is an interview, Eldervale a pick between drafts, Papertrail a few corrected
   samples, Forma a card sort, Vinohrady a pin on a map. A blueprint of sources, panels and
   outputs redraws after every answer, and hovering an option previews its effect. The last step
   is a signature that allows read-only access, and the blueprint turns into the workspace.
2. **Use.** The workspace does the job: forecasts, checks, levers, and a trusted frame for
   anything that leaves the computer.
3. **Develop.** After delivery: grow, reuse or close, what Athena remembers, and one signature.

The app no longer asks on pictures, samples, cards or a map (ADR NEXT-up); what stands here on them is design history.

Every panel opens a layer deeper: the expand button in its corner (L1) shows the explanation and
all of its data beside it, and a row there opens the record behind it (L2). Escape goes back.

Use keys 1 to 5 to switch projects, B, U and D to switch phases, and `/` to ask. In the build-up,
number keys pick an option and Enter takes the suggested one. Skip jumps past narration; Alt and
click (or the target button) points at something before you ask. Anything that would leave the
computer waits in a trusted frame: hold the button to sign. Nothing is sent.

## What to try

| Project · intake | Build-up | Use | Develop |
| --- | --- | --- | --- |
| Relay · interview | [Hover](lumen/index.html#relay/build) "A safe date" or "Status only" on the first question and watch the blueprint drop the levers. Let Athena decide the rest; allow access. | [Watch](lumen/index.html#relay/use) 2,000 simulated schedules fall into the forecast. Open the forecast (⤢) for the full histogram; click a workstream for its record. Lending Diaz lowers the chance. Sign the merge the coding worker prepares. | [Compare](lumen/index.html#relay/next) grow, reuse and close. Switch off a memory, then sign "Open 1.1". |
| Eldervale · pick | [React](lumen/index.html#art/build) to the three guardians: Keep, Borrow or Not here, and click the parts that work. Drag the size slider down to 32 px and watch Grovekeeper's antlers go. | [Switch lenses](lumen/index.html#art/use) over the three guardians, then open one for its portrait, vista and detail. Mock up the borrowed sun disc; pin a note on a frame. | [Grow](lumen/index.html#art/next) into the fjord gate and Act 3, with the roster and playtests carried over. |
| Papertrail · calibrate | [Correct](lumen/index.html#ocr/build) what Athena misread on three of your scans and watch which reader she trusts change. Drag along the curve between checking time and wrong amounts; preview what a doubtful scan would send to the cloud, masked. | [Open](lumen/index.html#ocr/use) the reader comparison and click a cell to see the field's box on the scan. Ask for fewer errors, or keep everything on this computer. | [Reuse](lumen/index.html#ocr/next) the routine each month; the bars show your minutes falling after the first run. |
| Forma · sort | [Drag](lumen/index.html#hiring/build) the criteria into order; "culture fit" stays locked out. Pair each criterion with what may count as evidence, and watch the matrix redraw. | [Watch](lumen/index.html#hiring/use) your criteria fill the evidence map. Click a dot for its quote and source. Turn on blind review. Tick people to invite; nobody is preselected. | [Reuse](lumen/index.html#hiring/next) a playbook with no names in it, or close and see when applicant data is deleted. |
| Vinohrady · place | [Pin](lumen/index.html#home/build) the building and floor on the map, check the floor plan, then slide between selling soon and top price: each stop shows the list price, days on market and the chance of a sale within 60 days. | [Click](lumen/index.html#home/use) a listing on the map to leave it out. Drag along the price and time curve. Wipe the decluttered photos. | [Close](lumen/index.html#home/next) after the sale, or grow into the next flat with the path already paved. |

Every project keeps the same rules; only the intake differs. [FRAMEWORK.md](FRAMEWORK.md) says how
a project earns its mode and its number of questions.

**Setup.** [Begin](lumen/index.html#welcome/engine) with Athena's blueprint empty behind the question,
and hover the account matrix to see where a plan or a key would go; a confirmed answer changes the
blueprint at once. Press B (or the Blueprint chip in the header) to see the whole blueprint and B or
Enter to come back; every build-up works the same way. In Tone, choose "Talk with me" and press play
on the voices. In Twin, pick both
channels and watch the mirror draft in each voice. The Replies chip in the header moves Athena's
replies between floating (at the top of the panel, or beside what she points at; a finished reply
folds to one line above the question box), the header and the dock's corner: three candidates to
compare on any page. The Look chip, shown during the setup, switches the default look and two looks
made for viewers in the UAE, both with Arabic beside the English: Pearl, the secondary look (daylight,
sea teal), and Dune (the desert at night, gold). The prototype remembers the setup, the reply placement and the look
in browser storage; clearing site data starts it again.

## Honest limits

Every person, company, document, price and result is fictional. The numbers are computed in the page
from fixture data and are deterministic: the Relay forecast is a Monte Carlo over 2,000 runs,
Eldervale's palette fit is a measured colour distance on the actual images, Papertrail projects 60
labelled scans onto 1,184 seeded ones (marked Measured and Estimated), and Vinohrady adjusts twelve
fictional listings. Model, cost and agent labels describe a proposed product, not live services.
Build-up answers shape the blueprint, the picture and the develop phase. Forma and Vinohrady also
carry them into the Use phase; the other three show the example workspace, and the page says so when
your answers differ. Develop outcomes are simulated stories that follow the example choices. Typed
questions match a small vocabulary. Signing records a local, simulated receipt for the session only.
Choices of model and the first-run setup persist in browser storage when available; the setup
contacts no account and downloads nothing. Its voice samples use a voice already built into the
computer when there is one (local voices only); otherwise only the waveform moves. The 50 golden paths are design scenarios, not tests run
against a product: their budgets come from the framework formula, and their notes are judgement. The
stage has a fixed design height of 860 px and scales to the window; the primary targets are 1366 ×
768, 1440 × 900 and 1280 × 720. At 1280 × 720 the stage scales to 0.84: body text reads at about
11 px, and the small mono labels (10.5 design px at the least) at about 9 px, which is below the
12 px the framework asks for at that size.

## Assets

Fonts: [Geist and Geist Mono](assets/fonts/geist-LICENSE.txt), [Newsreader](assets/fonts/newsreader-LICENSE.txt)
and [Instrument Serif](assets/fonts/instrument-serif-LICENSE.txt) under the SIL Open Font License,
from the Fontsource packages, plus [Outfit](../universal-ui/assets/outfit-LICENSE.txt) from the first
study. Images are the original fixtures described in the [first](../universal-ui/artwork.md) and
[second](../workspace-studies/artwork.md) studies. The Vinohrady map reuses the
[OpenStreetMap extract](../workspace-studies/README.md#assets-and-data) of the second study,
© OpenStreetMap contributors, ODbL 1.0.

## Portable copies

From the repository root, `node docs/concepts/next-gen-ui/pack.mjs` writes self-contained copies to
`runs/`: `Athena-Next.html` (the landing page), `Athena-Lumen.html`, `Athena-Golden.html` (the 50
golden paths) and `Athena-Framework.html`. They embed fonts, images and
map data and make no network requests. The Lumen file is about 11 MB, mostly the Eldervale frames.
`smoke.cjs` checks every project in every phase, or the packed copy with `--packed`, at three window
sizes, runs each build-up from the first sentence to the workspace, and walks the first-run setup:
a plan with a voice and a twin for both channels at the 16:9 sizes and again at 1440 × 900 (the
narrowest stage), each run with the replies in another place, checking that nothing leaves the
panel, no two parts of the blueprint overlap and B shows the blueprint and returns to the same
question; then an API key with both optional steps skipped. Each build-up checks its center layout
and B; a project mid-script checks the three reply placements; every page checks that the header's
parts never overlap. It needs Playwright, located by `PLAYWRIGHT_MODULE` if not installed.
