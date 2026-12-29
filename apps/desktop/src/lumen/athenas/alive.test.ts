// What the window makes of the answers of public/athenas/matter/making. The scripts are a stand-in here; what they find
// in a picture is tried in matter.test.ts.

import { beforeEach, describe, expect, it, vi } from "vitest";

/** The page brings every script at once. */
const brought: string[] = [];
const appended = vi.spyOn(document.head, "append").mockImplementation((...nodes) => {
  for (const node of nodes) {
    const script = node as HTMLScriptElement;
    brought.push(script.src.split("/athenas/")[1]!);
    expect(script.async, "in the order they were asked for").toBe(false);
    queueMicrotask(() => script.onload?.(new Event("load")));
  }
});

import { lookedBody, notAlive, packageOf, whyNotIn } from "./alive";
import { bringMatter } from "./script";

const unfit = (code: string, of = "first") => Object.assign(new Error("no"), { name: "Unfit", code, of });
const make = { fits: vi.fn(), write: vi.fn() };
const picture = { arrayBuffer: async () => new ArrayBuffer(4) } as unknown as Blob;
const MADE = { recipe: "athena", version: 1, matter: "embers", colour: "ember", pose: "front", crop: "bust", face: "plane", eyes: "iris", heart: "chest" } as const;

beforeEach(() => {
  make.fits.mockReset().mockResolvedValue({ x: 0, y: 0, w: 800, h: 1000 });
  make.write.mockReset().mockResolvedValue({ zip: new Uint8Array([1, 2]) });
  Object.assign(window, { Matter: { files: ["a.js"], making: ["making/b.js"], make } });
});

describe("a picture of a round", () => {
  it("is looked at by the scripts, which come in their order", async () => {
    // the stage has brought the renderer already
    await bringMatter();
    expect(brought).toEqual(["matter/being.js", "matter/a.js"]);
    expect(await whyNotIn(picture)).toBeNull();
    // and nothing runs a second time
    expect(brought).toEqual(["matter/being.js", "matter/a.js", "matter/making/b.js"]);
    expect(appended).toHaveBeenCalledTimes(3);
  });

  it("answers a reason, and nothing else is mistaken for one", async () => {
    make.fits.mockRejectedValue(unfit("edge"));
    expect(await whyNotIn(picture)).toEqual({ why: "edge", of: "first" });
    make.fits.mockRejectedValue(new Error("the canvas is gone"));
    await expect(whyNotIn(picture)).rejects.toThrow("the canvas is gone");
    for (const e of [null, "edge", new Error("edge"), { code: "edge" }]) expect(notAlive(e)).toBeNull();
  });

  it("is told to the daemon with a reason the contract has, and without one it does not have", () => {
    expect(lookedBody("p1", null)).toEqual({ picture_id: "p1", fits: true });
    expect(lookedBody("p1", { why: "sparse", of: "first" })).toEqual({ picture_id: "p1", fits: false, why_not: "sparse" });
    for (const why of ["other", "other_eyes", "unread"] as const) expect(lookedBody("p1", { why, of: "second" })).toEqual({ picture_id: "p1", fits: false });
  });
});

describe("the package", () => {
  it("is written without hues when the picture has none to say", async () => {
    // this page has no canvas, as if it were no picture
    expect((await packageOf(picture, picture, { ...MADE })).type).toBe("application/zip");
    expect(make.write.mock.calls[0]![0]).not.toHaveProperty("hues");
  });

  it("can be given up, and says why when nobody can live in it", async () => {
    const { signal } = new AbortController();
    make.write.mockRejectedValue(unfit("other_eyes", "second"));
    const said = await packageOf(picture, picture, { ...MADE }, signal).catch(notAlive);
    expect(said).toEqual({ why: "other_eyes", of: "second" });
    expect(make.write.mock.calls[0]![0].signal).toBe(signal);
  });
});
