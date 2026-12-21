import { afterEach, describe, expect, it } from "vitest";
import { localKey, pruneEmptyRuns } from "./local";

afterEach(() => localStorage.clear());

describe("window storage in an empty run", () => {
  it("uses the person's own keys outside an empty run", () => {
    expect(localKey("athena.firstRun.skipped", undefined)).toBe("athena.firstRun.skipped");
  });

  it("keeps an empty run's keys apart from the person's", () => {
    expect(localKey("athena.firstRun.skipped", "20261221T150405Z")).toBe("athena.firstRun.skipped@empty:20261221T150405Z");
  });

  it("drops what earlier empty runs kept, and leaves this run's and the person's", () => {
    localStorage.setItem("athena.firstRun.skipped", "1");
    localStorage.setItem("athena.firstRun.skipped@empty:20261220T090000Z", "1");
    localStorage.setItem("athena.stage.view@empty:20261220T090000Z", "orbit");
    localStorage.setItem("athena.stage.view@empty:20261221T150405Z", "drawing");
    pruneEmptyRuns("20261221T150405Z", localStorage);
    expect(Object.keys(localStorage).sort()).toEqual([
      "athena.firstRun.skipped",
      "athena.stage.view@empty:20261221T150405Z",
    ]);
  });

  it("drops nothing outside an empty run", () => {
    localStorage.setItem("athena.stage.view@empty:20261220T090000Z", "orbit");
    pruneEmptyRuns(undefined, localStorage);
    expect(localStorage.length).toBe(1);
  });
});
