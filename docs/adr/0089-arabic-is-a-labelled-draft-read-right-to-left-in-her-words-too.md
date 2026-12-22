# 0089 - Arabic is a labelled draft, set in Kufi with Western digits, mirrored where reading order rules, and asked of her too

Status: accepted
Date: 2026-12-22

## Context

The app is shown to people in the UAE. ADR 0087 put every word Lumen shows through one locale layer and
made the frame mirror under a right-to-left locale, but left the Arabic catalog empty. Under `ar` the
frame mirrored and still read English.

No native Arabic speaker is available while the port runs (owner decision, 22 December). Whatever
Arabic ships is written without one and has to say so.

Four questions come with a whole Arabic window:

- how Arabic is set beside Latin type;
- which digits and calendar its figures and dates use;
- what turns with the page and what keeps its direction;
- what language Athena herself writes in.

## Decision

1. **The catalog is one Arabic file per English file, shipped as a labelled draft.**
   - Each `en.<track>.ts` has an `ar.<track>.ts` beside it, joined in `ar.ts`. Every key is translated
     today. A key added later reads English until it is translated.
   - The Arabic is Modern Standard Arabic, written for meaning, not word for word. It follows one
     glossary of terms, published in [the Arabic feature doc](../features/arabic.md). It was reviewed by
     back-translating a sample of each file, and still waits for a native speaker.
   - The draft is said wherever the language is chosen. In the setup's Look menu it sits under
     العربية. The key `locale.ar.draft` is there for the Settings page to show beside Arabic.
   - `locale/catalog.test.ts` fails when an Arabic entry:
     - names a key English lacks;
     - drops, adds or renames a `{slot}`;
     - gives a plural without all six Arabic forms;
     - writes Arabic-Indic digits;
     - loses a name that stays Latin (Athena, Claude, ChatGPT, Gmail, Slack, Outlook, WhatsApp and the
       others listed in `check.ts`).
   - `scripts/locale-missing.mjs` lists the keys Arabic lacks, per file. Its `--stub` option prints them
       ready to translate.
2. **Arabic is set in Noto Kufi Arabic, never tracked and never upper-cased.**
   - The face is bundled with its licence (SIL OFL 1.1) and named in every stack. Under `ar`, the mono
     stack becomes Kufi then sans, so a mono label's spaces do not open gaps between Arabic words.
   - Arabic and its labels get no letter-spacing and no `text-transform`, whatever a label's own rule
     asks. The window takes a line height of 1.6. A figure takes 1.3, so Kufi's marks clear its clip.
   - Sizes stay on the `--lm-fs-*` tokens, with the 12 px floor.
3. **Figures and dates use Western digits and the Gregorian calendar.**
   - Every Intl formatter under `src/lumen` is built in `locale/format.ts` with
     `ar-u-ca-gregory-nu-latn`.
   - A list is joined with the locale's comma (`comma()`, `andList()`): "، " in Arabic.
   - `gates/formatters.test.ts` fails on an Intl formatter or a `toLocale…String` call outside
     `locale/`, and on a hard-coded `", "` join.
4. **What mirrors and what keeps its direction.**
   - Things that follow reading order turn with the page. This covers:
     - the frame, through logical properties (ADR 0087);
     - stage sequences (a flow's stages, the stepper, Develop's growth timeline, which is an ordered
       list of steps and not a measured axis);
     - back and forward chevrons;
     - the arrow on the dock's suggestions;
     - "from → to" arrows written in the catalog;
     - the pick and calibrate sliders and the sort keys (the tracks' own `:dir(rtl)` rules).
   - Things that measure keep their direction. This covers:
     - a chart's time or number axis (oldest to newest runs left to right, as figures do in Arabic
       business software);
     - maps and pictures;
     - the seal;
     - check marks;
     - keyboard keys and their shortcuts (B, U, D, `/`, Escape).
   - Data shows in its own direction. A project's name, a brief, a question a model wrote and her reply
     carry `dir="auto"` or sit in a `<bdi>`. A text slot in an Arabic sentence is wrapped in Unicode
     isolates (FSI and PDI, as Fluent does). An English name keeps its own order and punctuation, and
     still stands on the page's side.
   - What the person types (the question box, a build-up's sentence, a draft in the sheet) reads line by
     line in its own direction (`unicode-bidi: plaintext`). An empty field keeps the page's direction.
     `dir="auto"` would turn an empty field left to right.
   - The setup's Arabic companions (the brand and greeting beside the English in Pearl and Dune) hide
     under Arabic, where the whole page already is Arabic.
5. **She writes Arabic when the person's locale is Arabic.**
   - `athena/language.py` adds one `## Language` section to her instructions under `ar`. It asks for
     Modern Standard Arabic, product names in Latin script, Western digits, and quotes in their own
     language. English adds nothing, so an English turn's instructions are unchanged.
   - Three calls carry it, the ones whose words the person reads:
     - a chat turn (`turn._frame`);
     - the build-up's plan and its reading of the person's words (`buildup/reading.py`), where JSON
       keys, ids and option values stay as the schema gives them;
     - the report's arrangement (`report/compose.py`).
   - It is read from Settings each time instructions are built, so a change holds from her next call.
   - A twin is never told. It writes to other people in the person's own voice and language.
   - The scripted engine answers its chat lines in Arabic when the frame asks for Arabic, still
     labelled "(محاكاة)". Its build-up golden paths stay English, labelled "(Simulated)".
   - The voices speak English, so tone samples play their English text, and the note says so.

## Consequences

- Each catalog file needs a native speaker's pass. The terms and the notes for that pass are in the
  feature doc. Until then, `locale.ar.draft` says the Arabic is a draft.
- A track that adds English keys adds them to its `en.<track>.ts`. They read English under Arabic until
  `locale-missing.mjs --stub` and a translator fill them. The catalog test keeps new Arabic honest, not
  complete.
- Model-written words arrive in Arabic only from a model that follows the section. Plural nouns a
  model returns (`one`/`other`) cannot carry Arabic's dual and its 3-10 form.
- The words the daemon writes for the window are English under Arabic. This covers Develop's outcome,
  paths and timeline, a card's title and fields, and a refusal's reason. They read in their own
  direction, but are not translated. Translating them needs either Arabic in the daemon or codes the
  window translates. That choice is left open.
- A Latin name at the very start of Arabic data reads left to right under `dir="auto"`. This is the
  usual rule of first strong character, and it is right for names and wrong only for a mixed sentence
  that opens with one.
