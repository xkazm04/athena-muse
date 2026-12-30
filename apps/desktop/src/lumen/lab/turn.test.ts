// Her turn in a lab (ADR 0203): how long it stands, and her words apart from what she needs to know.
import { describe, expect, it } from "vitest";
import type { Lab, LabRound } from "../../lib/contract";
import { LABS } from "./testing/variants";
import { herWords, talksIn, turnIn } from "./turn";

const round = (n: number, source: LabRound["source"], more: Partial<LabRound> = {}): LabRound => ({ id: `r_${n}`, n, at: "2026-12-29T10:00:00Z", source, changed: [], ...more });
const lab = (more: Partial<Lab>): Lab => ({ ...LABS.first, doing: [], ...more });
const hers = round(4, "words", { reply: "Both cannot hold.\nWhat may it cost?\nUntil when?", wants: ["What may it cost?", "Until when?"] });

describe("her turn", () => {
  it("is her words, without the lines that ask for something", () => {
    expect(herWords(hers)).toBe("Both cannot hold.");
    expect(herWords(round(1, "words", { reply: "It holds." }))).toBe("It holds.");
    // a line of the same words before the end is hers to say
    expect(herWords(round(1, "words", { reply: "Until when?\nThat decides it.\nUntil when?", wants: ["Until when?"] }))).toBe("Until when?\nThat decides it.");
  });

  it("stands while the person changes something by hand, and is over with an answer", () => {
    for (const source of ["hand", "keep"] as const) expect(turnIn(lab({ turn: hers, last: round(5, source) }), null, 0).turn).toBe(hers);
    for (const source of ["answer", "idea", "offer"] as const) expect(turnIn(lab({ turn: hers, last: round(5, source) }), hers, 0)).toEqual({ turn: null, over: 4 });
  });

  it("stays over when something is changed by hand before the next one comes", () => {
    const { over } = turnIn(lab({ turn: hers, last: round(5, "answer") }), hers, 0);
    expect(turnIn(lab({ turn: hers, last: round(6, "hand") }), null, over).turn).toBeNull();
    const next = round(7, "draft", { reply: "Then the price decides." });
    expect(turnIn(lab({ turn: next, last: round(6, "hand") }), null, over).turn).toBe(next);
  });

  it("stands until the last part of an offer is answered", () => {
    const offer = { id: "o", reply: "", why: "words", parts: [] } as unknown as Lab["offer"];
    expect(turnIn(lab({ turn: hers, last: round(5, "offer"), offer }), hers, 0).turn).toBe(hers);
  });

  it("is not taken away by what she found out for them", () => {
    const found = round(6, "page", { reply: "Permits take six weeks." });
    expect(turnIn(lab({ turn: found, last: hers }), hers, 0).turn).toBe(hers);
    expect(turnIn(lab({ turn: found, last: hers }), null, 0).turn).toBe(found);
  });

  it("is told from the way that keeps questions ready", () => {
    expect(talksIn(lab({ turn: round(4, "words", { reply: "Done." }) }))).toBe(false);
    expect(talksIn(lab({ turn: hers }))).toBe(true);
    expect(talksIn(lab({ turn: round(4, "draft", { reply: "Then the price decides." }) }))).toBe(true);
    expect(talksIn(lab({ doing: [{ id: "d", what: "map", since: "2026-12-29T10:00:00Z" }] }))).toBe(true);
  });
});
