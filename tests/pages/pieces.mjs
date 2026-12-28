// Three small pages that try what the frame must carry, whatever a page looks like: a long table with a side list and a
// detail beside it, a page with almost nothing on it, and one in Arabic. Test pieces, not designs. All people are invented.
const DAY = "2027-01-11";
const day = (n) => new Date(Date.parse(DAY) + n * 864e5).toISOString().slice(0, 10);
const kind = (key, title, fields) => ({ key, name: key, plural: `${key}s`, title, fields: fields.map(([k, type, label = k, more = {}]) => ({ key: k, label, type, ...more })) });
const row = (kind_, key, fields, more = {}) => ({ kind: kind_, key, fields, source: { origin: "person", day: DAY }, changed: DAY, turn: 1, ...more });
const piece = ({ language = "en", region = "GB", kinds, figures, lists, records, views, papers, question, html }) => ({
  html,
  case: {
    sentence: question, day: DAY, began: `${day(-30)}T08:00:00Z`, own: { rev: 1, language, region, kinds, values: [], figures, lists }, records, figures: [], lists: [], passed: [], says: { day: DAY, turn: 0, words: [] },
    promise: { bridge: 1, question, answer: lists[0].key, reads: Object.fromEntries(kinds.map((k) => [k.key, k.fields.map((f) => f.key)])), figures: figures.map((f) => f.key), lists: lists.map((l) => l.key), changes: Object.fromEntries(kinds.map((k) => [k.key, [...k.fields.map((f) => f.key), "+", "-"]])), leaves: [], open: [], views, papers },
  },
});

const PLACES = ["Cellar", "Hall", "Loft", "Workshop", "Garden shed"], THINGS = ["Lamp", "Chair", "Box of cables", "Mirror", "Tin of paint", "Folding table"];
const table = piece({
  question: "What is where, and who has it?",
  kinds: [kind("thing", "name", [["name", "words"], ["place", "words"], ["who", "words", "lent to"], ["back", "day", "due back"], ["count", "number"]])],
  figures: [{ key: "lent", label: "lent out", says: "Things that somebody has.", states: { known: "{n} are lent out", zero: "Nothing is lent out" }, rule: { count: "thing", where: [{ field: "who", filled: true }] } }],
  lists: [{ key: "away", label: "lent out", kind: "thing", where: [{ field: "who", filled: true }], order: [{ by: "back" }] }],
  records: Array.from({ length: 300 }, (_, i) => row("thing", `t${i}`, { name: `${THINGS[i % 6]} ${i + 1}`, place: PLACES[i % 5], count: 1 + (i % 4), ...(i % 43 === 7 ? { who: ["Ivo", "Lena", "Petr"][i % 3], back: day(i % 19) } : {}) }, i % 50 === 9 ? { guessed: ["count"] } : {})),
  views: [{ name: "home" }, { name: "thing", of: "thing" }], papers: ["away", "all"],
  html: `<style>
.three{height:100%;display:grid;grid-template-columns:220px minmax(0,1fr) 330px;grid-template-rows:auto minmax(0,1fr);gap:16px 28px}
.three header{grid-column:1/-1;display:flex;align-items:baseline;gap:24px}.three header h1{font-size:30px;flex:1}
.side{display:grid;gap:6px;align-content:start}.side button{text-align:start}
.wide{overflow:auto;border-radius:12px;background:var(--raise)}.wide td,.wide th{padding:8px 14px;border-block-end:1px solid var(--rule-2);font-size:15px}.wide th{position:sticky;top:0;background:var(--panel-solid)}
.wide tr[aria-current=true] td{background:var(--raise-2)}.beside{display:grid;gap:14px;align-content:start;padding:18px;border-radius:12px;background:var(--panel)}.beside li{padding-block:6px}
</style><script>
const { el } = athena, places = () => [...new Set(athena.list("thing").map((t) => t.place))].sort(), say = (d) => (d ? new Intl.DateTimeFormat(athena.language, { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(d + "T00:00Z")) : "no day");
let place = "", box = null;
const lines = () => athena.list("thing", (t) => !place || t.place === place).map((t) => el("tr", { "data-record": "thing:" + t.key, "data-opens": "thing:" + t.key }, el("td", t.name), el("td", t.place), el("td", t.count), el("td", t.who ?? "")));
const side = () => ["", ...places()].map((p) => el("button", { "data-key": p || "all", "aria-pressed": String(p === place), onclick: () => { place = p; athena.draw(box.querySelector("tbody"), lines()); athena.draw(box.querySelector(".side"), side()); } }, p || "Every place"));
athena.views({
  home() { return (box = el("main", { class: "three" }, el("header", el("h1", "What is where"), el("p", { "data-figure": "lent" }, athena.figure("lent").in_words), el("button", { "data-takes": "all" }, "The whole list")),
    el("nav", { class: "side", "aria-label": "Places" }, side()), el("div", { class: "wide", tabindex: "0", role: "group", "aria-label": "Things" }, el("table", el("thead", el("tr", ["Thing", "Place", "How many", "Who has it"].map((h) => el("th", h)))), el("tbody", lines()))),
    el("aside", { class: "beside", "data-list": "away" }, el("h2", "Lent out"), el("ul", athena.shown("away").map((t) => el("li", { "data-record": "thing:" + t.key }, t.name + ", " + t.who + ", " + say(t.back)))), el("button", { "data-takes": "away", "data-main": true }, "Ask for them back")))); },
  thing(key) { const t = athena.get("thing", key); return el("section", { "data-opened": true, "data-record": "thing:" + key, style: { display: "grid", gap: "20px", alignContent: "start", maxWidth: "640px" } }, el("h1", t.name), el("p", t.place + ", " + t.count),
    el("label", "Lent to", el("input", { id: "who", value: t.who ?? "", onchange: (e) => athena.put("thing", key, { who: e.target.value }) })),
    el("button", { onclick: () => athena.put("thing", key, { count: t.count + 1 }) }, "One more of them"), t.assumed && el("button", { onclick: () => athena.keep("thing", key) }, "Yes, that is right")); },
}, { home: "What is where", thing: "A thing" });
athena.papers({
  away: () => ({ name: "To those who have something", as: "text", list: "away", body: "Hello, would you bring back:\\n" + athena.shown("away").map((t) => t.name + ", " + t.who).join("\\n") }),
  all: () => ({ name: "Everything", as: "table", head: ["Thing", "Place", "How many"], rows: athena.list("thing").map((t) => [t.name, t.place, t.count]) }),
});
</script>`,
});

