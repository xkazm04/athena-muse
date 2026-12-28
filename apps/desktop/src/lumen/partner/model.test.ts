// What the thread on Home is drawn from: the daemon's turns and the reply being written, as exchanges.
import { describe, expect, it } from "vitest";
import type { Focus, OpeningPart, Turn, TurnPart } from "../../lib/contract";
import { addTalk, type Talk, type TalkPart } from "./live";
import { lastExchange, saidOf } from "./model";

let n = 0;
const at = () => new Date(Date.UTC(2026, 11, 27, 9, n++)).toISOString();
const person = (id: string, text: string, over: Partial<Turn> = {}): Turn => ({ id, space_id: "", role: "person", text, created: at(), ...over });
const hers = (id: string, answers: string | undefined, parts: TurnPart[], over: Partial<Turn> = {}): Turn => ({ id, space_id: "", role: "athena", text: "", created: at(), parts, ...(answers ? { answers } : {}), ...over });
const words = (text: string): TurnPart => ({ kind: "text", text });
const opening: OpeningPart = { kind: "opening", lines: [{ line: "Nothing waits for you today.", line_code: { code: "partner.opening.calm", values: {} } }] };
const talk = (over: Partial<Talk> = {}): Talk => ({ n: 1, voice: 1, asked: "And now?", turnId: null, parts: [], simulated: false, running: true, why: "", byYou: false, lost: null, ...over });

const relay: Focus = { kind: "project", space_id: "spc_a" };

describe("saidOf", () => {
  it("a line she said first answers nothing, even right under a question that waits for its reply", () => {
    const said = saidOf([person("p1", "How are you?"), hers("o1", undefined, [opening]), hers("r1", "p1", [words("Well.")])], null);
    expect(said.map((x) => [x.key, x.asked])).toEqual([
      ["r1", "How are you?"],
      ["o1", null],
    ]);
    expect(said[0]!.parts).toMatchObject([{ kind: "text", text: "Well." }]);
  });

  it("says where what they talk about changed, and a line she says first changes nothing", () => {
    const said = saidOf(
      [
        person("p1", "Hello"),
        hers("r1", "p1", [words("Hello.")]),
        person("p2", "How is Relay?"),
        hers("r2", "p2", [words("Fine.")], { focus: relay }),
        hers("o1", undefined, [opening]),
        person("p3", "Who wrote?"),
        hers("r3", "p3", [words("Marta.")], { focus: relay }),
        person("p4", "Thanks"),
        hers("r4", "p4", [words("Any time.")]),
      ],
      null,
    );
    expect(said.map((x) => [x.key, x.moved])).toEqual([
      ["r1", false],
      ["r2", true],
      ["o1", false],
      ["r3", false],
      ["r4", true],
    ]);
  });

  it("stands once while it is written, once the daemon kept the question, and once the reply is kept, under one key", () => {
    const before = [person("p0", "Hi"), hers("r0", "p0", [words("Hi.")])];
    const question = person("p1", "And now?");
    const writing = talk({ turnId: "r1", parts: [{ kind: "text", text: "Now", marks: [0] }] });
    const keys = (turns: Turn[], t: Talk | null) => saidOf(turns, t).map((x) => x.key);
    expect(keys(before, writing)).toEqual(["r0", "r1"]);
    expect(keys([...before, question], writing)).toEqual(["r0", "r1"]);
    const kept = [...before, question, hers("r1", "p1", [words("Now rest.")])];
    expect(keys(kept, writing)).toEqual(["r0", "r1"]);
    expect(saidOf(kept, writing)[1]!.live).toBeNull(); // the daemon's own from now on
  });

  it("what the talk stands at is the last exchange, not a line she said first", () => {
    const said = saidOf([person("p1", "How is Relay?"), hers("r1", "p1", [words("Fine.")], { focus: relay }), hers("o1", undefined, [opening])], null);
    expect(lastExchange(said)?.key).toBe("r1");
    expect(lastExchange(saidOf([hers("o1", undefined, [opening])], null))).toBeNull();
  });
});

describe("addTalk", () => {
  it("a reply offers one thing to begin, the last it named", () => {
    const parts = ([words("Two ways."), { kind: "begin", what: "page", text: "A list" }, words(" Or this."), { kind: "begin", what: "project", text: "A tool" }] as TurnPart[]).reduce<TalkPart[]>(addTalk, []);
    expect(parts.filter((p) => p.kind === "begin")).toEqual([{ kind: "begin", what: "project", text: "A tool" }]);
  });
});
