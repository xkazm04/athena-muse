// What she says at each place (ADR 0192).
import { expect, it } from "vitest";
import { tidy } from "../../testing/tidy";
import { makingOf } from "./testing";
import { saysAt } from "./words";

tidy();

it("does not ask whether to draw over pictures that can still be kept", () => {
  const ask = { id: "draw", text: "I can begin. Shall I draw?", options: [] } as never;
  expect(saysAt("pictures", makingOf({ ask }))).toBe("Keep one of these, or I draw again with what you said.");
  expect(saysAt("talk", makingOf({ ask, rounds: [] }))).toBe("I can begin. Shall I draw?");
});

it("uses a name that was thought of early", () => {
  const card = { id: "ath_1", name: "" } as never;
  expect(saysAt("alive", makingOf({ step: "day", card }), "Lobo")).toContain("Lobo");
  expect(saysAt("yours", makingOf({ step: "finish", card }), "Lobo")).toBe("Shall I be called Lobo?");
  expect(saysAt("yours", makingOf({ step: "finish", card }))).toBe("Which name do you choose?");
});
