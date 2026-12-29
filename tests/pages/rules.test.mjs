// The rules a page stands on (src/athena/pages/frame/rules.js). Also: node --test tests/pages/rules.test.mjs
// The kept cases (cases/*.json) are projects of invented people, written by a model in a study and then lived with.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import "../../src/athena/pages/frame/rules.js";
const { beat, days, figures, losses, next, ofRow, passed, shown, stands, unsure, worded, idea } = globalThis.athenaRules;
const MON = "2027-01-11"; // a Monday
const F = { key: "often", type: "rhythm", last: "seen", next: "fixed", until: "end", paused: "away" };
const r = (often, more = {}) => ({ kind: "patient", key: "x", often, ...more });
const upTo = (x, to = "2027-01-24", today = MON) => days(F, x, today, to, today);

test("what a rhythm may say", () => {
  assert.deepEqual(beat("every day"), { days: 1 });
  assert.deepEqual(beat("Every 2 weeks"), { days: 14 });
  assert.deepEqual(beat("every month"), { months: 1 });
  assert.deepEqual([...beat("Mon, Thursday").on], ["mon", "thu"]);
  for (const bad of ["", "sometimes", "every 0 days", "mon and thu"]) assert.equal(beat(bad), null);
});
test("every day begins today, and goes on after the last day done", () => {
  assert.deepEqual(upTo(r("every day"), "2027-01-13"), ["2027-01-11", "2027-01-12", "2027-01-13"]);
  assert.deepEqual(upTo(r("every day", { seen: MON }), "2027-01-13"), ["2027-01-12", "2027-01-13"]);
});
test("two days of the week", () => {
  assert.deepEqual(upTo(r("mon thu")), ["2027-01-11", "2027-01-14", "2027-01-18", "2027-01-21"]);
  assert.deepEqual(upTo(r("mon thu", { seen: MON })), ["2027-01-14", "2027-01-18", "2027-01-21"]);
});
test("every fourteen days counts from the last one, and says nothing without a first day", () => {
  assert.equal(next(F, r("every 14 days", { seen: "2027-01-04" }), MON), "2027-01-18");
  assert.equal(next(F, r("every 14 days"), MON), undefined);
  assert.equal(next(F, r("every 14 days", { fixed: "2027-01-15" }), MON), "2027-01-15");
});
test("a day moved by hand stands before the rhythm, once", () => {
  assert.deepEqual(upTo(r("mon thu", { seen: MON, fixed: "2027-01-15" })), ["2027-01-15", "2027-01-18", "2027-01-21"]);
  assert.equal(next(F, r("every 14 days", { seen: "2027-01-15", fixed: "2027-01-15" }), MON), "2027-01-29"); // done: the hand's day is over
});
test("what was missed stands on today, once, however many times it was missed", () => {
  const x = r("every day", { seen: "2027-01-05" });
  assert.deepEqual(upTo(x, "2027-01-12"), ["2027-01-11", "2027-01-12"]);
  assert.equal(next(F, x, MON), "2027-01-06"); // since when it waits
});
test("what comes on days of the week and was never once noted stands on its own days only", () => {
  const told = { ...r("thu sat"), source: { day: "2027-01-01" } };
  assert.deepEqual(upTo(told, "2027-01-17"), ["2027-01-14", "2027-01-16"]); // a Monday: neither Thursday's nor Saturday's
  assert.deepEqual(upTo({ ...told, seen: "2027-01-07" }, "2027-01-15"), ["2027-01-11", "2027-01-14"]); // it is ticked: Saturday's was missed
  assert.deepEqual(upTo({ ...told, fixed: "2027-01-07" }, "2027-01-15"), ["2027-01-14"]); // where it began, a Thursday
  assert.deepEqual(upTo({ ...told, fixed: "2027-01-08" }, "2027-01-15"), ["2027-01-11", "2027-01-14"]); // moved to a Friday, and not noted
});
test("the one after a missed one counts from the day it can be done", () => {
  const x = r("every 14 days", { seen: "2026-12-20" }); // due on the third, not done
  assert.deepEqual(upTo(x, "2027-02-10"), ["2027-01-11", "2027-01-25", "2027-02-08"]);
  assert.equal(next(F, x, MON), "2027-01-03");
});
test("a month later is the same day, or the last there is", () => {
  assert.equal(next(F, r("every month", { seen: "2027-01-31" }), MON), "2027-02-28");
  assert.equal(next(F, r("every 3 months", { seen: "2026-11-30" }), MON), "2027-02-28");
});
test("a break and a last day", () => {
  assert.deepEqual(upTo(r("every day", { away: true })), []);
  assert.deepEqual(upTo(r("mon thu", { end: "2027-01-18" })), ["2027-01-11", "2027-01-14", "2027-01-18"]);
  assert.deepEqual(upTo(r("once", { fixed: "2027-01-20" })), ["2027-01-20"]);
});

