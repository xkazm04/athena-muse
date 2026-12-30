# The Lumen shell - what wave 1 builds on

Lumen is the main window's view of a project once the app has booted (ADR 0085). The shell owns the
frame: the bar, the stage's head and panel grid, the dock, Athena's voice in its three places, the lens
and threads, the signature sheet, the keyboard and the routes. A track owns a **stage**: the setup, a
project's build-up, its Use workspace or Develop, or one of the **places** (home, every project, a
project's own page, Athena's; ADR 0099). The design is the prototype in
`docs/concepts/next-gen-ui/` (`DESIGN.md`, `lumen/`); the port plan is `PORT.md` beside it.

## Where things are

| Path | What it holds |
| --- | --- |
| `src/lumen/stages.tsx` | Who draws each stage, and that it comes later. Replace your line with your owner here. |
| `src/lumen/sheets.ts` | Every stage's sheets, in order; they come with the window. Add yours here. |
| `src/lumen/places/` | The places: `register.ts` registers them; `load.ts` (`useRead`, one daemon read in its states) and `parts.tsx` are theirs to share. |
| `shell/types.ts` | The public types: `PanelDef`, `StageOwner`, `StageProps`, `SignItem`, `BlockRenderer`, `Prompt`, ... |
| `shell/api.ts` | `useLumen()` and the stage hooks (`useStageHead`, `usePrompts`, `useAskHandler`, `useKeyHandler`, `useBackHandler`). |
| `shell/registry.ts` | `registerStage(owner)`, `registerBlock(kind, renderer)`; each returns an undo. |
| `shell/Panel.tsx` | `PanelGrid` and `Panel`: a panel in every state and layer. |
| `shell/Head.tsx` | `Stepper`, `projectSteps`, `defaultPhase`, `phaseLabel`. |
| `shell/Voice.tsx`, `shell/words.ts` | Her voice: `say()`, the three placements, `VoiceSlot`. |
| `shell/attention.ts` | `look()`, `rest()`, `thread()`, `clearThreads()`. |
| `shell/state.ts` | Layers, the sheet, pointing, popovers (zustand stores). |
| `shell/turn.ts` | `runTurn(text, spaceId)`: a question streamed from `/run` into her voice; `useTurn` keeps the blocks and memories a turn showed. |
| `shell/parts.tsx` | `Seal`, `Icon`, `HoldButton`. |
| `src/lumen/locale/` | `t(key, vars)`, `applyLocale`, and the English catalog: `en.ts` joins `en.shell.ts` with one file per track (`en.setup.ts`, `en.journey.ts`, `en.use.ts`, `en.develop.ts`, `en.voice.ts`). |
| `src/lumen/prefs.ts` | Palette and locale (settings, ADR 0082) and reply placement (kept on this computer). |
| `src/lumen/theme/` | Tokens, the three palettes, the fonts. |
| `src/lumen/motion/` | How pages, panels and questions come and go. |

## A stage

```tsx
import { PAGES } from "./shell/pages";
import { registerStage } from "./shell/registry";
import type { StageProps } from "./shell/types";

function SetupStage({ step }: StageProps) { /* ... */ }

registerStage({
  key: "setup",               // `StageKey` (shell/types.ts)
  ...PAGES.setup,             // what the window knows of it before it is there: open, her, blueprint
  Component: SetupStage,
  steps: () => [{ id: "engine", label: t("setup.engine"), sub: t("setup.required") }, /* ... */],
  whole: false,               // true: you draw the whole stage, head and stepper included (export Stepper from Head.tsx)
});
```

`shell/pages.ts` has an entry for each stage. `her` says where she is: on the page itself (`"seat"`, and the page has a
`<Seat id="home">`), in the dock's corner (`"corner"`, also when nothing is said) or nowhere (`"none"`); a function of the
step and the chosen version where that decides. `blueprint` is what the chip does: `"panels"` toggles each panel's
blueprint, `"key"` hands B to you, `"none"` disables it. `shell/pages.test.tsx` walks from every page to every other and
holds each entry against the page that comes.

