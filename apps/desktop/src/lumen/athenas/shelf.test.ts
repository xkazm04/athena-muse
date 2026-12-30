// Who stands there when the one who was chosen is missing, broken or late, and that she comes back by herself. The
// daemon is a stand-in (testing/packages.ts).

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/athenas";
import { DEFAULT_FORM } from "../meeting/forms";
import { MANIFEST } from "./files";
import { fetchManifest, keepShelf, LATE_MS, readShelf, resetShelf, standOf, troubled, useShelf, wears, whenSomebody } from "./shelf";
import { cardFor, fakeDaemon, ID, manifestFor, OTHER, placesOf } from "./testing/packages";

const settled = () => vi.advanceTimersByTimeAsync(0);
let end: (() => void) | undefined;
/** The window opens with her on it. */
async function opens(id: string = ID): Promise<void> {
  wears(id);
  end = keepShelf();
  await settled();
}

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  resetShelf();
});
afterEach(() => {
  end?.();
  end = undefined;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("who stands there", () => {
  it("is one of the fourteen whatever the service says", async () => {
    fakeDaemon().away = true;
    await opens("glass");
    expect(standOf("glass")).toEqual({ who: "glass" });
  });

  it("is she, once her numbers are here; before that nobody comes", async () => {
    fakeDaemon();
    expect(standOf(ID)).toEqual({ who: ID, waits: true });
    await opens();
    expect(standOf(ID)).toEqual({ who: ID });
  });

  it("is the default for one who is not on this computer", async () => {
    fakeDaemon([cardFor(manifestFor(OTHER))]);
    await opens();
    expect(standOf(ID)).toEqual({ who: DEFAULT_FORM, why: "gone" });
  });

  it("is the default for one the service calls broken, and nothing of her is asked for", async () => {
    const daemon = fakeDaemon([cardFor(undefined, { broken: "Part of her was changed." })]);
    await opens();
    expect(standOf(ID)).toEqual({ who: DEFAULT_FORM, why: "broken" });
    expect(daemon.asked).toEqual([]);
  });

  it("is the default for one who brings a program: this window runs none, whoever signed it", async () => {
    for (const trust of ["signed", "own_code"] as const) {
      resetShelf();
      const daemon = fakeDaemon([cardFor(undefined, { trust, matter: undefined })]);
      await opens();
      expect(standOf(ID)).toEqual({ who: DEFAULT_FORM, why: "later" });
      expect(daemon.asked).toEqual([]);
      end?.();
    }
  });

  it("is the default for one made of something this version cannot draw, and nothing of her is asked for", async () => {
    const daemon = fakeDaemon([cardFor(undefined, { matter: "glass" as never })]);
    await opens();
    expect(standOf(ID)).toEqual({ who: DEFAULT_FORM, why: "later" });
    expect(daemon.asked).toEqual([]);
  });

  it.each([["names a matter it cannot draw", "glass"], ["names none", undefined]])("is the default also when only her manifest %s", async (_, matter) => {
    fakeDaemon([cardFor()], { [ID]: { [MANIFEST]: JSON.stringify(manifestFor(ID, { matter: matter as never })) } });
    await opens();
    expect(standOf(ID)).toEqual({ who: DEFAULT_FORM, why: "later" });
  });

  it("is the default also when only her manifest names a program", async () => {
    fakeDaemon([cardFor()], { [ID]: { [MANIFEST]: JSON.stringify(manifestFor(ID, { code: ["being.js"] })) } });
    await opens();
    expect(standOf(ID)).toEqual({ who: DEFAULT_FORM, why: "later" });
  });

  it("is she when the owner signed her and she is a picture like any other", async () => {
    fakeDaemon([cardFor(undefined, { trust: "signed" })]);
    await opens();
    expect(standOf(ID)).toEqual({ who: ID });
  });

  it.each([
    ["is no manifest", "{"],
    ["is somebody else's", JSON.stringify(manifestFor(OTHER))],
    ["puts her chin over her eyes", JSON.stringify(manifestFor(ID, { places: placesOf({ chin: -200 }) }))],
    ["has a number that is none", JSON.stringify(manifestFor()).replace('"width":768', '"width":"768"')],
  ])("is the default for one whose manifest %s", async (_, text) => {
    fakeDaemon([cardFor()], { [ID]: { [MANIFEST]: text } });
    await opens();
    expect(standOf(ID)).toEqual({ who: DEFAULT_FORM, why: "broken" });
  });
});

describe("late, and back again", () => {
  it("waits for a slow service, then lets the default stand there, and she still comes when it answers", async () => {
    fakeDaemon();
    let answers = () => {};
    vi.spyOn(api, "athenas").mockImplementationOnce(() => new Promise((done) => (answers = () => done({ athenas: [cardFor()], removed: [] }))));
    await opens();
    await vi.advanceTimersByTimeAsync(LATE_MS - 1);
    expect(standOf(ID)).toEqual({ who: ID, waits: true });
    await vi.advanceTimersByTimeAsync(2);
    expect(standOf(ID)).toEqual({ who: DEFAULT_FORM, why: "away" });
    answers();
    await settled();
    expect(standOf(ID)).toEqual({ who: ID });
  });

  it("asks again by itself while the service is away, and she comes back", async () => {
    const daemon = fakeDaemon();
    daemon.away = true;
    await opens();
    expect(standOf(ID)).toEqual({ who: DEFAULT_FORM, why: "away" });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(standOf(ID).why).toBe("away");
    daemon.away = false;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(standOf(ID)).toEqual({ who: ID });
  });

  it("does not go on asking for nobody", async () => {
    const daemon = fakeDaemon();
    daemon.away = true;
    await opens("glass");
    await vi.advanceTimersByTimeAsync(120_000);
    expect(api.athenas).toHaveBeenCalledTimes(1);
  });

  it("brings her back when she is put on this computer again", async () => {
    const daemon = fakeDaemon([]);
    await opens();
    expect(standOf(ID).why).toBe("gone");
    daemon.cards = [cardFor()];
    await readShelf();
    expect(standOf(ID)).toEqual({ who: ID });
  });

  it("keeps one who cannot be drawn away until another version of her comes", async () => {
    const daemon = fakeDaemon();
    await opens();
    troubled(ID, "broken");
    await readShelf();
    expect(standOf(ID).why).toBe("broken");
    daemon.cards = [cardFor(undefined, { digest: "another" })];
    await readShelf();
    expect(standOf(ID)).toEqual({ who: ID });
  });

  it("reads the numbers of another version again, and those of the same one once", async () => {
    const daemon = fakeDaemon();
    await opens();
    await fetchManifest(ID);
    await readShelf();
    expect(daemon.asked).toEqual([`${ID}/${MANIFEST}`]);
    daemon.cards = [cardFor(undefined, { digest: "another" })];
    await readShelf();
    expect(daemon.asked).toHaveLength(2);
  });
});

describe("the next start", () => {
  it("knows her before the service has said anything", async () => {
    fakeDaemon();
    await opens();
    end?.();
    resetShelf();
    expect(useShelf.getState().reading).toBe("not_yet");
    expect(standOf(ID)).toEqual({ who: ID });
  });

  it("keeps her even when the service stays away", async () => {
    const daemon = fakeDaemon();
    await opens();
    end?.();
    resetShelf();
    daemon.away = true;
    await opens();
    await vi.advanceTimersByTimeAsync(LATE_MS * 2);
    expect(standOf(ID)).toEqual({ who: ID });
  });

  it("does not remember her any more once one of the fourteen is worn", async () => {
    fakeDaemon();
    await opens();
    wears("glass");
    end?.();
    resetShelf();
    expect(useShelf.getState().cards).toEqual([]);
  });

  it("takes nothing from a storage that holds something else", () => {
    for (const kept of ["{", "null", "[]", JSON.stringify({ card: { id: "flock" }, manifest: manifestFor() }), JSON.stringify({ card: cardFor(), manifest: { id: ID } })]) {
      window.localStorage.setItem("athena.lumen.worn", kept);
      resetShelf();
      expect(useShelf.getState().cards).toEqual([]);
    }
  });
});

it("tells once that there is anybody beside the fourteen", async () => {
  const daemon = fakeDaemon([]);
  const go = vi.fn();
  whenSomebody(go);
  await opens("flock");
  expect(go).not.toHaveBeenCalled();
  daemon.cards = [cardFor()];
  await readShelf();
  await readShelf();
  expect(go).toHaveBeenCalledTimes(1);
});