const stand = {
  kinds: [
    { key: "village", title: "name", fields: [{ key: "name", type: "words" }, { key: "road", type: "number" }] },
    { key: "patient", title: "name", fields: [{ key: "name", type: "words" }, { key: "where", type: "link", kind: "village" }, { key: "at", type: "time" }, F, { key: "seen", type: "day" }, { key: "fixed", type: "day" }, { key: "end", type: "day" }, { key: "away", type: "yes_no" }] },
  ],
  lists: [
    { key: "round", kind: "patient", where: [{ field: "often", falls_on: "day" }], order: ["where.road", "at"] },
    { key: "waiting", kind: "patient", where: [{ field: "often", before: "today" }], order: [{ by: "often" }] },
  ],
  figures: [
    { key: "today", rule: { list: "round" } },
    { key: "week", rule: { falls: "patient.often", within_days: 7 } },
    { key: "late", rule: { list: "waiting" } },
    { key: "until", rule: { days_to: { own: "patient.often" } } },
    { key: "by_village", rule: { count: "patient", where: [{ field: "often", falls_on: "today" }], each: "where" } },
  ],
};
const people = [
  { kind: "village", key: "brod", name: "Brod", road: 2 }, { kind: "village", key: "horni", name: "Horni", road: 1 },
  { kind: "patient", key: "bh", name: "B.H.", where: "brod", at: "07:30", often: "every day", seen: "2027-01-10" },
  { kind: "patient", key: "js", name: "J.S.", where: "horni", often: "mon thu", seen: "2027-01-07" },
  { kind: "patient", key: "tc", name: "T.C.", where: "horni", at: "09:00", often: "every 14 days", seen: "2026-12-20" },
  { kind: "patient", key: "pv", name: "P.V.", where: "brod", often: "mon thu", away: true },
  { kind: "patient", key: "km", name: "K.M.", where: "horni", often: "every 2 days" },
];
const all = figures(stand, people, MON), value = (id) => all.get(id).value;

test("one list for a day, wherever it is shown: by road, then by the hour, what has none after", () => {
  assert.deepEqual(shown(stand, people, MON, "round").map((x) => x.name), ["T.C.", "J.S.", "B.H."]);
  assert.deepEqual(shown(stand, people, MON, "round", "2027-01-14").map((x) => x.name), ["J.S.", "B.H."]);
  assert.equal(value("today"), 3);
});
test("figures over a rhythm", () => {
  assert.equal(value("week"), 7 + 2 + 1); // every day, twice, once
  assert.equal(all.get("week").missing, 1); // nobody knows when K.M. comes first
  assert.deepEqual([value("until:tc"), value("until:js"), all.get("until:km").value], [-8, 0, undefined]);
  assert.deepEqual([value("by_village:horni"), value("by_village:brod")], [2, 1]);
  assert.equal(value("late"), 1); // T.C., since the third of January
});
test("a day that hangs on another day moves with it", () => {
  const k = { values: [{ key: "op", type: "day" }, { key: "weeks", type: "number" }], kinds: [{ key: "visit", title: "day", fields: [{ key: "day", type: "day" }] }], figures: [
    { key: "crutches", rule: { later: { value: "op" }, by: 6, unit: "weeks" } }, { key: "check", rule: { later: { value: "op" }, by: 3, unit: "months" } }, { key: "to_go", rule: { days_to: "crutches" } },
    { key: "no_car", rule: { count: "visit", where: [{ field: "day", before: { figure: "crutches" } }] } }, { key: "asked", rule: { later: { value: "op" }, by: { value: "weeks" }, unit: "weeks" } }, { key: "none", rule: { later: { value: "gone" }, by: 1 } },
  ] };
  const at = (op) => figures(k, [{ kind: "value", key: "op", value: op }, { kind: "visit", key: "a", day: "2027-04-19" }, { kind: "visit", key: "b", day: "2027-04-22" }], MON);
  const a = at("2027-03-09"), b = at("2027-03-16");
  assert.deepEqual([a.get("crutches").value, a.get("check").value, a.get("to_go").value, a.get("no_car").value], ["2027-04-20", "2027-06-09", 99, 1]);
  assert.deepEqual([b.get("crutches").value, b.get("check").value, b.get("no_car").value], ["2027-04-27", "2027-06-16", 2]);
  assert.equal(a.get("asked").why, "not told yet");
  assert.match(a.get("none").error, /no value "gone"/);
});
test("the last seven days have today in them, so the first entry counts at once", () => {
  const k = { kinds: [{ key: "walk", title: "day", fields: [{ key: "day", type: "day" }] }], figures: [{ key: "n", rule: { count: "walk", where: [{ field: "day", within_days: -7 }] } }] };
  const walks = ["2027-01-11", "2027-01-05", "2027-01-04", "2027-01-12"].map((day, i) => ({ kind: "walk", key: String(i), day }));
  assert.equal(figures(k, walks, MON).get("n").value, 2);
});
test("no figure has an error, and a rhythm that says nothing is refused", () => {
  assert.deepEqual([...all.values()].filter((f) => f.error), []);
  assert.deepEqual(losses(stand, [...people, { kind: "patient", key: "z", name: "Z", often: "now and then" }]).map((x) => x.of), ["patient:z"]);
  assert.match(figures({ ...stand, lists: [], figures: [{ key: "a", rule: { list: "none" } }] }, people, MON).get("a").error, /no list/);
});

