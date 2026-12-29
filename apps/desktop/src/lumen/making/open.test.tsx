// The one switch of making (ADR 0192): off, as it is shipped, nothing leads there; on, both ways in are there again.
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MAKING_OPEN } from "../../lib/contract";
import { parseHash } from "../../main/route";
import { openMaking } from "./open";
import { useMakeSeat } from "./seat";

afterEach(() => openMaking(MAKING_OPEN));

const seats = () => renderHook(() => useMakeSeat()).result.current.map((s) => s.id);

describe("making an Athena of one's own", () => {
  it("is switched off in the app as it is shipped", () => expect(MAKING_OPEN).toBe(false));

  it("off: the row has no seat for it, and its address leads home", () => {
    expect(seats()).toEqual([]);
    for (const hash of ["#make", "#make/x-3bd849071546"]) expect(parseHash(hash)).toEqual({ view: "home" });
  });

  it("on: the row ends with it, and its address opens the page", () => {
    openMaking(true);
    expect(seats()).toEqual(["make"]);
    expect(parseHash("#make")).toEqual({ view: "making", like: null });
    expect(parseHash("#make/x-3bd849071546")).toEqual({ view: "making", like: "x-3bd849071546" });
  });
});
