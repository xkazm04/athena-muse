# What the page's code can call

One file: a `<style>`, then a `<script>`. Plain CSS and JavaScript. No library, no network, no storage, no `innerHTML`.

```js
athena.views({
  home() { return athena.el("main", ...) },           // the first view; each function answers one element that fills the room it is given
  day(key) { return athena.el("section", ...) },       // opened with a record's key, or any short text of your own
}, { home: "The fortnight" })                           // the names of the views, as they stand on the way back
athena.papers({
  wall() { return { name: "For the kitchen wall", as: "print", body: athena.el("div", ...), why: "Hangs beside the fridge." } },
  chat() { return { name: "To the family chat", as: "text", body: "Hello you two, ..." } },   // "calendar" (ICS) and "table" (CSV) are text as well
})

athena.el("button", { class: "x", "data-opens": "day:2027-01-15", style: { "--c": "var(--sky)" }, onclick: f }, "words", [more], maybe && one)
athena.list("visit", r => ...)     // records: { kind, key, ...its fields, source: { from, day }, assumed? }
athena.get("visit", key)           // one, or null
athena.put("visit", key, { who })  // the person's act: adds or changes, at once. athena.put([[kind, key, fields], ...]) for several with one undo
athena.keep("visit", key)          // "yes, that is right": what you drafted there is theirs from now on, unchanged
athena.remove("visit", key)
athena.figure("open_nights")       // { value, in_words, says, missing, assumed, why }: worked out by the rule they signed. in_words is its sentence now, or is not there;
                                   // assumed: how many of the records behind it are drafts of yours; say it ("nine, all still to be confirmed").
                                   // value is undefined while something is not known: then say so. A figure for each of several: athena.figure("room", key)
athena.shown("this_week")          // the records on a signed list, in its order (of a list of days: the days)
athena.value("rate"), athena.told("rate")   // what holds for the whole project, and { value, day, from }: when it was told. athena.set("rate", 25) changes it
athena.stands("visit", key), athena.next("visit", key), athena.falls("visit", key, from, to)   // of what comes again and again: { state, day, since }, the next day, the days it falls on
athena.figures, athena.lists, athena.values   // which there are, with their labels
athena.ask("words", "about what")  // puts a question to Athena, in her own box
athena.project, athena.person, athena.sentence, athena.answers, athena.today /* "2027-01-11" */, athena.language, athena.kinds
```

- **`data-opens="view:key"`** on any element opens that view; **`data-takes="paper"`** opens a paper or a message, shown whole with its
  Print or Copy beside it. The frame does the press, the keys, the way back, Escape, the focus and the movement. You write none of it.
- **`data-opened`** on the part of a view that the pressed thing becomes. **`data-moves="<key>"`** on a thing that changes its
  place when a record changes: it is seen going there.
- **Only the kinds in `athena.kinds` exist, and only their fields.** Asking for another kind or writing another field breaks the page, also `assumed`, `kept` or `asked_later`. What an
  act has to remember goes into a field that is there; when there is none, the page does without it. A kind can have no records at all: the page still stands and says what comes first.
- **A number that is shown comes from `athena.figure`** or is a field of a record. A `.length`, a `reduce`, a `+` or a `-` whose result is read by somebody is a fault, and so is "in 9 days" that
  you counted. "Who comes today" is `athena.shown`, never a filter of your own, or the page and the paper say two things.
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
  `--sky --amber --rose --mint --violet --sand`, `--ease`. Day and night change them for you: never write a colour of your own as a number.
- On paper (`as: "print"`) the body stands on a white A4 sheet of 794 x 1123 px, its margins drawn, a foot with the name and day added for you. There: `--ink --ink-2 --rule --wash
  --accent --warn --bad` and the six colours of the sorts. Your `<style>` does not reach it: give styles on the elements.
- The room: the window is 1440 x 768 on most screens, 1280 x 588 on a small one, 1920 x 948 on a large one, 420 wide on a phone. The first view does not
  scroll at the first three. **An opened view may be longer than the window: then the whole view scrolls. Nothing inside a page ever scrolls by itself**, so no
  `overflow: auto`, and no fixed height around words: rows are as tall as what they hold. Use grid with `minmax(0, 1fr)`. Use `clamp()` and heights in
  `%` and `fr` for the picture, and never a fixed height for the page. On the phone everything is one column and scrolls.
