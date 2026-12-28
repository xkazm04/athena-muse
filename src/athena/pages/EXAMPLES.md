# Three small pages, and why they are as they are

They show how to decide, not what to copy. Another project has another line running through it; a page that looks like one
of these with other names has not been thought about.

## 1. A choir's concert

*Nine people, one Saturday, and a list of things each of them thought another had done.*

The most frequent day: Helena opens it after work and wants to know what nobody has. So the sentence names that thing, not
the number of open things. The line running through it is the days until Saturday, and it is drawn as one line across
the whole window: bright where she stands today, warm where the concert is. **What is fixed stands on the line and has a
stem; what may still move hangs from it on a thread.** Nobody has to be told which is which. Who sings what, the money and
the programme are kept back: no day of the walk needed them here.

- There is no box around the picture. The line itself holds everything, and the ground around it is the room.
- Three sizes: the sentence, the names, the days. The sentence and the button share one edge.
- The light falls in one place, on the concert. Only the thing nobody has is in `--bad`. The rest is ink.
- Pressing a thing opens it as a view: one question ("who does it?") and three people to choose from, in letters one can
  read standing up, in the middle of the room. Who has it already is seen at once.

```html
<style>
.way { height: 100%; display: grid; grid-template-rows: auto minmax(0, 1fr); gap: var(--s-3) }
.top { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: var(--s-3) }
.top h1 { grid-column: 1 / -1 }
.top p { color: var(--ink-2); font-size: var(--t-lead) }
.days { position: relative; display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); grid-template-rows: minmax(0, 1fr) auto minmax(0, 1fr); column-gap: 12px }
.line { grid-row: 2; grid-column: 1 / -1; align-self: start; height: 2px; margin-inline: calc(-1 * clamp(24px, 4vw, 64px)); background: linear-gradient(90deg, transparent, var(--ink) 9%, var(--rule-2) 34%, var(--rule-2) 66%, var(--amber) 95%); box-shadow: 0 0 22px color-mix(in oklab, var(--amber) 40%, transparent) }
.glow { position: absolute; inset-inline-end: -120px; inset-block: 0; width: 620px; pointer-events: none; background: radial-gradient(closest-side, color-mix(in oklab, var(--amber) 24%, transparent), transparent) }
.date { grid-row: 2; position: relative; padding-block: 18px 14px; color: var(--ink-2); white-space: nowrap }
.date::before { content: ""; position: absolute; inset-block-start: -3px; inset-inline-start: 0; width: 8px; height: 8px; border-radius: 50%; background: var(--faint) }
.date.now { color: var(--ink) } .date.now::before { background: var(--ink); box-shadow: 0 0 0 6px color-mix(in oklab, var(--ink) 20%, transparent), 0 0 26px var(--ink) }
.fixed { grid-row: 1; align-self: end; position: relative; padding: 0 0 34px 16px; border-inline-start: 2px solid var(--amber); font-size: var(--t-lead); font-weight: 500; line-height: 1.25 }
.fixed.end { justify-self: end; text-align: end; white-space: nowrap; padding: 0 16px 62px 0; border-inline: 0 solid var(--amber); border-inline-end-width: 2px; font-size: 38px; letter-spacing: -.03em }
.moves { grid-row: 3; display: grid; gap: 10px; align-content: start }
.moves button { position: relative; margin-block-start: 26px; padding: 16px 20px; border-radius: 20px; line-height: 1.3 }
.moves button::before { content: ""; position: absolute; inset-block-end: 100%; inset-inline-start: 3px; height: 26px; width: 1px; background: var(--rule-2) }
.moves[data-wide] button { font-size: var(--t-lead) }
.moves [data-nobody] { background: color-mix(in oklab, var(--bad) 20%, transparent); box-shadow: inset 0 0 0 1.5px var(--bad), 0 20px 60px -20px color-mix(in oklab, var(--bad) 60%, transparent) }
.fixed span, .moves span { display: block; color: var(--ink-2); font-size: var(--t-read); font-weight: 400; letter-spacing: 0; margin-block-start: 3px }
.moves [data-nobody] span { color: var(--bad) }
.one { align-self: center; justify-self: center; width: min(100%, 860px); display: grid; gap: var(--s-4) }
.one h1 + p { font-size: var(--t-lead); color: var(--ink-2); margin-block-start: var(--s-2) }
.who { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--s-2) }
.who button { padding: 22px; border-radius: var(--r-s); font-size: var(--t-lead) }
.who small { display: block; margin-block-start: 6px }
@media (max-width: 700px) {
  .who { grid-template-columns: minmax(0, 1fr) } .line, .glow, .moves button::before { display: none }
  .days { grid-template-columns: minmax(0, 1fr); grid-template-rows: none; border-inline-start: 2px solid var(--rule-2); padding-inline-start: 20px }
  .days > * { grid-row: auto; grid-column: 1 !important } .date::before { inset-inline-start: -25px; inset-block-start: 26px } .moves button { margin: 0 } .fixed, .fixed.end { justify-self: start; text-align: start; padding: 0 0 8px 16px; border-inline-width: 2px 0 }
}
</style>
<script>
const { el } = athena, day = (d) => new Date(`${d}T12:00`), iso = (d) => d.toLocaleDateString("sv");
const said = (d, o) => new Intl.DateTimeFormat(athena.language, o).format(day(d));
const until = (d) => Math.round((day(d) - day(athena.today)) / 864e5);
const nobody = () => athena.list("step", (s) => !s.fixed && !s.who).sort((a, b) => a.day.localeCompare(b.day));
athena.views({
  home() {
    const all = athena.list("step"), last = all.map((s) => s.day).sort().at(-1), n = until(last) + 1, first = nobody()[0];
    return el("main", { class: "way" },
      el("header", { class: "top" },
        el("h1", first ? `${first.name}: nobody has it yet.` : "Everything has somebody."),
        first && el("button", { "data-main": true, "data-opens": `step:${first.key}` }, "Give it to somebody"),
        el("p", `The concert is in ${n - 1} days.`)),
      el("section", { class: "days", style: { "--n": n } }, el("i", { class: "glow" }), el("i", { class: "line" }), Array.from({ length: n }, (_, i) => {
        const d = iso(new Date(+day(athena.today) + i * 864e5)), col = { gridColumn: i + 1 }, mine = all.filter((s) => s.day === d);
        const next = iso(new Date(+day(d) + 864e5)), wide = i < n - 1 && !all.some((s) => !s.fixed && s.day === next);   // a free day beside it: more room
        return [
          el("div", { class: ["date", !i && "now"], style: col }, i ? said(d, { weekday: "short", day: "numeric" }) : "Today"),
          mine.filter((s) => s.fixed).map((s) => el("div", { class: ["fixed", i === n - 1 && "end"], style: col }, s.name, el("span", s.at))),
          mine.some((s) => !s.fixed) && el("div", { class: "moves", "data-wide": wide, style: { gridColumn: `${i + 1} / span ${wide ? 2 : 1}` } }, mine.filter((s) => !s.fixed).map((s) => el("button", { "data-opens": `step:${s.key}`, "data-moves": s.key, "data-nobody": !s.who }, s.name, el("span", s.who || "nobody")))),
        ];
      })));
  },
  step(key) {
    const s = athena.get("step", key);
    return s && el("section", { class: "one", "data-opened": true },
      el("div", el("h1", s.name), el("p", `By ${said(s.day, { weekday: "long", day: "numeric", month: "long" })}. ${s.note}`)),
      el("h2", s.who ? `${s.who} has it.` : "Who does it?"),
      el("div", { class: "who" }, athena.list("person").map((p) => el("button", { "aria-pressed": s.who === p.name, onclick: () => athena.put("step", key, { who: p.name }) }, p.name, el("small", p.free)))));
  },
}, { home: "The days until the concert" });
</script>
```

