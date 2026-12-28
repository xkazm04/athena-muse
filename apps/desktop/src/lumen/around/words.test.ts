// What the bar and its panels say of a way, for everything the daemon can tell of one.
import { afterEach, describe, expect, it } from "vitest";
import type { UsageWay } from "../../lib/contract";
import { NOW } from "../home/testing/homes";
import { setLocale } from "../locale/t";
import { friend, gpt, HERE, inHours, key, local, pc, phone, plan, session, there, week } from "./testing/around";
import { amountOf, briefOf, friendStands, limitName, nameOf, noteOf, rowsOf, sayOf, silentOf, soonWord, standsOf, thinksWith, unusedWords, whenWord, whereOf } from "./words";

const brief = (way: UsageWay) => briefOf(way, NOW);
const note = (way: UsageWay) => noteOf(way, NOW);
const out = (over: Partial<UsageWay> = {}) => plan({ room: "out", until: new Date(2026, 11, 29, 16).toISOString(), windows: [week({ used_pct: 97 })], ...over });
const unknown = (state: UsageWay["state"], over: Partial<UsageWay> = {}) => plan({ state, room: "unknown", first: undefined, windows: [], ...over });
/** Isolates keep a figure whole in a line of either direction; they are not read. */
const plain = (s: string) => s.replace(/[\u200e\u2066-\u2069]/g, "");

afterEach(() => setLocale("en"));

describe("a moment to come", () => {
  const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();

  it("is an hour while it is near, then a day, then a date", () => {
    expect([at(27, 21), at(28, 2, 30), at(28, 16), at(31, 9), at(45, 9)].map((d) => soonWord(d, NOW))).toEqual(["9 PM", "2:30 AM", "Mon", "Thu", "Jan 14"]);
    expect([at(27, 21), at(28, 2, 30), at(28, 16), at(31, 9), at(45, 9)].map((d) => whenWord(d, NOW))).toEqual(["9 PM", "2:30 AM", "tomorrow, 4 PM", "Thursday, 9 AM", "January 14"]);
  });

  it("of today is an hour however far it is", () => {
    expect(soonWord(at(27, 23, 5), at(27, 0, 10))).toBe("11:05 PM");
  });
});

describe("in the bar", () => {
  it("a way says how much is used, until when it lasts, or when it is back", () => {
    expect(brief(plan())).toBe("62% used");
    expect(brief(plan({ first: "session" }))).toBe("21% used");
    expect(brief(gpt())).toBe("out Tue est.");
    expect(brief(out())).toBe("back Tue");
    expect(brief(out({ until: undefined }))).toBe("97% used");
  });

  it("a key says what it cost, and of how much when that is nearly all", () => {
    expect(brief(key())).toBe("$11 est.");
    expect(brief(key({}, { spent_usd: 4.1, held_usd: 0.25 }))).toBe("$4.35 est.");
    expect(brief(key({ room: "low" }, { spent_usd: 41.2, budget_usd: 50 }))).toBe("$41 of $50 est.");
    expect(brief(key({ room: "out" }, { spent_usd: 20.4 }))).toBe("$20 of $20 est.");
  });

  it("a way nothing is known of says why", () => {
    const states = (["signed_out", "unread", "stale", "unreadable", "ok"] as const).map((s) => brief(unknown(s)));
    expect(states).toEqual(["signed out", "not read yet", "not read lately", "not readable", "just began"]);
    expect(brief(unknown("unread", { engine: "muse_code", provider: "meta", plan: undefined }))).toBe("not told");
    expect(brief(local())).toBe("no limit");
  });

  it("the whole of it is told to who asks", () => {
    expect(sayOf(plan(), NOW)).toBe("Claude Max: Week 62% used, starts again Tuesday, 4 PM");
    expect(sayOf(gpt(), NOW)).toBe("ChatGPT Plus: Week 81% used, out Tue est., starts again Thursday, 9 AM");
    expect(sayOf(out(), NOW)).toBe("Claude Max: Week 97% used, back Tue");
    expect(sayOf(key(), NOW)).toBe("Anthropic API key: $11 est.");
  });
});

