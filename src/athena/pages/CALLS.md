# What the page's code can call

One file: a `<style>`, then a `<script>`. Plain CSS and JavaScript. No library, no network, no storage, no `innerHTML`.

```js
athena.views({
  home() { return athena.el("main", ...) },           // the first view; each function answers one element that fills the room it is given
  day(key) { return athena.el("section", ...) },       // opened with a record's key, or any short text of your own
  record(kind, key) { return ... or null },            // a record by itself, opened with data-opens="record:visit:eva-1"; the frame has a plain view of every record, also for null
}, { home: "The fortnight", money: "Money" },           // the names of the views, as they stand on the way back
   { places: ["money"], foot: () => one quiet link or null })   // the views that are places: the frame draws the line of them over every view. Without places leave this out
athena.notes({ kind: "note", text: "text", day: "day", who: "who", writers: ["Front desk", "Workshop"], asks: "Write down whatever comes to mind…" })   // the writing line at the foot of every view: which kind and
                                                        // fields it fills; day, who, writers and asks may be left out. The frame draws it, keeps what is half typed and writes it with an Undo
                                                        // Your plain rules (`button { ... }`) do not reach what the frame draws: places, way back, writing line, plain record. By variables on `:root` you may set the room
                                                        // (--appbar, --dock, --pad) and the button that writes (--send, --on-send); the rest wears your colours
athena.scene("scene")                                   // your drawing as an element, by night and by day; where there is none the project's name over a line of light. Any other name: a small drawing, or null
athena.papers({
  wall() { return { name: "For the kitchen wall", as: "print", body: athena.el("div", ...), why: "Hangs beside the fridge." } },
  chat() { return { name: "To the family chat", as: "text", body: "Hello you two, ..." } },
  days() { return { name: "Visits", as: "calendar", days: [{ title: "Eva", day: "2027-01-15", time: "08:30", minutes: 30 }] } },
  hours() { return { name: "Hours", as: "table", head: ["Who", "Hours"], rows: [["Eva", 12.5]] } },   // list: "this_week" on any of them: the signed list it carries
})
athena.open("day:2027-01-15"), athena.back()            // what a press on data-opens and on the way back does; you rarely need them

athena.el("button", { class: "x", "data-opens": "day:2027-01-15", style: { "--c": "var(--sky)" }, onclick: f }, "words", [more], maybe && one)
athena.list("visit", r => ...)     // records: { kind, key, ...its fields, source: { from, day }, changed, assumed?: ["day"] }: assumed names the fields that are drafts of yours
                                   // a day you drafted yourself that has gone by is not in the record: source.ideas.day.words ("I had 19 Dec in mind") is all you say of it, never "late" or "was due"
athena.get("visit", key)           // one, or null
athena.put("visit", key, { who })  // the person's act: adds or changes, at once. null as the key makes a new one and answers its key; "" or null empties a field.
                                   // athena.put([[kind, key, fields], ...]) for several with one undo
athena.keep("visit", key)          // "yes, that is right": what you drafted there is theirs from now on, unchanged
athena.remove("visit", key)
athena.figure("open_nights")       // { value, in_words, says, missing, assumed, why }: worked out by the rule they signed. in_words is its sentence now, or is not there;
                                   // say a number out of a division by in_words and never by value: 13.57 weeks are said as 13.
                                   // assumed: how many of the records behind it are drafts of yours; say it ("nine, all still to be confirmed").
                                   // value is undefined while something is not known: then say so. A figure for each of several: athena.figure("room", key)
athena.shown("this_week")          // the records on a signed list, in its order (of a list of days: the days); its .drafts says how many of them are drafts,
                                   // its .in_words is the sentence of the list ("Five things to do") when it has `states`; with a day it speaks of that day.
                                   // Where its rule leans on a value nobody has told it is empty and .why says so
athena.passed("bill")              // those whose day went by and that ask today what became of them
athena.value("rate"), athena.told("rate")   // what holds for the whole project, and { value, day, from }: when it was told. athena.set("rate", 25) changes it
athena.stands("visit", key), athena.next("visit", key), athena.falls("visit", key, from, to)   // of what comes again and again: { state, day, since, words }, the next day, the days it falls on
athena.figures, athena.lists, athena.values   // which there are, with their labels
athena.workday(day), athena.workdays(from, to)   // whether people work that day where the person lives, and which days they do; undefined when it is not known
athena.read("day", "25 January")   // { value } or { ask: "Which day is meant?" }; also "number", "money", "time". Whatever is typed and is no name goes through it; show `ask`
athena.field("day", { id, label, value, onchange: (day) => ... })   // a field for a day, typed as people write days or picked from a month
athena.table("visits", athena.list("visit"), { columns: [{ key: "day" }, { key: "who" }, { key: "cost" }] })   // a table of records, see below
athena.drag(e, { what: "Eva", onto: ".place", would: (place) => "Eva on Tuesday", done: (place) => ... })   // by hand and by keyboard; would answers false where it cannot go
athena.act("Eva moves to Tuesday", () => { ... })   // several calls as one act, with the words it stands under in the list of what was done
athena.undo()                      // takes the last act back
athena.after([["order", "kiln-3", { state: "fired" }], ...])   // { figure, shown, value } as they would be after such an act, by the same signed rules; null for the fields takes the record out. Nothing is
                                   // written, so it needs no press: "take this band: 886 over"
athena.since()                     // { day, changes: [{ kind, key, what, day }] }: what is new since they were last here, the newest first, without what they do now. day is "" on the first visit
athena.says("card:task:first-list")   // { name, line, rests_on }: your words about a card, a "month:2026-09" or a "fact:where", or null when something they rest on has changed or there are none: then the
                                   // record's own words stand there ("Ibuprofen, because of her stomach"), never a heading
                                   // that names nothing ("Something to watch"), and a month without a word has its name alone
athena.kept_from                   // [{ who, what, until, kind, key }]: who must not know of something today. Leave them out of whatever asks, tells or thanks; never write their name into the code.
                                   // Secret is `what`, and only towards `who`: never hide the things of `who` for it (their pay, their turns). The page is read by the one who keeps it: what they ask to see stands there
athena.ask("words", "about what")  // puts a question to Athena, in her own box
athena.propose({ what, to, words, checks: ["..."], done: [kind, key, fields] })   // a message to somebody: the person reads it, copies it and sends it; done is written then
athena.out({ name, as, body })     // gives something away without a view of its own, in the forms of a paper; prefer athena.papers
athena.draw(box, elements)         // draws a part of your own again without taking the focus or a word that is being typed; the frame draws the views
athena.on(f), athena.onLook(f)     // after every change of a record; when day turns into night
athena.project, athena.person, athena.sentence, athena.answers, athena.today /* "2027-01-11" */, athena.language, athena.kinds, athena.began /* its first day */, athena.look /* "dark" or "light" */, athena.bridge /* 1 */
```

