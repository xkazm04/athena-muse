import { afterEach, describe, expect, it, vi } from "vitest";
import { dateFormat, numberFormat, usdOf } from "./format";
import { kept } from "./kept";

afterEach(() => vi.restoreAllMocks());

describe("Intl formatters, kept", () => {
  it("makes one per locale and options, and gives it again", () => {
    expect(numberFormat({ maximumFractionDigits: 1 }, "en")).toBe(numberFormat({ maximumFractionDigits: 1 }, "en"));
    expect(numberFormat({ maximumFractionDigits: 1 }, "en")).not.toBe(numberFormat({ maximumFractionDigits: 2 }, "en"));
    expect(numberFormat(undefined, "en")).not.toBe(numberFormat(undefined, "ar"));
    expect(dateFormat(undefined, "en")).not.toBe(numberFormat(undefined, "en"));
    expect([usdOf(2.5), usdOf(0.0012, { maximumFractionDigits: 4 }), usdOf(2.5)]).toEqual(["$2.50", "$0.0012", "$2.50"]);
  });

  it("makes new ones when the computer's time zone changes", () => {
    const here = kept(Intl.DateTimeFormat, "en");
    vi.spyOn(Date.prototype, "getTimezoneOffset").mockReturnValue(-601);
    expect(kept(Intl.DateTimeFormat, "en")).not.toBe(here);
  });
});