// ---- a total that was told, and what came since ----
const house = {
  values: [{ key: "joined", type: "number" }, { key: "open", type: "number" }, { key: "collected", type: "money" }],
  kinds: [
    { key: "flat", title: "name", fields: [{ key: "name", type: "words" }, { key: "state", type: "choice", choices: ["joined", "no", "not reached"] }, { key: "paid", type: "money" }] },
    { key: "payment", title: "what", fields: [{ key: "what", type: "words" }, { key: "amount", type: "money" }, { key: "on", type: "day" }] },
  ],
  figures: [
    { key: "joined", rule: { told: "joined", since: { count: "flat", where: [{ field: "state", is: "joined" }] } } },
    { key: "open", rule: { told: "open", since: { count: "flat", where: [{ field: "state", is: "not reached" }] } } },
    { key: "by_flat", rule: { told: "collected", since: { sum: "flat", of: ["paid"] } } },
    { key: "by_day", rule: { told: "collected", since: { sum: "payment", of: ["amount"], on: "on" } } },
    { key: "short", rule: { minus: [2400, "by_flat"] } },
  ],
};
const told = (key, value, day) => ({ kind: "value", key, value, source: { from: "you", day } });
const totals = [told("joined", 37, MON), told("open", 14, MON), told("collected", 1150, MON)];
const flat = (key, now, was = []) => ({ kind: "flat", key, name: key, ...now, was, source: { from: "you", day: "2027-01-24" } });
const worth = (records, id) => figures(house, [...totals, ...records], "2027-01-25").get(id);

test("a told total stands until something changes, and one that is only named was in it already", () => {
  assert.equal(worth([], "joined").value, 37);
  assert.equal(worth([flat("7", { state: "joined", paid: 40 })], "joined").value, 37);
  assert.equal(worth([flat("7", { state: "joined", paid: 40 })], "by_flat").value, 1150);
});
test("what has changed since moves every total it was part of", () => {
  const x = flat("21", { state: "joined", paid: 40 }, [{ day: "2027-01-12", fields: { name: "21", state: "not reached" } }]);
  assert.deepEqual(["joined", "open", "by_flat", "short"].map((k) => worth([x], k).value), [38, 13, 1190, 1210]);
  assert.deepEqual([worth([x], "joined").told, worth([x], "joined").since, worth([x], "joined").day], [37, 1, MON]);
  assert.deepEqual(worth([x], "joined").records, ["value:joined", "flat:21"]);
});
test("a total told again counts from its new day", () => {
  const x = flat("21", { state: "joined" }, [{ day: MON, fields: { state: "not reached" } }]), again = [told("joined", 40, "2027-01-24"), totals[1], totals[2]];
  assert.equal(figures(house, [...again, x], "2027-01-25").get("joined").value, 40); // it changed on that very day: the total has it
  assert.equal(figures(house, [...again, { ...x, source: { from: "you", day: "2027-01-25" } }], "2027-01-25").get("joined").value, 41);
  const y = flat("21", { state: "joined" }, [{ day: MON, fields: { state: "not reached" } }, { day: "2027-01-20", fields: { state: "joined" } }]);
  assert.equal(figures(house, [...again, y], "2027-01-25").get("joined").value, 40);
});
test("a state nobody had known before is only named, an amount nobody had noted before is new", () => {
  const x = flat("8", { state: "joined", paid: 40 }, [{ day: MON, fields: { name: "8" } }]);
  assert.equal(worth([x], "joined").value, 37);
  assert.equal(worth([x], "by_flat").value, 1190);
});
test("what happens on a day counts after the day of the total", () => {
  const p = (key, amount, on) => ({ kind: "payment", key, what: key, amount, on });
  assert.equal(worth([p("a", 40, MON), p("b", 40, "2027-01-13"), p("c", undefined, "2027-01-14")], "by_day").value, 1190);
  assert.equal(worth([p("c", undefined, "2027-01-14")], "by_day").missing, 1);
});
test("what is noted later on the day the total was told counts on top of it", () => {
  const by = (turn, r) => ({ ...r, source: { from: "you, by hand", day: MON, turn } }), p = (key, turn) => by(turn, { kind: "payment", key, what: key, amount: 40, on: MON });
  const now = (records, id, all = totals) => figures(house, [...all, ...records], MON).get(id).value;
  assert.equal(now([p("a", 1), p("b", 2)], "by_day"), 1230);
  assert.equal(now([p("a", 0)], "by_day"), 1150); // it was there when the total was told
  // one of those not reached gets a name and says yes, in one press
  const x = by(1, { kind: "flat", key: "12", name: "12", state: "joined", was: [{ day: MON, fields: { state: "not reached" } }] });
  assert.deepEqual([now([x], "joined"), now([x], "open")], [38, 13]);
  // changed twice: only where it stands now counts
  const y = by(3, { ...x, state: "not reached", was: [{ day: MON, fields: { state: "not reached" } }, { day: MON, turn: 1, fields: { name: "12", state: "joined" } }] });
  assert.deepEqual([now([y], "joined"), now([y], "open")], [37, 14]);
  // the total is told again after it: it has that flat already
  const again = [by(2, told("joined", 41, MON)), totals[1], totals[2]];
  assert.equal(now([x], "joined", again), 41);
  // only named, with nothing said of how it was counted: nothing moves
  assert.equal(now([by(1, { kind: "flat", key: "13", name: "13", state: "joined" })], "joined"), 37);
});
test("a told total counts the same whatever a field is called, `day` and `turn` too", () => {
  const total = (field, more = {}) => {
    const fields = [{ key: "who", type: "words" }, { key: field, type: field === "turn" ? "number" : "day" }, { key: "said", type: "choice", choices: ["open", "yes"] }];
    const own = { kinds: [{ key: "shift", title: "who", fields }], values: [{ key: "yes", type: "number" }], figures: [{ key: "n", rule: { told: "yes", since: { count: "shift", where: [{ field: "said", is: "yes" }] } } }] };
    const held = field === "turn" ? 9 : "2027-01-22", as = (day, said) => ({ day, turn: 0, fields: { who: "a", said, [field]: held } });
    const a = { kind: "shift", key: "a", who: "a", [field]: held, said: "yes", source: { day: "2027-01-12", turn: 3 }, was: [as("2027-01-10", "open"), as(MON, "yes")], ...more };
    return figures(own, [{ kind: "value", key: "yes", value: 5, source: { day: MON, turn: 1 } }, a], "2027-01-13").get("n").value;
  };
  assert.deepEqual(["on", "day", "turn"].map((f) => total(f)), [5, 5, 5]); // the yes was in the total already
  assert.deepEqual(["on", "day", "turn"].map((f) => total(f, { said: "open" })), [4, 4, 4]);
});
test("a told total nobody has told is not known", () => {
  assert.equal(figures(house, [], MON).get("joined").why, "not told yet");
});

