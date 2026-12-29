// The page draws what the daemon said last, whatever comes in between (ADR 0192).
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/athenas";
import { DaemonError } from "../../lib/daemon";
import { tidy } from "../../testing/tidy";
import { forgetName, nameOf, keepName } from "./name";
import { closeMaking, goTo, keepNow, onMakingEvent, openMaking, resetMaking, say, take, useMaking } from "./store";
import { makingOf } from "./testing";

vi.mock("../../lib/athenas");
const now = () => useMaking.getState();

tidy();
beforeEach(async () => {
  resetMaking();
  vi.mocked(api.making).mockResolvedValue(makingOf());
  await openMaking("spc_1");
});

describe("a making that is open", () => {
  it("never goes back to an older one, nor to another one", () => {
    take(makingOf({ rev: 4, who: "late" }));
    take(makingOf({ rev: 9, space_id: "spc_2", who: "another" }));
    expect(now().making!.rev).toBe(5);
    expect(now().making!.who).toBeUndefined();
    // what is under way has no revision of its own
    take(makingOf({ doing: { what: "pictures", since: "2026-12-28T10:00:00Z" } }));
    expect(now().making!.doing).toBeTruthy();
  });

  it("is read again after its own events and no others", async () => {
    vi.mocked(api.making).mockClear();
    onMakingEvent({ type: "making_changed", space_id: "spc_2", making_rev: 9 } as never);
    onMakingEvent({ type: "making_changed", space_id: "spc_1", making_rev: 4 } as never);
    expect(api.making).not.toHaveBeenCalled();
    onMakingEvent({ type: "making_changed", space_id: "spc_1", making_rev: 6 } as never);
    expect(api.making).toHaveBeenCalledTimes(1);
  });

  it("does not pull anybody away who looks back, until it goes on itself", () => {
    goTo("talk");
    take(makingOf({ rev: 6 }));
    expect(now().at).toBe("talk");
    take(makingOf({ rev: 7, step: "alive", kept: { picture_id: "pic_a" } }));
    expect(now().at).toBeNull();
  });

  it("stays with whoever just woke, though the next step has come", () => {
    take(makingOf({ rev: 6, step: "alive", kept: { picture_id: "pic_a" } }));
    take(makingOf({ rev: 7, step: "day", card: { id: "ath_1" } as never }));
    expect(now().at).toBe("alive");
  });

  it("says why something was not taken, and reads what is there now", async () => {
    vi.mocked(api.making).mockClear();
    vi.mocked(api.sayInMaking).mockRejectedValue(new DaemonError(409, "busy" as never, "Not now."));
    expect(await say("a wolf")).toBe(false);
    expect(now()).toMatchObject({ move: null, refused: { move: "say", why: "Not now." } });
    expect(api.making).toHaveBeenCalled();
  });

  it("is told gone when it was erased, and forgets nothing for another reason", async () => {
    vi.mocked(api.making).mockRejectedValue(new Error("lost"));
    await openMaking("spc_1");
    expect(now().making).toBeTruthy();
    vi.mocked(api.making).mockRejectedValue(new DaemonError(404, "unknown_ref", "gone"));
    await openMaking("spc_1");
    expect(now()).toMatchObject({ gone: true, making: null });
  });

  it("takes no answer that comes after the page went", async () => {
    let answer!: (m: ReturnType<typeof makingOf>) => void;
    vi.mocked(api.sayInMaking).mockReturnValue(new Promise((done) => (answer = done)));
    const said = say("a wolf");
    closeMaking();
    answer(makingOf({ rev: 8 }));
    expect(await said).toBe(false);
    expect(now().making).toBeNull();
  });

  it("stops what is drawn before one is kept", async () => {
    const calls: string[] = [];
    take(makingOf({ doing: { what: "pictures", since: "2026-12-28T10:00:00Z" } }));
    vi.mocked(api.stopMaking).mockImplementation(async () => (calls.push("stop"), makingOf({ rev: 6 })));
    vi.mocked(api.keepPicture).mockImplementation(async () => (calls.push("keep"), makingOf({ rev: 7 })));
    await keepNow("pic_a");
    expect(calls).toEqual(["stop", "keep"]);
  });
});

it("a name thought of early is there after the window was closed, one for each making", () => {
  keepName("spc_1", "Lobo");
  keepName("spc_2", "Ada");
  expect([nameOf("spc_1"), nameOf("spc_2")]).toEqual(["Lobo", "Ada"]);
  forgetName("spc_1");
  expect([nameOf("spc_1"), nameOf("spc_2")]).toEqual(["", "Ada"]);
  forgetName("spc_2");
});
