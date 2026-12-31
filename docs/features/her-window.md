# Her small window

Built 2026-12-31 ([ADR 0225](../adr/0225-her-small-window-is-one-line.md), [the design](../concepts/small-window/README.md)).
A shortcut opens one line over whatever the person is doing. They write, she answers under it, and whatever wants room or a
signature leads to the main window. It replaced a window with a book folded to one page (ADR 0024, 2026-11-03).

## What it does

- **One line, ready to type** (`lumen/small/`, page `athena.html`): 640 wide, in the upper third of the screen the pointer is
  on. It is as high as what stands in it, at most half of that screen (`small_height` in `src-tauri/src/small.rs`); on a low
  screen her words give way first. It is dragged by everything that is not pressed or typed in.
- **It is made the first time it is called for** (`summon`) and kept from then on, put away and brought back; until then it costs
  no page and no reads. It never opens by itself.
- **The shortcut is the person's.** Settings shows which keys call it, takes others by pressing them (Ctrl, Alt or the system's
  key belongs to them, or one of the keys above the letters), can do without, and says when another program has them already, with
  the first of four that is free. The shell keeps it (`shortcut` in the data folder) and asks the system for it when the app
  starts (`src-tauri/src/small.rs`, `lumen/settings/shortcut.tsx`).
- **What is said goes where Home sends it,** outside any project, through the same turn and the same talk (`shell/turn.ts`,
  `partner/live.ts`), which stand without the main window's store; `lumen/shell/around.test.ts` holds this. The project she took
  it for stands under her answer, and a press makes it another, just talking, or something new.
- **Her answer shows its beginning,** about six lines, and *Open in the window* leads to all of it. What was asked stands faint in
  the line until something else is written. Figures and offers are named and stand in the main window. Simulated words say so.
- **What waits is a bead on her line,** twelve at most, in Home's order and Home's words (`home/things.ts`, `home/words.ts`). The
  first stands under it when the window comes, unless there is an answer. **Not now** keeps it quiet for the day and the window
  too until it is called again; the bead stays, and tells it when it is pressed.
- **Held, the shortcut listens,** if hearing is turned on (`voice/hold.ts`, the main window's own path). The window comes at
  once; after 350 ms the shell tells the page that the keys are held, and again when they are let go. The microphone in the line
  does the same under a hand. What was heard stands in the line and waits for Enter. With hearing off there is no microphone,
  and why it could not hear is said with the way to Settings.
- **Nothing is signed in it.** A card she filed shows its title and **Look at it**, which brings the main window to the front at
  that card (`open_in_main`, `lumen/shell/asked.ts`) and puts this one away. What crosses is an address: the kind, the project
  and the id.
- **It goes when the person goes on working.** A click elsewhere or Esc puts it away; a click does not while she writes or words
  are typed and not sent. Those words are there the next time, and an answer is for two minutes.
- **A key typed there is not kept,** and it says where one belongs. Before the first meeting it leads to that, and when her
  service does not answer it says why and tries again.
- **It wears what the main window wears:** palette, colour, language, letters, motion.

## Her words and a turn's parts

The main window draws them this way too.

- **Her words read as rich text.** Her replies, settled or still streaming, all come through one door, `ui/Prose.tsx` over `ui/markup.ts`: a dependency-free reader of a markdown subset (paragraphs, line breaks, bold, italic, inline code, fenced code with a Copy button that copies the source exactly, bulleted and numbered lists, links, and `#` to `###` headings, each read as one bold line with no size scale because a chat column is not a document). Everything else stays literal text, and every string reaches the page as a React text node, so HTML or script in a reply is shown as characters and never runs. A link is not clickable: its words are shown with the true address beside them, because both are model-authored.
- **A reply streams in the order it was written.** Text runs, tool lines and cards stand in the order the stream delivered them (`LivePart[]` in `lumen/partner/parts.ts`, the same for the thread on Home and the days); a sentence written after a tool line comes after it.
- **A settled turn keeps its parts.** The daemon stores an Athena turn's text runs, tool lines and cards in emitted order (`turns.parts`, the wire `Turn.parts`), and the thread draws a reloaded turn through the same reducer (`addPart`) and renderer as the live one, so it looks the same before and after a reload. A turn stored before parts were kept shows as its words and first card, as before; a part this version does not know shows as a plain row, never nothing.
- **A comparative answer shows report parts.** In a project that keeps records she may answer a comparative or quantitative question with 1 to 3 parts of the report's own kit (`show_blocks`, [ADR 0022](../adr/0022-her-replies-show-report-parts-from-the-same-kit.md)): bound to the records, through the report's validation door, every figure computed by the daemon, each part full width. They stand in place among her words, a dropped part is said with its reason, and a settled turn keeps them with the figures they showed.
- **A streaming prefix renders stably.** An open code fence is already a code block, an unclosed `**` or `*` or backtick is styled as if closed at the tail, and a marker the next delta has yet to decide (a trailing `*`, or a bare `#` opening the last line) is held back; only the last block is re-read as words arrive. Settled text has no provisional reading: an unmatched marker there is literal.
- **New words fade in.** While she writes, each delta's words fade in once (opacity, `--dur-fast`), snapped to whole words; earlier words are never animated again, and nothing animates under calm motion, under reduced motion, or once the turn is done.

## Verified

`lumen/small/small.test.tsx` (the line, a key, no service, the answer, the project, a card without a signature, what waits, the held shortcut, when it
goes),
`lumen/shell/around.test.ts`, `asked.test.tsx`, the tests in `src-tauri/src/small.rs`; `ui/markup.test.ts` and
`ui/Prose.test.tsx` (each construct, literal fallbacks, streaming prefixes, inert HTML, the reveal and its calm rule),
`lumen/partner/parts.test.ts` and `tests/test_turn_parts.py` (parts in the order they streamed, live and stored),
`tests/test_report_chat.py` (report parts).

## Limits

- Her answers are not read out there.
- A see-through window needs a private interface on macOS and a system-wide shortcut may not exist on Wayland; only Windows was
  tried.
- Not in the markdown subset: headings deeper than `###`, tables, quotes, nested lists (an item indented up to three spaces joins
  the list above; deeper, it is a line of the item above), images. They show as their characters.
- The reveal snaps to spaces, so a script written without spaces fades in by delta, not by word.
- When to show report parts is taught in the tool's description, not yet measured against a labelled set of intents; the
  simulated engine never shows them.