// ---- the days nobody has ----
const help = {
  values: [],
  kinds: [
    { key: "visit", title: "who", fields: [{ key: "who", type: "words" }, { key: "often", type: "rhythm", last: "done", paused: "away" }, { key: "done", type: "day" }, { key: "away", type: "yes_no" }] },
    { key: "turn", title: "day", fields: [{ key: "day", type: "day" }, { key: "who", type: "words" }, { key: "yes", type: "yes_no" }] },
  ],
  figures: [{ key: "open", rule: { list: "fridays" } }, { key: "until", rule: { days_to: { first: "fridays" } } }, { key: "bare", rule: { list: "nobody" } }],
  lists: [
    { key: "fridays", label: "Fridays nobody said yes to", days: "fri", within_days: 28, unless: [{ on: "turn.day", where: [{ field: "yes", is: true }] }] },
    { key: "nobody", label: "days without anybody", days: "every day", within_days: 7, unless: [{ on: "visit.often" }, { on: "turn.day", where: [{ field: "yes", is: true }] }] },
  ],
};
const v = (key, often, more = {}) => ({ kind: "visit", key, who: key, often, ...more }), f = (day, yes) => ({ kind: "turn", key: day, day, who: "me", yes });
test("a Friday with no record at all is open, like one without a yes", () => {
  const at = (records, today) => shown(help, records, today, "fridays");
  assert.deepEqual(at([], MON), ["2027-01-15", "2027-01-22", "2027-01-29", "2027-02-05"]);
  assert.deepEqual(at([f("2027-01-15", true), f("2027-01-22", false)], MON), ["2027-01-22", "2027-01-29", "2027-02-05"]);
  assert.deepEqual(at([f("2027-01-15", false)], "2027-01-15")[0], "2027-01-15"); // today counts as long as it is today
  const g = figures(help, [f("2027-01-15", true)], MON);
  assert.deepEqual([g.get("open").value, g.get("until").value], [3, 11]);
  assert.equal(figures(help, ["2027-01-15", "2027-01-22", "2027-01-29", "2027-02-05"].map((d) => f(d, true)), MON).get("until").why, "there is none");
});
test("a rhythm holds its own days, also when nobody ticked it", () => {
  const all = [v("ines", "mon wed"), v("me", "tue thu"), v("paul", "sun")];
  assert.deepEqual(shown(help, all, MON, "nobody"), ["2027-01-15", "2027-01-16"]);
  // on Friday nothing of the week was ticked: what was missed does not fill the day
  assert.deepEqual(shown(help, all, "2027-01-15", "nobody"), ["2027-01-15", "2027-01-16"]);
  // done this morning: today is held; somebody away holds nothing
  assert.deepEqual(shown(help, [v("ines", "mon wed", { done: MON }), v("me", "tue thu", { away: true })], MON, "nobody"), ["2027-01-12", "2027-01-14", "2027-01-15", "2027-01-16", "2027-01-17"]);
});
test("a list of days that cannot be read says why", () => {
  const why = (l) => figures({ ...help, lists: [{ key: "x", ...l }], figures: [{ key: "n", rule: { list: "x" } }] }, [], MON).get("n").error;
  assert.match(why({ days: "every 2 weeks", unless: [] }), /no days of the week/);
  assert.match(why({ days: "fri" }), /unless/);
  assert.match(why({ days: "fri", unless: [{ on: "turn.date" }] }), /no field "date"/);
});