## 2. A kitchen being rebuilt

*Four trades, one after the other, and a family that washes up in the bath.*

What they ask every evening is "when is it over, and what must I do tomorrow?". Not a calendar: the work is a row of
stages, and only one of them is now. So that one is drawn large and the others small, on the same line, and the page is
split: **what she says on the left, how far it is on the right.** The offers, the bills and the paint colours open from
the stage they belong to.

- Two edges carry the whole view. The left third is mostly empty, and that is why the sentence is heard.
- The stage that is now stands in the light. What is over keeps its place and goes quiet, it does not disappear.
- "Waits for the electrician" is a sort of its own: a dashed edge, because it is not in their hands.
- **What opens is drawn for its own question.** The electrician will ask where the sockets go. So the stage opens as the wall itself, to scale, with every socket at its
  height. One press says "yes, there". An undecided one is dashed and ends in a question mark. It could have been a table with four columns; nobody would have known where the hob is.
- Beside the wall stand three things to get ready, as sentences. There is no empty field: "Add something" becomes one when it is pressed.

```html
<style>
.two { height: 100%; display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: var(--s-5); align-items: stretch }
.says { display: flex; flex-direction: column; justify-content: center; gap: var(--s-4) }
.says p { font-size: var(--t-lead); color: var(--ink-2); max-width: 22em }
.stages { display: grid; gap: var(--s-2); align-content: center }
.stages button { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: var(--s-3); align-items: baseline; padding: 18px 26px; border-radius: var(--r-s); font-size: var(--t-lead); background: none; box-shadow: none }
.stages button:hover { background: var(--raise) }
.stages [data-state="over"] { color: var(--ink-2) }
.stages [data-state="now"] { padding: 34px 26px; background: var(--panel); box-shadow: var(--edge), var(--lift); border-radius: var(--r) }
.stages [data-state="now"] h2 { font-size: 34px }
.stages [data-state="waits"] { box-shadow: none; outline: 1.5px dashed var(--rule-2); outline-offset: -2px }
.stages p { color: var(--ink-2); font-size: var(--t-read); margin-block-start: 8px }
.stages time { color: var(--ink-2); font-size: var(--t-read) }
.stage { display: grid; grid-template-columns: minmax(0, 8fr) minmax(0, 5fr); grid-template-rows: auto minmax(min-content, 1fr); gap: var(--s-4) var(--s-5) }
.stage > h1 { grid-column: 1 / -1 }
.wall { position: relative; min-height: 420px; border-block-end: 2px solid var(--ink-2); background: linear-gradient(0deg, color-mix(in oklab, var(--amber) 13%, transparent), transparent 62%) }
.wall > p { position: absolute; inset-inline: 0; inset-block-end: 36%; border-block-end: 2px solid var(--rule-2); color: var(--ink-2); font-size: var(--t-note); padding-block-end: 5px }
.mark { position: absolute; width: auto; display: flex; align-items: center; gap: 11px; translate: 0 50% }
.mark, .mark[aria-pressed="true"] { background: none; color: var(--ink) }
.mark i { width: 30px; height: 30px; border-radius: 7px; border: 2px dashed var(--amber) }
.mark[aria-pressed="true"] i { border-style: solid; background: var(--amber); box-shadow: 0 0 26px color-mix(in oklab, var(--amber) 45%, transparent) }
.mark span span { display: block; color: var(--ink-2); font-weight: 400 }
.ready { display: grid; gap: var(--s-3); align-content: center }
.ready label { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: var(--s-3); align-items: baseline; font-size: var(--t-lead); min-height: var(--hand) }
.ready :checked + span { color: var(--ink-2); text-decoration: line-through }
@media (max-width: 700px) { .stage { grid-template-columns: minmax(0, 1fr) } .two, .stages button { grid-template-columns: minmax(0, 1fr); gap: var(--s-3) } .stages button { gap: 6px } }
</style>
<script>
const { el } = athena, said = (d) => new Intl.DateTimeFormat(athena.language, { day: "numeric", month: "long" }).format(new Date(`${d}T12:00`));
athena.views({
  home() {
    const all = athena.list("stage").sort((a, b) => a.from_day.localeCompare(b.from_day)), now = all.find((s) => s.state === "now");
    return el("main", { class: "two" },
      el("header", { class: "says" }, el("h1", now ? now.tomorrow : "Nothing is being done tomorrow."), all.length > 0 && el("p", `You cook here again on ${said(all.at(-1).to_day)}, if nothing moves.`),
        now && el("div", el("button", { "data-main": true, "data-opens": `stage:${now.key}` }, "What has to be ready"))),
      el("section", { class: "stages" }, all.map((s) => el("button", { "data-opens": `stage:${s.key}`, "data-state": s.state }, el("div", s.state === "now" ? el("h2", s.name) : s.name, s.state !== "over" && s.note && el("p", s.note)), el("time", s.state === "over" ? "done" : `until ${said(s.to_day)}`)))));
  },
  stage(key) {
    const s = athena.get("stage", key), marks = athena.list("socket", (m) => m.stage === key), open = marks.filter((m) => !m.decided).length, ready = athena.list("ready", (r) => r.stage === key), left = ready.filter((r) => !r.done).length;
    const add = (e) => { e.preventDefault(); const text = e.target.elements.what.value.trim(); if (text) athena.put("ready", `own-${Date.now()}`, { stage: key, text, done: false }); };
    return s && el("section", { class: "stage", "data-opened": true },
      el("h1", open ? `${open === 1 ? "One socket has" : `${open} sockets have`} no place yet.` : left ? `${s.name}: ${left === 1 ? "one thing" : `${left} things`} to get ready.` : `${s.name}: nothing waits for you.`),
      marks.length > 0 && el("div", { class: "wall" }, el("p", "Worktop, 90 cm"), marks.map((m) => el("button", { class: "mark", "data-bare": true, "aria-pressed": String(!!m.decided), style: { insetInlineStart: `${m.across / 3.6}%`, insetBlockEnd: `${m.up / 2.5}%` }, onclick: () => athena.put("socket", m.key, { decided: !m.decided }) }, el("i"), el("span", m.name, el("span", m.decided ? `${m.up} cm up` : `${m.up} cm up?`))))),
      el("div", { class: "ready" }, el("h2", "To get ready"), ready.map((r) => el("label", el("input", { type: "checkbox", checked: !!r.done, onchange: () => athena.put("ready", r.key, { done: !r.done }) }), el("span", r.text))),
        el("details", { id: "add" }, el("summary", "Add something"), el("form", { onsubmit: add }, el("input", { name: "what", "aria-label": "What has to be ready" }), el("button", "Add")))));
  },
}, { home: "The kitchen" });
</script>
```