describe("in the panel", () => {
  it("a way has its plan's name, or its model's, and the person's own for the account", () => {
    expect([plan(), gpt(), plan({ plan: undefined }), plan({ name: "Studio" }), key(), local(), local({ on: [there("Studio PC")] })].map(nameOf)).toEqual([
      "Claude Max",
      "ChatGPT Plus",
      "Claude plan",
      "Claude Max · Studio",
      "Anthropic API key",
      "qwen3-coder-30b",
      "a model of your own",
    ]);
  });

  it("it says what a key cost, with its cents", () => {
    expect([key(), key({}, { budget_usd: undefined, used_pct: undefined }), local(), plan()].map(amountOf)).toEqual(["$11.40 of $20 est.", "$11.40 est.", "no limit", ""]);
  });

  it("it says where she goes it, and where else it is", () => {
    const [here, laptop, studio] = [{ ...HERE, in_use: true }, there("Laptop"), there("Studio PC", { online: false })];
    const where = (...on: UsageWay["on"]) => whereOf(plan({ on }), false);
    expect(where(here)).toBe("in use here");
    expect(where(HERE)).toBe("on this computer");
    expect(where(HERE, laptop)).toBe("here and on Laptop");
    expect(where(here, laptop, studio)).toBe("in use here, also on Laptop and on Studio PC (off)");
    expect(where({ ...laptop, in_use: true }, HERE)).toBe("in use on Laptop, also here");
    expect([whereOf(plan(), true), whereOf(key(), true)]).toEqual(["in use", ""]);
  });

  it("every limit has a row, in her words, and a key with a budget its month", () => {
    const rows = rowsOf(plan({ windows: [session(), week(), week({ id: "week:fable", used_pct: 17 })] }), NOW).map((r) => [r.name, r.used, r.again]);
    expect(rows).toEqual([
      ["Session", "21%", "10:10 PM"],
      ["Week", "62%", "Tuesday, 4 PM"],
      ["Week, Fable", "17%", "Tuesday, 4 PM"],
    ]);
    expect(limitName(week({ id: "window:300" }))).toBe("5 hr");
    expect(limitName(week({ id: "window:43200" }))).toBe("30 days");
    expect(rowsOf(key(), NOW)).toMatchObject([{ name: "December", used: "57%", again: "Friday" }]);
    expect(rowsOf(key({}, { budget_usd: undefined, used_pct: undefined }), NOW)).toEqual([]);
  });

  it("a limit that started again since says no figure", () => {
    expect(rowsOf(plan({ windows: [week({ state: "rolled", used_pct: undefined, resets_at: undefined })] }), NOW)).toMatchObject([{ share: null, used: "", again: "" }]);
  });

  it("it says in one sentence what is up with it, and nothing when nothing is", () => {
    expect([plan(), local(), key()].map(note)).toEqual(["", "", ""]);
    expect(note(gpt())).toBe("At this pace it runs out early: Tuesday, 9 AM (est.).");
    expect(note(out())).toBe("Nearly used up. Room again: Tuesday, 4 PM.");
    expect(note(out({ holds: true }))).toBe("Nearly used up. Room again: Tuesday, 4 PM. Routines that can wait are waiting.");
    expect(note(out({ until: undefined, windows: [week({ used_pct: 100 })] }))).toBe("Used up. I can't tell when there is room again.");
    expect(note(key({}, { budget_usd: undefined }))).toBe("No budget is set.");
    expect(note(key({ room: "low" }))).toBe("Most of the budget for December is spent (est.).");
    expect(note(key({ room: "out", holds: true }))).toBe("The budget for December is spent. Routines that can wait are waiting.");
  });

  it("what is not known says why, and since when", () => {
    expect(note(unknown("signed_out"))).toBe("Claude Code is signed out here.");
    expect(note(unknown("signed_out", { engine: "codex", on: [there()] }))).toBe("Codex is signed out on Laptop.");
    expect(note(unknown("unread"))).toBe("I have not read it yet.");
    expect(note(unknown("stale", { windows: [week({ read_at: inHours(-30) })] }))).toBe("I could not read it lately. This is how it stood 1 day ago.");
    expect(note(unknown("unreadable"))).toBe("Claude Code gave me nothing I can read.");
    expect(note(unknown("ok"))).toBe("It has started again. I have not read it since.");
    expect(note(unknown("unread", { engine: "muse_code", provider: "meta" }))).toBe("Muse Code does not tell how much is left.");
    expect(note(plan({ on: [there("Attic PC", { online: false, said: inHours(-5) })] }))).toBe("Attic PC is off. This is what it told me 5 h ago.");
  });

  it("the rest is one line, and a computer that says nothing another", () => {
    expect(unusedWords([plan(), key(), gpt()])).toBe("Not in use: OpenAI API key, Muse Code, Meta API key, a model of your own");
    expect(silentOf(there("Attic PC", { online: false }))).toBe("Attic PC is off. I don't know what it uses.");
    expect(silentOf(there("Laptop"))).toBe("Laptop has an older Athena. She does not tell what she uses.");
  });
});

describe("a device and a friend", () => {
  it("stand in a few words, since when too", () => {
    expect(standsOf(pc("Laptop"), NOW)).toBe("online");
    expect(standsOf(pc("Laptop", { presence: "unreachable", last_seen: inHours(-72) }), NOW)).toBe("out of reach · seen 3 days ago");
    expect(standsOf(phone("Phone"), NOW)).toBe("its page is open");
    expect(standsOf(phone("Phone", { last_seen: inHours(-0.5) }), NOW)).toBe("seen 30 min ago");
  });

  it("say what she thinks with there", () => {
    expect(thinksWith([plan(), gpt()], undefined)).toBe("thinks with Claude Max");
    expect(thinksWith([plan(), gpt()], "dev_attic")).toBe("");
  });

  it("say when a friend was there last, or why nobody can tell", () => {
    const stands = (over: Parameters<typeof friend>[1]) => friendStands(friend("Jana", over), NOW);
    expect([stands({}), stands({ state: "away", heard: inHours(-3) }), stands({ state: "away", heard: undefined }), stands({ state: "by_file" }), stands({ state: "refused" })]).toEqual([
      "online",
      "last there 3 h ago",
      "not there yet",
      "by file only",
      "no longer connected",
    ]);
  });
});

it("in Arabic says the same, names and figures as they are written", () => {
  setLocale("ar");
  expect(plain(brief(plan()))).toBe("استُخدم 62%");
  expect(plain(brief(gpt()))).toBe("ينفد الثلاثاء (تقديرًا)");
  expect(plain(sayOf(plan(), NOW))).toContain("Claude Max");
  expect(plain(unusedWords([plan(), key(), gpt()]))).toBe("غير مستخدم: مفتاح API من OpenAI، Muse Code، مفتاح API من Meta، نموذج خاص بك");
});