const nearly = piece({
  question: "Did I water the plants?",
  kinds: [kind("plant", "name", [["name", "words"], ["done", "day", "watered"]])],
  figures: [], lists: [{ key: "all", label: "plants", kind: "plant", where: [] }],
  records: [row("plant", "fern", { name: "Kitchen fern", done: day(-3) })],
  views: [{ name: "home" }], papers: [],
  html: `<style>main{place-content:center;display:grid;gap:24px;text-align:center;justify-items:center}</style><script>
const { el } = athena, said = (d) => new Intl.DateTimeFormat(athena.language, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(d + "T00:00Z"));
athena.views({ home() { const p = athena.get("plant", "fern"); if (!p) return el("main", el("h1", "No plant yet"), el("button", { "data-main": true, onclick: () => athena.put("plant", "fern", { name: "Fern", done: athena.today }) }, "I have one"));
  return el("main", { "data-record": "plant:fern" }, el("h1", p.done === athena.today ? "Watered today." : p.done ? "Last watered on " + said(p.done) + "." : "Never watered."), p.done !== athena.today && el("button", { "data-main": true, onclick: () => athena.put("plant", "fern", { done: athena.today }) }, "Watered")); } });
</script>`,
});

const arabic = piece({
  language: "ar", region: "AE", question: "من يأتي هذا الأسبوع؟",
  kinds: [kind("visit", "name", [["name", "words", "الاسم"], ["on", "day", "اليوم"], ["note", "words", "ملاحظة"]])],
  figures: [], lists: [{ key: "week", label: "زيارات الأسبوع", kind: "visit", where: [{ field: "on", within_days: 7 }], order: [{ by: "on" }] }],
  records: [["salma", "سلمى", 1, "تفضّل الصباح"], ["omar", "عمر", 2, ""], ["huda", "هدى", 4, "معها طفل"], ["karim", "كريم", 12, ""]].map(([key, name, n, note]) => row("visit", key, { name, on: day(n), ...(note ? { note } : {}) }, key === "huda" ? { guessed: ["on"] } : {})),
  views: [{ name: "home" }, { name: "visit", of: "visit" }], papers: ["door"],
  html: `<style>.week{display:grid;gap:28px;align-content:start}.week ol{display:grid;gap:12px}.week li button{width:100%;min-height:64px;display:flex;justify-content:space-between;border-radius:16px}.one{display:grid;gap:20px;max-width:560px;align-content:start}</style><script>
const { el } = athena, said = (d) => (d ? new Intl.DateTimeFormat("ar-u-ca-gregory-nu-latn", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(d + "T00:00Z")) : "بلا يوم");
athena.views({
  home() { const l = athena.shown("week"); return el("main", { class: "week" }, el("h1", l.length ? "أول من يأتي: " + (l[0].name ?? "بلا اسم") : "لا أحد هذا الأسبوع"), el("ol", { "data-list": "week" }, l.map((v) => el("li", { "data-record": "visit:" + v.key, "data-moves": v.key }, el("button", { "data-opens": "visit:" + v.key }, el("b", v.name ?? "بلا اسم"), el("span", said(v.on)))))), el("p", el("button", { "data-takes": "door" }, "ورقة للباب"))); },
  visit(key) { const v = athena.get("visit", key); return el("section", { class: "one", "data-opened": true, "data-record": "visit:" + key }, el("h1", v.name ?? "بلا اسم"), el("p", said(v.on)), v.note && el("p", v.note),
    el("button", { "data-main": true, onclick: () => athena.put("visit", key, { on: "2027-01-13" }) }, "يأتي الأربعاء"),
    el("details", { id: "add" }, el("summary", "اكتب ملاحظة"), el("form", { onsubmit: (e) => { e.preventDefault(); athena.put("visit", key, { note: e.target.w.value }); } }, el("input", { name: "w", "aria-label": "ملاحظة" }), el("button", "حفظ")))); },
}, { home: "الأسبوع", visit: "زيارة" });
athena.papers({ door: () => ({ name: "ورقة الباب", as: "print", list: "week", body: el("div", el("h1", "زيارات هذا الأسبوع"), el("table", athena.shown("week").map((v) => el("tr", el("td", v.name ?? "بلا اسم"), el("td", said(v.on)))))) }) });
</script>`,
});