`StageProps` is `{ project, phase, step }`: the open project (`SpaceSummary`, null on the setup), its
phase, and the setup's step from `#setup/<step>`. On a place, `project` is the project the address
names (a project's page or memory) and `step` is the rest of it: `"core"` or the id for memory, the
book's page. A place's route is the old view's (`#home`, `#projects[/<id>]`,
`#projects/<id|core>/memory`, `#athena[/<page>]`); `placeOf(route)` in
`LumenShell.tsx` names the stage. The shell re-renders your stage on every route change
and resets the layers, threads, lens and any running turn when the stage or project changes.

Your page comes and goes by itself (`lumen/motion/`, "How pages change" in `docs/features/lumen.md`): the shell takes a
picture of the page before yours, and your panels, or whatever stands side by side in your stage, come in one after the
other. One hand moves a page's parts: `entrance` in `shell/pages.ts` is `"parts"` for the shell's, or `"own"` when your
sheet brings all of them in (your title and stepper still come with the shell). With `"parts"`, no sheet of yours gives
what stands side by side in the stage an `animation`, a `transition` or a delay for its entrance. Two rules: read your address with `useShownRoute()` (`motion/passage.tsx`), never from the
store, or your page changes under the picture taken of it; and give what moves inside it the durations and eases of
`theme/tokens.css` (`--lm-t-enter`, `--lm-t-leave`, `--lm-t-move`, `--lm-t-settle`, `--lm-t-step`; `--lm-ease`,
`--lm-ease-leave`), or `enter`, `settle` and `leave` of `motion/move.ts`. A question that gives way to the next one uses
`<CardLeaves>`.

What your page reads is best held (`lib/held.ts`): a page that comes back is drawn from what is there, and reads again
only what may have changed, once it stands; a store of your own does it with `readBehind`. Whatever else nobody waits for goes through `afterStanding`
(`motion/turns.ts`), called in an effect that returns its answer. A piece that is dear to draw and whose room is kept
without it (a drawing, a chart; never words) stands in a `<Later order={i}>`: the page's first picture comes sooner.

Inside a stage:

```tsx
const lm = useLumen();
// the frame: lm.project, lm.phase, lm.stage, lm.step, lm.palette, lm.locale, lm.reply
useStageHead({ kicker: [project.name, phaseLabel("use")], title: question, tools: <.../>, sources });
usePrompts([{ label: t("my.prompt"), run: () => doIt() }]);   // replaces the dock's suggestions
useAskHandler(async (text, refs) => false, hint);               // true: you answered it; false: her turn runs; "back": not taken, the words return to the box
useKeyHandler((e) => false);                                    // gets keys before B/U/D and /
useBackHandler((panelId) => false);                             // your own layer inside a focused panel
await lm.say(t("setup.hello"));                                 // her words, typed, in the chosen placement
await lm.say(line("setup.engine.hi"));                          // with her voice line beside them (lumen/voice/lines.ts)
await lm.look(el, t("caption"), { clear: panelEl });            // the lens, its caption, keep the reply clear
lm.thread(claimEl, evidenceEl, { flow: true });                 // a claim to its evidence
lm.sign({ id, title, meta, checks, simulated: true, onSign: async () => t("done") }); // the trusted frame
lm.go("develop"); lm.goSetup("tone");                           // the address
```