// ---- how something that comes again stands ----
const at = (x, today = MON) => stands(F, x, today);
const V = { key: "often", type: "rhythm", next: "fixed" }; // a visit nobody ticks
test("late says since when and how often, and today is not late", () => {
  assert.deepEqual(at(r("sun", { seen: "2026-12-27" })), { state: "late", since: "2027-01-03", missed: 2 }); // the third and the tenth
  assert.deepEqual(at(r("every 2 days", { seen: "2027-01-07" })), { state: "late", since: "2027-01-09", missed: 1 });
  assert.deepEqual(at(r("every day", { seen: "2027-01-07" })), { state: "late", since: "2027-01-08", missed: 3 });
  assert.deepEqual(at(r("every month", { seen: "2026-10-31" })), { state: "late", since: "2026-11-30", missed: 2 });
  assert.deepEqual(at(r("mon thu", { seen: "2027-01-07" })), { state: "today", day: MON });
  assert.deepEqual(at(r("mon thu", { seen: MON })), { state: "coming", day: "2027-01-14", on: MON });
});
test("a day set by hand takes the place of the one that was next, this once", () => {
  const mon = (more) => r("mon", more), on = (x, today, to = "2027-01-26") => days(F, x, today, to, today);
  // later: the visit of Monday comes on Tuesday
  assert.deepEqual(at(mon({ seen: "2027-01-04", fixed: "2027-01-12" })), { state: "moved", day: "2027-01-12", instead: MON });
  assert.deepEqual(on(mon({ seen: "2027-01-04", fixed: "2027-01-12" }), MON), ["2027-01-12", "2027-01-18", "2027-01-25"]);
  // earlier: it comes on Sunday, and Monday is free, before and after it was done
  assert.deepEqual(on(mon({ seen: "2027-01-04", fixed: "2027-01-10" }), "2027-01-09"), ["2027-01-10", "2027-01-18", "2027-01-25"]);
  assert.deepEqual(on(mon({ seen: "2027-01-10", fixed: "2027-01-10", was: [{ day: "2027-01-09", fields: { seen: "2027-01-04" } }] }), "2027-01-10"), ["2027-01-18", "2027-01-25"]);
  // twice a week: only the one that was next moves
  assert.deepEqual(on(r("mon thu", { seen: MON, fixed: "2027-01-13" }), MON, "2027-01-19"), ["2027-01-13", "2027-01-18"]);
  assert.deepEqual(on(r("mon thu", { seen: "2027-01-07", fixed: "2027-01-13" }), MON, "2027-01-19"), ["2027-01-13", "2027-01-14", "2027-01-18"]);
});
test("where nothing is ticked a day set by hand is over when it is past", () => {
  const x = { kind: "visit", key: "i", often: "mon", fixed: "2027-01-12", source: { from: "you", day: "2027-01-10" } };
  assert.deepEqual(stands(V, x, MON), { state: "moved", day: "2027-01-12", instead: MON });
  assert.deepEqual(stands(V, x, "2027-01-13"), { state: "coming", day: "2027-01-18" });
});
test("a thing for one day: with or without the word, done early is done", () => {
  for (const often of ["once", undefined]) {
    assert.deepEqual(at(r(often, { fixed: "2027-01-14" })), { state: "coming", day: "2027-01-14" });
    assert.deepEqual(at(r(often, { fixed: "2027-01-08" })), { state: "late", since: "2027-01-08", missed: 1 });
    assert.deepEqual(at(r(often, { fixed: "2027-01-14", seen: "2027-01-10" })), { state: "done", on: "2027-01-10" });
  }
  assert.deepEqual(at(r(undefined)), { state: "open" });
});
test("away, over, and nobody knows when", () => {
  assert.deepEqual(at(r("every day", { away: "yes", seen: "2027-01-02" })), { state: "away" });
  assert.deepEqual(at(r("mon", { seen: "2027-01-04", end: "2027-01-08" })), { state: "over", day: "2027-01-08" });
  assert.deepEqual(at(r("every 14 days")), { state: "open" });
});
test("what falls on a day nobody has", () => {
  const more = { ...help, kinds: [...help.kinds, { key: "job", title: "what", fields: [{ key: "what", type: "words" }, { key: "often", type: "rhythm", last: "done", next: "set" }, { key: "done", type: "day" }, { key: "set", type: "day" }, { key: "by", type: "day" }] }], lists: [...help.lists, { key: "alone", label: "jobs on such a day", kind: "job", where: [{ any: [{ field: "often", on: "nobody" }, { field: "by", on: "nobody" }] }] }], figures: [{ key: "n", rule: { list: "alone" } }] };
  const all = [v("ines", "mon wed"), v("me", "tue thu"), v("paul", "sun")], job = (key, x) => ({ kind: "job", key, what: key, ...x }); // free: Friday the 15th, Saturday the 16th
  const l = shown(more, [...all, job("wood", { often: "every 2 days", done: "2027-01-10" }), job("tablets", { often: "sun" }), job("letter", { by: "2027-01-15" }), job("ask", { set: "2027-01-16" }), job("later", { by: "2027-01-20" })], MON, "alone");
  assert.deepEqual(l.map((x) => x.key), ["wood", "letter", "ask"]); // wood: Tuesday, Thursday, Saturday
  const wrong = { ...more, lists: [...more.lists, { key: "x", label: "x", kind: "job", where: [{ field: "often", on: "alone" }] }], figures: [{ key: "n", rule: { list: "x" } }] };
  assert.match(figures(wrong, [job("tablets", { often: "sun" })], MON).get("n").error, /"alone" is no list of days/);
});
test("what could be noted and never was counts from the day after it was told", () => {
  const told = (often, day, more = {}) => ({ ...r(often, more), source: { from: "you, in the first talk", day } });
  assert.deepEqual(at(told("sun", "2026-12-28")), { state: "late", since: "2027-01-03", missed: 2 });
  assert.deepEqual(at(told("mon", MON)), { state: "today", day: MON }); // told on a Monday: today, and not late tomorrow
  assert.deepEqual(at(told("mon", MON), "2027-01-12"), { state: "coming", day: "2027-01-18" });
  assert.deepEqual(at(told("every day", "2027-01-08")), { state: "late", since: "2027-01-09", missed: 2 });
  // changed since: it was still told on its first day
  assert.deepEqual(at({ ...told("sun", "2027-01-10"), was: [{ day: "2026-12-28", fields: { often: "sun" } }] }), { state: "late", since: "2027-01-03", missed: 2 });
  // a visit nobody ticks is never late
  assert.deepEqual(stands(V, { kind: "visit", key: "i", often: "sun", source: { from: "you", day: "2026-12-28" } }, MON), { state: "coming", day: "2027-01-17" });
});