// What a reader called a false alarm: a record that is called like a phrase of the page, names put on a line of time by their
// distance from the left, and small marks beside words of full size. With what a careful page has: a sheet that closes both ways,
// a choice that is made already, a number that is the length of a list, a day before in words.
const workshop = piece({
  question: "What do I do in the workshop next?",
  kinds: [kind("job", "name", [["name", "words"], ["on", "day"], ["hours", "number"]])],
  figures: [{ key: "hours", label: "hours", says: "All hours together.", states: { known: "{n} hours", zero: "no hours" }, rule: { sum: "job", of: ["hours"] } }],
  lists: [{ key: "ahead", label: "jobs", kind: "job", where: [{ field: "on", within_days: 40 }], order: [{ by: "on" }] }],
  records: [["evening", "Evening in the workshop", 2, 3], ["frame", "Sand the frame", 9, 2], ["paint", "Paint the frame", 16, 4], ["wheels", "True the wheels", 30, 2]].map(([key, name, n, hours]) => row("job", key, { name, on: day(n), hours })),
  views: [], papers: [],
  html: `<style>main{display:grid;gap:22px;align-content:start}.time{position:relative;height:120px;border-block-end:1px solid var(--rule-2)}.time span{position:absolute;bottom:8px;font-size:15px;white-space:nowrap}.time small{position:absolute;top:0;left:0;font-size:13px}.time i{position:absolute;bottom:40px;font-size:13px;font-style:normal}.jobs{display:grid;gap:8px}.jobs li{display:flex;gap:16px}.jobs small{font-size:15px}
.sheet{position:fixed;inset:0;padding:80px;background:var(--panel-solid)}.pick{display:flex;gap:8px}</style><script>
const { el, draw } = athena, said = (d) => new Intl.DateTimeFormat(athena.language, { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(d + "T00:00Z"));
let all = true, sheet = null; const box = el("main"); document.body.append(box);
const shut = () => { sheet?.remove(); sheet = null; document.getElementById("how").focus(); };
addEventListener("keydown", (e) => { if (e.key === "Escape" && sheet) { e.preventDefault(); shut(); } });
const how = () => { sheet = el("div", { class: "sheet", role: "dialog", "aria-label": "How it is counted" }, el("h2", "How it is counted"), el("p", "All hours together."), el("button", { onclick: shut }, "Close")); document.body.append(sheet); sheet.querySelector("button").focus(); };
const show = () => { const jobs = athena.shown("ahead"), few = all ? jobs : jobs.slice(0, 2); draw(box, [el("h1", jobs.length ? "Next: " + (jobs[0].name ?? "a job") : "Nothing planned"), el("p", el("b", String(jobs.length)), " jobs, ", el("span", { "data-figure": "hours" }, athena.figure("hours").in_words)),
  el("div", { class: "time" }, el("small", "today"), jobs.slice(0, 3).map((j, i) => [el("i", { style: { left: 12 + i * 330 + "px" } }, (j.hours ?? 0) + " h"), el("span", { style: { left: 12 + i * 330 + "px" } }, j.on ? said(j.on) : "no day")])),
  el("div", { class: "pick", role: "group", "aria-label": "How many" }, el("button", { "data-key": "all", "aria-pressed": String(all), onclick: () => { all = true; show(); } }, "All of them"), el("button", { "data-key": "two", "aria-pressed": String(!all), onclick: () => { all = false; show(); } }, "The next two")),
  el("ul", { class: "jobs" }, few.map((j) => el("li", { "data-record": "job:" + j.key }, el("span", j.name ?? "a job"), el("small", j.on ? said(j.on) : "no day"), el("button", { onclick: () => athena.remove("job", j.key) }, "Done")))),
  el("p", el("button", { onclick: () => athena.put("job", "more-" + athena.list("job").length, { name: "Evening in the workshop", on: athena.today }) }, "Evening in the workshop"), " ", el("button", { id: "how", onclick: how }, "How is it counted?"))]); };
athena.on(show); show();
</script>`,
});
export const PIECES = { table, nearly, arabic, workshop };
