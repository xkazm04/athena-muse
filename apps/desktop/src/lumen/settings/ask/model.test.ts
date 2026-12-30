// @vitest-environment node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { settingsAsk as ar } from "../../locale/ar.settings.ask";
import { settingsAsk as en } from "../../locale/en.settings.ask";
import { find, indexOf, meant, nearly, plain } from "./find";
import { LATELY_MAX, LATELY_MS, noticed, type Kept } from "./lately";
import { type Control, GROUPS, needing, PLACE, placeOf, pressed, shelvesOf, stepOf, TOPICS, typed, unusual } from "./model";

const python = readFileSync(fileURLToPath(new URL("../../../../../../src/athena/usage/params.py", import.meta.url)), "utf8");
/** Every key the daemon's catalogue writes out itself. */
const KEYS = [...python.matchAll(/\bParam\(\s*"([a-z_.]+)"/g)].map((m) => m[1]!);

const control = (id: string, more: Partial<Control> = {}): Control => ({
  id,
  group: "mind",
  topic: "own",
  item: null,
  title: id,
  words: "",
  value: "On",
  raw: "true",
  way: { kind: "flag", on: true, set: async () => undefined },
  ...more,
});

describe("the place of a setting", () => {
  it("is known for every setting of the daemon's catalogue, and names none that is gone", () => {
    expect(KEYS.length).toBeGreaterThan(80);
    expect(KEYS.filter((k) => !PLACE.has(k))).toEqual([]);
    const prefixes = ["watch.", "budget_usd."];
    expect([...PLACE.keys()].filter((k) => !KEYS.includes(k) && !prefixes.some((p) => k.startsWith(p)))).toEqual([]);
  });

  it("has words in both languages, and every topic and group has a name", () => {
    const wanted = [...[...PLACE.keys()].map((k) => `s.${k}`), ...GROUPS.flatMap((g) => [`g.${g}`, ...TOPICS[g].map((x) => (x === "own" ? `tp.own.${g}` : `tp.${x}`))])];
    for (const words of [en, ar]) expect(wanted.filter((k) => !(`settings.${k}` in words))).toEqual([]);
    const known = new Set([...PLACE.keys()].map((k) => `settings.s.${k}`));
    expect(Object.keys(en).filter((k) => k.startsWith("settings.s.") && !known.has(k))).toEqual([]);
  });

  it("gives one the window does not know a place of its own", () => {
    expect(placeOf("something_new")).toEqual({ group: "work", topic: "new" });
    const shelves = shelvesOf("work", [control("x", { group: "work", topic: "new" }), control("y", { group: "work", topic: "night" })]);
    expect(shelves.map((s) => s.topic)).toEqual(["night", "new"]);
  });
});

describe("what asks for the person", () => {
  it("puts what is missing before what was never told, and neither among the unusual", () => {
    const all = [control("a", { needs: { standing: "todo", why: "" } }), control("b", { needs: { standing: "missing", why: "" }, usual: "Off" }), control("c", { usual: "Off" }), control("d")];
    expect(needing(all).map((c) => c.id)).toEqual(["b", "a"]);
    expect(unusual(all).map((c) => c.id)).toEqual(["c"]);
  });
});

describe("a number", () => {
  it("goes by round steps and stops at its ends", () => {
    expect(stepOf(50, 100)).toBe(5);
    expect(pressed(93, 1, { min: 50, max: 100 })).toBe(95);
    expect(pressed(95, -1, { min: 50, max: 100 })).toBe(90);
    expect(pressed(100, 1, { min: 50, max: 100 })).toBe(100);
    expect(pressed(0.9, 1, { min: 0.3, max: 1, unit: "of words" })).toBe(0.95);
  });
  it("lets the hours go round", () => {
    expect(pressed(23, 1, { min: 0, max: 23, unit: "o'clock" })).toBe(0);
    expect(pressed(0, -1, { min: 0, max: 23, unit: "hour" })).toBe(23);
  });
  it("is kept only when it fits", () => {
    expect(typed("80 %", { min: 50, max: 100, unit: "percent" })).toBe(80);
    expect(typed("20", { min: 50, max: 100 })).toBeNull();
    expect(typed("2.5", { min: 1, max: 10 })).toBeNull();
    expect(typed("12,50", { min: 0, max: 100, unit: "USD" })).toBe(12.5);
    expect(typed("0.5", { min: 0.1, max: 50, unit: "million tokens" })).toBe(0.5);
    expect(typed("80", { min: 0.3, max: 1, unit: "of words" })).toBe(0.8);
    expect(typed("many", {})).toBeNull();
  });
});

describe("finding by everyday words", () => {
  const extra = ["engine", "keys", "others", "style", "checkins", "speak", "hear", "people", "reply", "form", "retention"];
  const own = (words: Record<string, unknown>): Control[] => [
    ...extra.map((id) => control(id, { title: String(words[`settings.t.${id}`]), words: String(words[`settings.f.${id}`]) })),
    ...["name", "local", "type_scale", "palette", "theme", "locale", "motion", "effects", "links", "export", "erase", "devices", "spend", "costs"].map((id) => control(id, { words: String(words[`settings.f.${id}`]) })),
    ...["gmail", "outlook", "notion", "slack"].map((id) => control(`account.${id}`, { title: id, words: String(words[`settings.f.account.${id}`]) })),
    ...[...PLACE.keys()].map((id) => control(id, { title: String(words[`settings.s.${id}`]), words: String(words[`settings.f.${id}`] ?? "") })),
  ];
  const first = (words: Record<string, unknown>, question: string) => find(question, indexOf(own(words), () => ""))[0]?.control.id;

  it.each([
    ["louder", "speak"],
    ["too small", "type_scale"],
    ["stop reading my mail", "account.gmail"],
    ["bigger letters", "type_scale"],
    ["language", "locale"],
    ["call me something else", "name"],
    ["dark", "palette"],
    ["she writes too long", "style"],
    ["forget our old talks", "retention"],
    ["stop the animations", "motion"],
    ["my phone", "devices"],
    ["how much did it cost", "costs"],
    ["use my microphone", "hear"],
    ["micrphone", "hear"],
    ["keep the laptop awake", "keep_awake"],
    ["quiet at night", "partner_quiet_from"],
    ["delete a project", "erase"],
    ["my own api key", "keys"],
    ["nothing leaves this computer", "local"],
    ["schedules", "schedules_max"],
    ["new pages", "page_read"],
  ])("%s", (question, id) => expect(first(en, question)).toBe(id));

  it.each([
    ["أعلى صوتًا", "speak"],
    ["الخط صغير", "type_scale"],
    ["لا تقرئي بريدي", "account.gmail"],
    ["اللغة", "locale"],
    ["ألوان داكنة", "palette"],
    ["هاتفي", "devices"],
    ["انسي أحاديثنا القديمة", "retention"],
  ])("%s", (question, id) => expect(first(ar, question)).toBe(id));

  it("says that nothing fits when nothing does", () => {
    for (const question of ["elephants", "", "   ", "make me a sandwich", "xqzt"]) expect(find(question, indexOf(own(en), () => ""))).toEqual([]);
  });

  it("reads a word as it is meant", () => {
    expect(meant("stop reading my mail")).toEqual(["stop", "reading", "mail"]);
    expect(meant("the")).toEqual(["the"]);
    expect(plain("أُغنية")).toBe(plain("اغنيه"));
    expect([nearly("colour", "color"), nearly("langauge", "language"), nearly("mail", "main"), nearly("small", "smell!")]).toEqual([true, true, true, false]);
  });
});

describe("what changed lately", () => {
  const empty: Kept = { seen: {}, changes: [] };
  const at = Date.UTC(2026, 11, 28);
  it("takes how it stands first as it is, and notes what is different later", () => {
    const first = noticed(empty, [control("a"), control("b", { raw: null })], at);
    expect(first).toEqual({ seen: { a: "true" }, changes: [] });
    expect(noticed(first, [control("a")], at)).toBe(first);
    const next = noticed(first, [control("a", { raw: "false" })], at + 1);
    expect(next.changes).toEqual([{ id: "a", from: "true", at: at + 1 }]);
    expect(noticed(next, [control("a")], at + 2).changes).toEqual([]); // back where it was: nothing changed
    expect(noticed(next, [control("a", { raw: "false" })], at + 2 + LATELY_MS).changes).toEqual([]);
  });
  it("never keeps a name, and tells only so many", () => {
    const kept = noticed(empty, [control("name", { raw: "Dana (simulated)" })], at);
    expect(JSON.stringify(kept)).not.toContain("Dana");
    const many = Array.from({ length: 20 }, (_, i) => control(`k${i}`));
    const seen = noticed(empty, many, at);
    expect(noticed(seen, many.map((c) => ({ ...c, raw: "false" })), at + 1).changes).toHaveLength(LATELY_MAX);
  });
});