- **A write needs a press.** `put`, `set`, `keep`, `remove`, `act`, `undo`, `ask`, `propose` and `out` work only while the person presses, types or drags, and throw at any
  other time: never in a timer, on loading or while a view is drawn. One press is one act and one undo, however many records it changes.
- **`data-opens="view:key"`** on any element opens that view; **`data-takes="paper"`** opens a paper or a message, shown whole with its
  Print, Copy or Save beside it. The frame does the press, the keys, the way back, Escape, the focus and the movement. You write none of it.
- **The ring of the focus is the frame's**, and only for the keyboard. Never style `:focus`, and leave nothing that was pressed with a coloured line around it:
  what is chosen says so with `aria-pressed="true"` and is filled.
- **`data-record="visit:key"`** on what stands for a record, **`data-figure="open_nights"`** on a figure, **`data-list="this_week"`** around a signed list: the frame marks what is a
  draft there and shows the past of a record. **`data-says="today"`**, or a record, on an empty element: your sentences of the day appear in it.
- **`data-opened`** on the part of a view that the pressed thing becomes. **`data-moves="<key>"`** on a thing that changes its
  place when a record changes: it is seen going there.
- **Only the kinds in `athena.kinds` exist, and only their fields.** Asking for another kind or writing another field breaks the page, also `assumed`, `kept` or `asked_later`: "yes, that is right" is `athena.keep`. What an
  act has to remember goes into a field that is there; when there is none, the page does without it. A kind can have no records at all: the page still stands and says what comes first.
- **A number that is shown comes from `athena.figure`** or is a field of a record. A `.length`, a `reduce`, a `+` or a `-` whose result is read by somebody is a fault, and so is "in 9 days" that
  you counted. "Who comes today" is `athena.shown`, never a filter of your own, or the page and the paper say two things.
