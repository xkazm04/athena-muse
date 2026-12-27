// Her streamed words reach the window once per frame, and nothing of them is lost to what comes beside them.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { answerTurn, beginTurn, endTurn, resetVoice, turnDoing, turnText, useVoice } from "./words";

const frame = () => new Promise((r) => requestAnimationFrame(r));
let drawn: string[] = [];
let off = () => undefined as void;

beforeEach(() => {
  resetVoice();
  drawn = [];
  off = useVoice.subscribe((s) => void drawn.push(s.full));
});
afterEach(() => {
  off();
  resetVoice();
});

describe("her words as they stream", () => {
  it("draws the first word at once and all that came in the frame together", async () => {
    const turn = answerTurn("How is it?", null);
    drawn = [];
    for (const word of ["One ", "two ", "three ", "four"]) turn.text(word);
    expect(drawn).toEqual(["One "]);
    await frame();
    expect(drawn).toEqual(["One ", "One two three four"]);
  });

  it("puts what still waits before whatever else she does, and before the end", () => {
    const turn = answerTurn("How is it?", null);
    turn.text("One ");
    turn.text("two ");
    turn.doing("Reading");
    expect(useVoice.getState()).toMatchObject({ full: "One two ", doing: "Reading" });
    turn.text("three ");
    turn.text("four");
    turn.end();
    expect(useVoice.getState()).toMatchObject({ full: "One two three four", speaking: false });
  });

  it("does the same for a turn a stage of its own streams", () => {
    beginTurn("Hello");
    turnText("One ");
    turnText("two ");
    turnDoing("Reading");
    expect(useVoice.getState()).toMatchObject({ full: "One two ", doing: "Reading" });
    turnText("three");
    turnText(" four");
    endTurn();
    expect(useVoice.getState().full).toBe("One two three four");
  });

  it("puts none of a turn's waiting words under the line that took its place", async () => {
    beginTurn("Hello");
    turnText("One ");
    turnText("two ");
    beginTurn("And now?");
    await frame();
    expect(useVoice.getState().full).toBe("");
  });
});
