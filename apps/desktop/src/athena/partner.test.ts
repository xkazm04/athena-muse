// What only the conversation outside any project has (ADR 0119), in her small window and on her page: words,
// with no button of their own, and never a part this version does not know.
import { expect, it } from "vitest";
import { settledParts } from "./store";

it("what she offers and what she says first are lines of their own", () => {
  const parts = settledParts([
    { kind: "text", text: "Meters and keys." },
    { kind: "begin", what: "page", text: "A handover checklist" },
    {
      kind: "opening",
      lines: [
        { line: "Relay: 2 things wait for your signature.", line_code: { code: "partner.opening.waiting", values: { name: "Relay", n: 2 } }, space_id: "spc_r" },
        { line: "I would start with Relay.", line_code: { code: "partner.opening.first", values: { name: "Relay" } }, space_id: "spc_r" },
      ],
    },
    { kind: "nudge", why: "silent", space_id: "spc_r", line: "Relay has been quiet for 9 days. Shall we look at it?", line_code: { code: "partner.nudge.silent", values: { name: "Relay", n: 9 } } },
    { kind: "handed", ok: true, space_id: "spc_r", line: "Relay finished what you handed over.", line_code: { code: "partner.hand.done", values: { name: "Relay" } } },
  ]);
  expect(parts.map((p) => (p.kind === "text" ? p.text : p.kind))).toEqual([
    "Meters and keys.",
    "She can answer this on a page, from Home: A handover checklist",
    "- Relay: 2 things wait for your signature.\n- I would start with Relay.",
    "Relay has been quiet for 9 days. Shall we look at it?",
    "Relay finished what you handed over.",
  ]);
});