- **What stands on `data-figure` has to say its figure**, and the frame reads: a number as it is rounded there, with "," "." or a space between the thousands, also as per cent, in thousands ("4.7 k"), in hours for
  minutes, in weeks for days; a day as "2027-01-20", "20 January", "Jan 20", "20.1.", "in 9 days", "today", "tomorrow"; a month as "2027-02", "2/2027" or its name in the project's language, and further than eleven months from today with its year.
- **A signed list that is shortened says so with a number**: inside its `data-list` stands how many are left out ("and 7 more"), of more than twelve, how many there are ("all 24"), or the list's own sentence, `.in_words`, in it or right beside it. "Show more" alone says nothing.
- **A table of records is `athena.table(id, rows, { columns, opens, only, order, choose, sums, rows })`**: it is sorted and narrowed in its own headings, turns its pages and stays as it was left, and
  no search, filter or sorting of yours stands above it. `rows`: records, or the key of a signed list as a string (then leave `order` out). A column: `{ key, name, of, show, first, filter, keep }`;
  `key` is a field, or any short name with `of: (r) => value`; `show: (r) => ...` draws the cell; `first` is what the first press gives ("largest", "smallest", "newest", "oldest", "a-z");
  `filter: false` where nobody would narrow; `keep: true` stays on a phone. `opens: (r) => "visit:key"`. `only: { genre: ["ambient"], cost: { from: 100 } }` narrows it from the start,
  `order: ["made", "newest"]`. `choose: (rows) => element` gives what stands in the foot for the ticked rows, `sums: { cost: true }` a sum over all that match. In a view of one record its
  key belongs in the id: `"visits-" + key`. A sum or a statement, whose order is its meaning, stays a plain `<table>`.
- A day in a record is "2027-01-11". Show it with `new Intl.DateTimeFormat(athena.language, { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(day + "T00:00Z"))`, with `year` on paper.
- After `put` the view is drawn again from the records. Keep no copy of them outside your functions.
- A field that is typed into writes on `change`. Give it an `id`. Fields that belong together stand in a `<form>` and are written by its `onsubmit`; what is
  typed and not yet given is kept by the frame, also through another view.
- **Writing waits behind a press:** `el("details", { id: "add" }, el("summary", "Write something down"), el("form", { onsubmit }, field, button))`. The summary looks
  like a button, the field takes its place, and after it was given it is a button again. The frame sees to the keys.
- What a paper needs before it makes sense: offer it only then.
- The plain elements are dressed: `button` (with `data-main` for the one next step, `data-quiet` for what matters less, `data-bare` for a
  surface of your own that is pressed), `input`, `select`, `table`, `h1` to `h3`, `small`. Style your own classes over them.
- Look: `--t-say --t-title --t-lead --t-read --t-note`, `--s-1 --s-2 --s-3 --s-4 --s-5` (6, 12, 20, 32, 52 px), `--r --r-s --r-xs`, `--hand` (the height of what is pressed),
  `--ground --ink --ink-2 --faint` (marks only, too weak for words), `--rule --rule-2`, `--panel --raise --raise-2 --edge --lift`, `--accent --on-accent --you`, `--good --warn --bad`,
  `--sky --amber --rose --mint --violet --sand`, `--ease`. Faces: `--face` for reading, `--face-say` for headings, with `--w-say` as their weight, `--face-figure` for numbers that stand in
  columns. `--r-hand` is the corner of what is pressed. Day and night change them for you: never write a colour, a face or a corner of your own.
- **A project may have a look of its own**, other colours, faces and corners behind the same names, so nothing on the page may lean on how the window looks: not on its ground being dark, its accent being
  one certain colour, or its letters being narrow. What a canvas draws takes its colours from the names (`getComputedStyle`) and is drawn again on `athena.onLook`.
- On paper (`as: "print"`) the body stands on a white A4 sheet of 794 x 1123 px, its margins drawn, a foot with the name and day added for you. There: `--ink --ink-2 --rule --wash
  --accent --warn --bad` and the six colours of the sorts. Your `<style>` does not reach it: give styles on the elements.
- The room: the window is 1440 x 768 on most screens, 1280 x 588 on a small one, 1920 x 948 on a large one, 420 wide on a phone. The first view does not
  scroll at the first three. **An opened view may be longer than the window: then the whole view scrolls. Nothing inside a page ever scrolls by itself**, so no
  `overflow: auto`, and no fixed height around words: rows are as tall as what they hold. Use grid with `minmax(0, 1fr)`. Use `clamp()` and heights in
  `%` and `fr` for the picture, and never a fixed height for the page. On the phone everything is one column and scrolls.