// --- since it moved here -------------------------------------------------------------------------------------------

test("a passed day is asked about once, and never of what comes again", () => {
  const fields = [{ key: "name", type: "words" }, { key: "on", type: "day" }, { key: "fired", type: "yes_no" }];
  const own = { kinds: [{ key: "pot", title: "name", fields, passed: { day: "on", asks: "Was {title} fired?", field: "fired" } }] };
  const pot = (key, more) => ({ kind: "pot", key, name: key, ...more });
  const list = [pot("past", { on: "2027-01-10" }), pot("today", { on: MON }), pot("ahead", { on: "2027-01-12" }), pot("no-day", {}), pot("answered", { on: "2027-01-10", fired: false }), pot("asked", { on: "2027-01-08", asked: "2027-01-09" }), pot("moved-since", { on: "2027-01-10", asked: "2027-01-05" })];
  assert.deepEqual(passed(own, list, MON), ["pot:past", "pot:moved-since"]);
  const start = { kinds: [{ ...own.kinds[0], fields: [...fields.slice(0, 2), { key: "fired", type: "choice", choices: ["not yet", "yes"], start: "not yet" }] }] };
  assert.deepEqual(passed(start, [pot("a", { on: "2027-01-10", fired: "not yet" }), pot("b", { on: "2027-01-10", fired: "yes" })], MON), ["pot:a"]);
  const again = { kinds: [{ ...own.kinds[0], fields: [...fields, F] }] };
  assert.deepEqual(passed(again, list, MON), []);
});
test("a row of the wire is read by the day of its last change, not by where it came from first", () => {
  const row = { kind: "exam", key: "law", fields: { left: 60 }, guessed: ["left"], source: { origin: "file", day: "2027-01-04" }, changed: MON, turn: 7, was: [{ day: "2027-01-04", turn: 1, fields: { left: 80 } }] };
  assert.deepEqual(ofRow(row), { kind: "exam", key: "law", left: 60, assumed: true, source: { from: "file", day: MON, turn: 7, hers: ["left"] }, was: [{ day: "2027-01-04", turn: 1, fields: { left: 80 } }] });
  assert.equal(ofRow({ kind: "value", key: "rate", fields: { value: 20 }, source: { origin: "you", day: MON }, changed: MON, turn: 1 }).value, 20);
});
test("a day that only she had in mind goes by, and nothing was missed", () => {
  const row = (key, fields, more = {}) => ofRow({ kind: "task", key, fields: { name: key, due: "2027-01-08", ...fields }, guessed: ["due"], source: { origin: "model", day: "2027-01-04" }, sources: { name: { origin: "person", day: "2027-01-04" } }, changed: "2027-01-04", turn: 1, ...more });
  const theirs = { guessed: [] };
  const done = { sources: { name: { origin: "person", day: "2027-01-04" }, done: { origin: "person", day: "2027-01-06" } }, changed: "2027-01-06", was: [{ day: "2027-01-04", turn: 1, fields: { name: "ticked", due: "2027-01-08", done: false } }] };
  const all = [row("idea", {}), row("said", {}, theirs), row("ticked", { done: true }, done), row("noted", {}, { changed: "2027-01-09" }), row("ahead", { due: "2027-01-12" })];
  assert.deepEqual(all.filter((r) => idea(r, "due")).map((r) => r.key), ["idea", "ahead"]);
  const where = (...w) => [{ key: "x", kind: "task", where: w, order: ["due", "name"] }], day = { type: "day" }, words = { type: "words" };
  const own = (lists) => ({ kinds: [{ key: "task", title: "name", fields: [{ key: "name", ...words }, { key: "due", ...day }, { key: "done", type: "yes_no" }], passed: { day: "due", asks: "Is {title} done?", field: "done" } }], lists, values: [], figures: [{ key: "week", rule: { count: "task", where: [{ field: "due", within_days: -7 }] } }, { key: "late", rule: { count: "task", where: [{ field: "due", before: "today" }] } }, { key: "first", rule: { pick: "least", of: "due", from: "task" } }] });
  const on = (...w) => shown(own(where(...w)), all, MON, "x").map((r) => r.key);
  assert.deepEqual(on({ field: "due", before: "today" }), ["noted", "said", "ticked"]);
  assert.deepEqual(on({ field: "due", before: "day" }), ["noted", "said", "ticked"]);
  // beside what looks ahead it says "by now", not "missed": nothing leaves such a list overnight
  assert.deepEqual(on({ any: [{ field: "due", before: "today" }, { field: "due", within_days: 7 }] }), ["idea", "noted", "said", "ticked", "ahead"]);
  assert.deepEqual(on({ any: [{ field: "due", before: "today" }, { field: "name", is: "ahead" }] }), ["noted", "said", "ticked", "ahead"]);
  assert.deepEqual(on(), ["idea", "noted", "said", "ticked", "ahead"]); // the order goes by the day all the same
  const n = figures(own([]), all, MON);
  assert.deepEqual([n.get("week").value, n.get("late").value, n.get("first").value], [4, 3, "2027-01-08"]);
  assert.deepEqual(passed(own([]), all, MON), ["task:said"]);
});
test("a rhythm that was told where it begins counts from there until a turn is noted", () => {
  const B = { ...F, begins: "first" }, from = { from: "person", day: "2027-01-05" }, at = (often, first, more = {}, f = B) => { const x = { ...r(often, { first, ...more }), source: more.source ?? from }; const s = stands(f, x, MON); return [s.state, s.day ?? s.since, days(f, x, MON, "2027-01-31", MON)]; };
  assert.deepEqual(at("every 2 weeks", "2027-01-13"), ["coming", "2027-01-13", ["2027-01-13", "2027-01-27"]]);
  assert.deepEqual(at("every 2 weeks", "2027-01-08"), ["late", "2027-01-08", [MON, "2027-01-25"]]);
  assert.deepEqual(at("every 2 weeks", "2026-12-01"), ["coming", "2027-01-12", ["2027-01-12", "2027-01-26"]]); // what lay before it was told is not late
  assert.deepEqual(at("every month", "2026-10-31"), ["coming", "2027-01-31", ["2027-01-31"]]);
  assert.deepEqual(at("mon thu", "2027-01-20"), ["coming", "2027-01-21", ["2027-01-21", "2027-01-25", "2027-01-28"]]);
  assert.deepEqual(at("every day", "2027-01-29"), ["coming", "2027-01-29", ["2027-01-29", "2027-01-30", "2027-01-31"]]);
  assert.deepEqual(at("every 2 weeks", "2027-01-13", { seen: "2027-01-09" }), ["coming", "2027-01-23", ["2027-01-23"]]); // one is noted: it counts from that
  assert.deepEqual(at("every 2 weeks", "2027-01-13", { fixed: "2027-01-15" }), ["coming", "2027-01-15", ["2027-01-15", "2027-01-29"]]);
  assert.deepEqual(at("every 2 weeks", "2027-01-08", {}, { key: "often", type: "rhythm", begins: "first" }), ["coming", "2027-01-22", ["2027-01-22"]]); // nobody can note it: a turn passes
  assert.deepEqual(at("every 2 weeks", "2027-01-08", { source: { ...from, hers: ["first"] } }), ["coming", "2027-01-22", ["2027-01-22"]]); // a first day she only had in mind is never late
  assert.deepEqual(at("every 2 weeks", undefined), ["open", undefined, []]);
});
test("a turn of a rhythm she drafted is over when it is past, and a thing for one day has no day any more", () => {
  const hers = (more) => ({ ...r(more.often, more), source: { from: "model", day: "2027-01-01", hers: Object.keys(more) } });
  const at = (r) => [stands(F, r, MON), days(F, r, MON, "2027-01-24", MON)];
  assert.deepEqual(at(hers({ often: "every 5 days", seen: "2027-01-01" })), [{ state: "today", day: MON }, [MON, "2027-01-16", "2027-01-21"]]);
  assert.deepEqual(at(hers({ often: "every 4 days", seen: "2027-01-01" })), [{ state: "coming", day: "2027-01-13" }, ["2027-01-13", "2027-01-17", "2027-01-21"]]);
  assert.deepEqual(at(hers({ often: "tue fri", seen: "2027-01-01" }))[0], { state: "coming", day: "2027-01-12" });
  assert.deepEqual(at(hers({ often: "once", fixed: "2027-01-08" })), [{ state: "open", idea: "2027-01-08" }, [MON]]);
});
test("what leans on a value nobody has told is not known, and never none", () => {
  const own = { kinds: [{ key: "job", title: "what", fields: [{ key: "what", type: "words" }, { key: "hours", type: "number" }, { key: "due", type: "day" }] }], values: [{ key: "most", label: "Most hours", type: "number" }, { key: "end", label: "The end", type: "day" }],
    lists: [{ key: "long", kind: "job", where: [{ field: "hours", over: { value: "most" } }] }],
    figures: [["over", { count: "job", where: [{ field: "hours", over: { value: "most" } }] }], ["late", { count: "job", where: [{ any: [{ field: "due", after: { value: "end" } }] }] }], ["left", { minus: [5, "over"] }], ["all", { count: "job" }]].map(([key, rule]) => ({ key, rule })) };
  const jobs = [{ kind: "job", key: "a", what: "A", hours: 5, due: "2027-02-01" }], told = (key, value) => ({ kind: "value", key, value }), said = (more) => { const f = figures(own, [...jobs, ...more], MON); return ["over", "late", "left", "all"].map((k) => f.get(k).value); };
  assert.deepEqual(said([]), [undefined, undefined, undefined, 1]);
  assert.deepEqual(said([told("most", "")]), [undefined, undefined, undefined, 1]);
  assert.deepEqual(said([told("most", 0), told("end", "2027-01-31")]), [1, 1, 4, 1]); // nought that was told is a limit
  assert.equal(figures(own, jobs, MON).get("late").why, "The end is not told yet");
  assert.deepEqual([shown(own, jobs, MON, "long"), unsure(own, jobs, MON, "long"), unsure(own, [...jobs, told("most", 4)], MON, "long")], [[], "Most hours is not told yet", undefined]);
});
test("a rule that cannot be read is found before there is a record, and says why", () => {
  const why = (rule, more = {}) => figures({ ...help, ...more, figures: [{ key: "n", rule }] }, [], MON).get("n").error;
  const where = (w) => why({ count: "turn", where: [w] });
  assert.match(where({ field: "says", is: true }), /no field "says"/);
  assert.match(where({ field: "day", over: { value: "limit" } }), /no value "limit"/);
  assert.match(where({ field: "day", over: "many" }), /"over" takes a number/);
  assert.match(where({ field: "day", before: "soon" }), /"before" takes a day/);
  assert.match(where({ field: "day", before: { value: "end" } }), /no value "end"/);
  assert.match(where({ field: "yes" }), /unknown condition/);
  assert.match(where({ any: [{ field: "who", falls_on: "today" }] }), /"who" is no rhythm/);
  assert.match(why({ plus: [] }), /takes a list of figures/);
  assert.match(why({ count: "turn", where: { field: "yes", is: true } }), /a list of conditions/);
  assert.equal(why("open"), "it cannot be read"); // in no words of the browser's
});
test("a link that leads nowhere takes one record off a list, not the list off the page", () => {
  const own = { kinds: [{ key: "place", title: "name", fields: [{ key: "name", type: "words" }, { key: "often", type: "rhythm" }] }, { key: "turn", title: "who", fields: [{ key: "who", type: "words" }, { key: "place", type: "link", kind: "place" }] }], figures: [{ key: "n", rule: { count: "turn", where: [{ field: "place.often", falls_on: "today" }] } }] };
  const n = figures(own, [{ kind: "place", key: "a", name: "A", often: "mon" }, { kind: "turn", key: "1", who: "me", place: "a" }, { kind: "turn", key: "2", who: "you" }], MON).get("n");
  assert.deepEqual([n.value, n.error], [1, undefined]);
});
test("a day moved too far, and a day there is not, are not known", () => {
  const own = { kinds: [{ key: "op", title: "on", fields: [{ key: "on", type: "day" }] }], values: [{ key: "on", type: "day" }], figures: [{ key: "far", rule: { later: { value: "on" }, by: 900000, unit: "weeks" } }, { key: "to_go", rule: { days_to: { value: "on" } } }] };
  const at = (value) => figures(own, [{ kind: "value", key: "on", value }], MON);
  assert.deepEqual([at(MON).get("far").value, at(MON).get("far").why], [undefined, "no day yet"]);
  assert.equal(at("2027-13-01").get("to_go").why, "no day yet");
  for (const on of ["2027-02-30", "2027-13-01", "0202-01-11"]) assert.deepEqual(losses(own, [{ kind: "op", key: "a", on }]).map((x) => x.field), ["on"]);
});
test("somebody who is not away and has no day is not known, also when the page wrote no", () => {
  const km = { ...people.at(-1), away: "no" };
  assert.equal(figures(stand, [km], MON).get("week").missing, 1);
});
test("a figure says what each of its records brings, unless one of them says nothing", () => {
  const p = (key, amount) => ({ kind: "payment", key, what: key, amount, on: "2027-01-13" }), sum = { ...house, figures: [{ key: "all", rule: { sum: "payment", of: ["amount"] } }, house.figures[3]] };
  const all = figures(sum, [...totals, p("a", 18), p("b", 12.5)], MON);
  assert.deepEqual([all.get("all").parts, all.get("by_day").parts, all.get("by_day").records], [[18, 12.5], [1150, 18, 12.5], ["value:collected", "payment:a", "payment:b"]]);
  assert.equal(figures(sum, [p("a", 18), p("b")], MON).get("all").parts, undefined);
});
test("the sentence for what a figure is now, and no minus in it", () => {
  const s = { known: "Room for {n} more", zero: "It is full", under: "{n} too many", unknown: "Nobody knows yet" };
  assert.deepEqual([3, 0, -1, undefined].map((v) => worded(s, v)), [{ words: s.known, n: 3 }, { words: s.zero, n: 0 }, { words: s.under, n: 1 }, { words: s.unknown }]);
  assert.deepEqual(worded({ known: s.known }, 0), { words: s.known, n: 0 });
  assert.equal(worded(undefined, 3), undefined);
});
test("the day it was asked about is no field of a record", () => {
  assert.deepEqual(losses({ kinds: [{ key: "pot", title: "name", fields: [{ key: "name", type: "words" }] }] }, [{ kind: "pot", key: "a", name: "A", asked: MON }]), []);
});
const CASES = new URL("cases/", import.meta.url);
for (const file of readdirSync(CASES).filter((f) => f.endsWith(".json"))) {
  test(`the kept case ${file} can be worked out whole`, () => {
    const c = JSON.parse(readFileSync(new URL(file, CASES), "utf8"));
    assert.deepEqual([...figures(c.stand, c.records, c.today).values()].filter((x) => x.error).map((x) => `${x.id}: ${x.error}`), []);
    assert.deepEqual(losses(c.stand, c.records), []);
    for (const l of c.stand.lists ?? []) assert.ok(Array.isArray(shown(c.stand, c.records, c.today, l.key)), l.key);
  });
}
