// A conversation read as exchanges: which reply answers which question, however the two were kept.
import { describe, expect, it } from "vitest";
import type { Turn, TurnPart } from "../../lib/contract";
import { exchangesOf } from "./exchanges";

let n = 0;
const person = (text: string): Turn => ({ id: `t${++n}`, space_id: "s", role: "person", text, created: "2026-11-03T10:00:00Z" });
const athena = (parts: TurnPart[], extra: Partial<Turn> = {}): Turn => ({
  id: `t${++n}`,
  space_id: "s",
  role: "athena",
  text: parts.flatMap((p) => (p.kind === "text" ? [p.text] : [])).join(""),
  created: "2026-11-03T10:01:00Z",
  parts,
  ...extra,
});

describe("exchanges", () => {
  it("pairs each question with the reply that answers it, numbered from one", () => {
    const xs = exchangesOf([person("a"), athena([{ kind: "text", text: "A", at_ms: 900 }]), person("b"), athena([{ kind: "text", text: "B" }])]);
    expect(xs.map((x) => [x.key, x.person?.text, x.reply?.text])).toEqual([
      ["p1", "a", "A"],
      ["p2", "b", "B"],
    ]);
  });

  it("keeps a stopped try with its reason, and marks the same words asked again as a second try", () => {
    const xs = exchangesOf([
      person("Which offers wait?"),
      athena([{ kind: "tool", name: "record_list", label: "Looked through the licence offers", class: "auto", at_ms: 1200 }], { stopped: "Meta is rate limiting" }),
      person("Which offers wait?"),
      athena([{ kind: "text", text: "Two." }]),
    ]);
    expect(xs[0]!.stopped).toBe("Meta is rate limiting");
    expect(xs[1]!.secondTry).toBe(true);
  });

  it("says a question with no reply was not answered, and a reply with no question stands alone", () => {
    const xs = exchangesOf([athena([{ kind: "text", text: "Hello, I am Athena." }]), person("hi"), person("hi")]);
    expect(xs.map((x) => [x.person?.text ?? null, x.unanswered, x.secondTry])).toEqual([
      [null, false, false],
      ["hi", true, false],
      ["hi", true, true],
    ]);
  });

  it("keeps what a connected app asked as the app's question, never as something she said", () => {
    const app: Turn = { ...person("How is the album?"), role: "app", app: "Claude" };
    const xs = exchangesOf([person("a"), athena([{ kind: "text", text: "A" }]), app, athena([{ kind: "text", text: "Nine." }], { app: "Claude" })]);
    expect(xs.map((x) => [x.person?.role, x.person?.app, x.reply?.text])).toEqual([
      ["person", undefined, "A"],
      ["app", "Claude", "Nine."],
    ]);
  });

  it("reads a turn stored before parts were kept as its words and its card", () => {
    const old: Turn = { id: "o", space_id: "s", role: "athena", text: "Sign this.", created: "x", card_id: "c1" };
    const [x] = exchangesOf([person("q"), old]);
    expect(x!.parts.map((p) => p.kind)).toEqual(["text", "card"]);
    expect(x!.cards).toEqual(["c1"]);
  });
});

describe("two questions at once", () => {
  const q = (id: string) => ({ ...person(id), id });
  const a = (answers: string, text: string) => athena([{ kind: "text", text }], { answers });
  const pairs = (turns: Turn[]) => exchangesOf(turns).map((x) => [x.person?.text ?? null, x.reply?.text ?? null]);
  const both = [
    ["P1", "A1"],
    ["P2", "A2"],
  ];

  it("pairs each reply with the question it names, in either order of replies", () => {
    expect(pairs([q("P1"), q("P2"), a("P1", "A1"), a("P2", "A2")])).toEqual(both);
    expect(pairs([q("P1"), q("P2"), a("P2", "A2"), a("P1", "A1")])).toEqual(both);
  });

  it("leaves a question a later reply names to that reply, and stands a reply whose question is not there alone", () => {
    // an older row that names none does not take the question the next one names
    expect(pairs([q("P1"), athena([{ kind: "text", text: "Said." }]), a("P1", "A1")])).toEqual([
      ["P1", "A1"],
      [null, "Said."],
    ]);
    expect(pairs([a("P0", "A0"), q("P1"), a("P1", "A1")])).toEqual([
      [null, "A0"],
      ["P1", "A1"],
    ]);
  });
});