## 3. A sheet that hangs on a fridge

*Somebody else feeds the cat for a week and has never been in this flat.*

It is read standing, in a coat. What could go wrong stands directly under the headline, in a band of its own. Then the two
moments of a day, each as large as a recipe step, and at the bottom the one number to call. The vet's bills, the
insurance and the cat's age were in the records. They are not on the sheet.

```html
<script>
const { el } = athena;
athena.papers({
  fridge() {
    const must = athena.list("must"), meals = athena.list("meal"), call = athena.list("call")[0];
    return { name: "Feeding Miso", as: "print", why: "For the fridge door. Lena reads it when she comes in.", body: el("div",
      el("h1", { style: { fontSize: "60px" } }, "Feeding Miso"),
      el("p", { style: { fontSize: "23px", color: "var(--ink-2)", margin: "10px 0 32px" } }, "Friday to Thursday, morning and evening. Thank you, Lena."),
      el("div", { style: { background: "var(--bad)", color: "#fff", padding: "22px 26px", borderRadius: "10px", fontSize: "26px", fontWeight: 600, lineHeight: 1.3 } }, must.map((m) => el("div", m.text))),
      el("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "42px", margin: "56px 0 72px" } }, meals.map((m) => el("section", { style: { borderTop: "4px solid var(--ink)", paddingTop: "16px" } },
        el("h2", { style: { fontSize: "36px" } }, m.when), el("ol", { style: { fontSize: "27px", lineHeight: 1.3, display: "grid", gap: "20px", marginTop: "22px" } }, m.steps.map((s) => el("li", s)))))),
      el("p", { style: { fontSize: "27px" } }, "If anything is odd: ", el("b", { style: { fontSize: "40px", whiteSpace: "nowrap" } }, call.number), ` (${call.who})`)) };
  },
});
</script>
```