Every hook takes the latest function on each render; pass `null` to clear. `lm.stilled()` says whether
calm or reduced motion is on: your own animation then lands at once (the shell's already do).

## Panels

```tsx
<PanelGrid label={t("use.panels")} panels={[
  { id: "forecast", title, sub, span: 4, state: "ready", body: <Figure/>, more: () => <Column/>, blueprint, pointAs: title },
]} />
```

- **Grid.** Twelve columns at the window's own width; rows share the height until there are more than
  fit, then the grid scrolls and fades at its foot. Under 1100 px of canvas a panel spans at least six.
- **States.** `pending` and `loading` keep a dashed outline with `wait` words. `empty` shows `empty` and
  any `body` under it (an action). `error` shows `problem` with a Try again when `retry` is given.
  `partial` shows `body` and says what is missing (`partial`). `ready` shows `body`.
- **Layers.** L0 is the grid. L1: the expand button or a click on the panel's background; the others step
  back, the breadcrumb reads "Overview › Title", and `more()` fills the column. L2: `drill(title, body)`
  opens a record card in that column. Escape steps back one layer; so does the breadcrumb.
- A panel has `data-lm-panel={id}`; `look()` lights the panel around its target (`data-lit`).

## Her replies

Three placements behind the Replies chip (`lm.reply`): `float` (default) a bubble beside what she looks
at, clear of the lens and of `clear`, folding to one line when idle and at once when a layer or the sheet
opens; `header` an island in the bar; `corner` three lines in the dock, the whole reply as a tooltip. A
stage that asks puts `<VoiceSlot/>` at the top of its panel, and a floating reply stands there instead.
A reply belongs to the project it was asked or said in (`where`): in another project, or on a page of none,
it is not shown, and it is there again on return. Words said on a page of no project (home, a build-up) go
along. While the thread on Home stands (`threadShows` in `words.ts`), it has a turn's words outside any project
and the voice shows none of them; one read there whole does not come up on the next page. Leaving a project
closes its open sheet.

## The trusted frame

The sheet lists the project's waiting cards (`/cards`) and anything a stage holds with `sign()`. It says
what was checked, says Simulated where the engine is scripted, and signs only on a full hold
(`HoldButton`); a card is decided through `/decisions`. A twin's draft text is editable before signing.
The sheet holds the item it shows; what is typed and each decision under way live in `useSheet` (`edits`,
`runs`), so closing the sheet loses neither. A card's words come from its describer (`registerCard`; the
shell's own are in `describe.tsx`): `fields` in the reader's words, and `shown`, the args those fields carry
whole; every other arg stands in the folded exact details. A new action with no describer says so on the
sheet, and `gates/cards.test.ts` fails.
Its warm dark (`--lm-sig-*`) is the same in every palette.

## Keys

One owner (`keys.ts`): Escape closes the sheet, then a popover, then steps back a layer, then stops
pointing; B, U and D step a project's phases; `/` focuses the question box; Alt held points (Alt and
click on any `[data-ref]` adds it to the question). A stage's `useKeyHandler` sees keys first. A key
typed in a field belongs to the field. Where the layout types no Latin letter or sign, B, U, D and `/` go
by the key's place.

A layer that opens (the sheet, a popover) takes the focus and gives it back (`useKeepFocus`), and panels
behind the open one are `inert`.

## Use stage blocks

The Use workspace (`src/lumen/use/`, ADR 0093) registers a renderer per kind of report part; the
shell's stand-in Use stage is gone (ADR 0099). A new kind registers the same way:

```tsx
registerBlock("stat", { body: (block, value) => <Stat value={value}/>, more: (block, value) => <Why/>, sub: () => t("...") });
```

## Think lab's canvas

`src/lumen/lab/` draws one large design on the whole window (ADR 0101, `docs/features/think-lab.md`).
`<LabStage lab={lab} panel pill offer picture onKeep onIdea onAbout/>` needs a `Lab` and nothing else: it reads
no store and calls no daemon. It holds only where the person stands and what is marked.

| File | What it holds |
| --- | --- |
| `LabStage.tsx` | The stage: the canvas, the open page (a shell layer named `lab`, so Escape steps back through it), the wheel, the question's panel or its pill. |
| `model.ts`, `words.ts` | What the canvas reads from a lab, and every sentence it says. Pure. |
| `Canvas.tsx`, `AreaPage.tsx`, `PointPage.tsx`, `Page.tsx`, `Foot.tsx`, `Picture.tsx` | The cards, the page of one card, of a point or an idea, and the line under the canvas. |
| `LooksPage.tsx` | The answers to a question about looks as large pictures over the canvas, each an answer. It opens by itself once for a question, never over a page the person opened. |
| `text.ts`, `plan.ts`, `fit.ts` | How it fits: words are measured once, each way to set the page is arithmetic, the richest that fits is set and then held to what stands there. |
| `flight.ts`, `roving.ts` | A card moves to its new place; one Tab stop and the arrows. |
| `testing/` | Simulated labs and the page for `scripts/lab_fit.mjs`. In no build. |

