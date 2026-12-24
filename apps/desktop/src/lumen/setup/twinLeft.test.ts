import { describe, expect, it } from "vitest";
import type { TwinDetail } from "../../lib/contract";
import { twinLeft } from "./twin";

const twin = (more: Partial<TwinDetail>) => ({ id: "tw_1", state: "setting_up", ready: false, ...more }) as TwinDetail;
const played = (...sides: string[]) => ({ turns: sides.map((side, i) => ({ id: `t${i}`, side })) }) as unknown as TwinDetail["rehearsal"];

describe("what is left before the setup's twin drafts (rehearse.py, go_live)", () => {
  it("is its page's questions, one rehearsal, then issuing it", () => {
    expect(twinLeft(twin({}))).toBe("finish");
    expect(twinLeft(twin({ ready: true }))).toBe("rehearse");
    expect(twinLeft(twin({ ready: true, rehearsal: played("them") }))).toBe("rehearse");
    expect(twinLeft(twin({ ready: true, rehearsal: played("them", "twin") }))).toBe("live");
  });

  it("is nothing only once it is live, and a twin not read is never called ready", () => {
    expect(twinLeft(twin({ state: "live" }))).toBe("nothing");
    expect(twinLeft(twin({ state: "paused", ready: true }))).toBe("paused");
    expect(twinLeft(null)).toBe("unread");
  });
});