- **Richest first.** Letters stand at 30 px with air between them while there is little to say, and shrink to
  the app's smallest as there is more; then the air between points goes, a pixel at a time; then ideas are counted;
  then drafts give way, the oldest first: "and 6 drafts". Only when what the person decided does not fit without
  them does the panel fold to its pill, unless the person opened it; then groups lose their names; then a card
  shows what fits "and 5 more". What clashes, what just changed and what the question is about stays named, and
  ideas that just came stay named while drafts can go for them. Pointing at the line that counts the drafts, or
  pressing it, shows them all: what the person decided gives way for them, for as long as that lasts. Within the
  way it chose, the width goes where names would else break over three lines, and a short column spreads its points.
- **Nothing is measured under way**: a name that glides is scaled, so `land` ends the glide before the canvas is read.
- A length that fit.ts counts with is a variable it writes (`--lm-lab-*`): change it in `plan.ts`, never in
  `lab.css`, or the count and the page part. `node scripts/lab_fit.mjs` finds that and everything cut, on top
  of something else or too small, room left empty beside tight lines and a kept point that gave way before a
  draft, in both languages, at six windows; run it after any change to the canvas.
- Position, letter size and opacity move, nothing else, and not at all when motion is stilled.

Around the canvas, the conversation. These know the daemon:

| File | What it holds |
| --- | --- |
| `LabPlace.tsx` | The place `lab`: at `#lab` the door (one sentence, the designs there are), at the address of a project with a lab its design. It takes over the question box: what is typed there goes to `say` with what was pointed at, never to her chat. |
| `store.ts` | The lab on screen and every call that moves it, one at a time. |
| `Panel.tsx` | Her side: what the person last did with "Take it back", one question, their own words at its foot, a wait, a failure. It wears `needs/decision.css` as a need's panel does. |
| `gives.ts` | What gives way in the panel so that the question and all its answers stand in sight: the words about the last round first, then what explains the question. "More" shows it whole. |
| `pictures.ts` | Each picture read once and kept at the size the window draws. |
| `testing/fake.ts` | A simulated daemon for one lab, for `store.test.ts` and `place.test.tsx`. |

- **Never an older lab over a newer**: by `rev`, and at the same `rev` by when it was asked for, since what she is
  on, a failure and a picture move without one.
- **The question being read stays** while it waits, by its id, whatever comes before it in `asks`. One that left
  by itself is said in a line. The next one follows only the person's own move. Two take its place when they come,
  for the person caused them: one they asked for, and one about a clash their last round opened. It comes after
  them, and while they write their own words to it the one asked for waits.
- **One click answers.** The second half of a double click does not, nor one just after her words moved the
  question. After a move made in the panel the focus goes to the new question, never to one of its answers.
- `think` is called once each time a lab opens, so also when Settings close over it, and never after `stop`
  until the person does something.
- Words that were not taken stand where they were written, with the reason.

## Words, palettes, styles

- Every shown word goes through `t()`; add keys to your track's own file (`locale/en.<track>.ts`, keys prefixed with the track's name). A key may live in one file only (`locale/catalog.test.ts`); to take over a shell key, move it out of `en.shell.ts`. `gates/literals.test.ts` fails on
  English typed into JSX under `src/lumen/`.
- Style under `[data-lumen]` with logical properties only, type through `--lm-fs-*` (12 px floor),
  colours through `--lm-*` tokens (literals only in `theme/palettes.css`), `z-index` through
  `--lm-z-*`, keyframes named `lm-*`, and a reduced-motion block per sheet. A class gets its looks in one
  part only: every sheet is on the page at once, so take a prefix no other part has. `gates/sheets.test.ts`
  holds every sheet under `src/lumen/` to this.
- `[data-palette]` on the frame is `lumen`, `pearl` or `dune`; the sheet keeps its own dark in all three.

## Palette and locale

`prefs.ts` reads `look.palette` and `locale.locale` from the settings view (ADR 0082) and hands a choice
to `persistToSettings`, which the shell wires with `setPrefsPersist`. Where her replies appear stays on this
computer, as in the prototype.
