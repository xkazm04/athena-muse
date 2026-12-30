// @vitest-environment node
import { existsSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import films from "../films.json";
import { ALL_FORMS } from "../forms";
import type { AthenaForm, BuiltInForm, Light } from "../types";
import { Reel, SMALL, WHOLE } from "./reel";
import { KEEPS_MS, shelf } from "./shelf";
import { fakeFilms } from "./testing/films";
import { Unpacker } from "./unpack";

const LIGHTS: readonly Light[] = ["night", "dusk", "day"];
const REST = films.rest.sky.night;
const reelOf = (form: AthenaForm, light: Light) => new Reel(form, light, new Unpacker());

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("her films", () => {
  it("are there for every form the meeting offers, in every light", () => {
    const missing = ALL_FORMS.flatMap((form) => LIGHTS.map((light) => `${form}-${light}`)).filter((name) => {
      const [form, light] = name.split("-") as [BuiltInForm, Light];
      return !films.rest[form]?.[light] || !existsSync(new URL(`../../../../public/athenas/films/${name}.webp`, import.meta.url));
    });
    expect(missing).toEqual([]);
  });

  it("show the moment she rests at as soon as the file is there, and nothing of what comes before it", async () => {
    const { asked } = fakeFilms();
    const reel = reelOf("sky", "night");
    expect(reel.picture(REST)).toBeNull();
    expect(await reel.load()).toBe(true);
    expect(asked).toEqual([expect.stringMatching(/athenas\/films\/sky-night\.webp$/)]);
    expect(reel.picture(REST)).toMatchObject({ x: 0, y: 0, width: films.width, height: films.height });
    expect(reel.picture(REST - 1)).toBeNull();
  });

  it("give every moment once they are unpacked, as large as they were asked for", async () => {
    fakeFilms();
    const reel = reelOf("sky", "night");
    await reel.load();
    await reel.open(SMALL);
    // the eighth moment is the second in the second row
    expect(reel.picture(7)).toMatchObject({ x: films.width / 2, y: films.height / 2, width: films.width / 2 });
    await reel.open(WHOLE);
    expect(reel.picture(7)).toMatchObject({ x: films.width, y: films.height, width: films.width });
    await reel.open(SMALL);
    expect(reel.picture(7)).toMatchObject({ width: films.width });
  });

  it("are not there when the file does not come, and nothing breaks", async () => {
    fakeFilms({ missing: ["sky-dusk"] });
    expect(await reelOf("sky", "dusk").load()).toBe(false);
    vi.stubGlobal("fetch", async () => Promise.reject(new Error("no way")));
    const reel = reelOf("sky", "day");
    expect(await reel.load()).toBe(false);
    await reel.open(WHOLE);
    expect(reel.waiting).toBe(false);
    expect(reel.picture(REST)).toBeNull();
  });

  it("keep one picture while she rests, and the small film a while longer; the largest goes at once", async () => {
    vi.useFakeTimers();
    const { open } = fakeFilms();
    const reel = reelOf("sky", "night");
    await reel.load();
    await reel.open(SMALL);
    await reel.open(WHOLE);
    const small = (films.width * films.columns) / 2;
    expect([...open.values()]).toEqual([films.width, small, films.width * films.columns]);
    reel.close();
    expect([...open.values()]).toEqual([films.width, small]);
    await vi.advanceTimersByTimeAsync(KEEPS_MS);
    expect([...open.values()]).toEqual([films.width]);
    reel.dispose();
    shelf.clear();
    expect(open.size).toBe(0);
  });

  it("are read and decoded once for two rows, one after the other, and only in the light that is asked for", async () => {
    const { asked, open } = fakeFilms();
    const decoded = vi.fn(createImageBitmap);
    vi.stubGlobal("createImageBitmap", decoded);
    const files = () => decoded.mock.calls.filter(([from]) => from instanceof Blob).length;
    const row = async (light: Light) => {
      const all = ALL_FORMS.map((form) => reelOf(form, light));
      await Promise.all(all.map((r) => r.load(() => SMALL)));
      await Promise.all(all.map((r) => r.open(SMALL)));
      expect(all.every((r) => r.picture(7) !== null)).toBe(true);
      for (const r of all) r.dispose();
    };
    await row("night");
    await row("night");
    expect([asked.length, files()]).toEqual([ALL_FORMS.length, ALL_FORMS.length]);
    // a moment and a small film of each, and no more than that when the light is another one
    expect(open.size).toBe(2 * ALL_FORMS.length);
    await row("day");
    expect([asked.length, files(), open.size]).toEqual(Array(3).fill(2 * ALL_FORMS.length));
  });

  it("are not given back while one of them runs", async () => {
    vi.useFakeTimers();
    fakeFilms();
    const [runs, rests] = [reelOf("sky", "night"), reelOf("ink", "night")];
    for (const reel of [runs, rests]) {
      await reel.load(() => SMALL);
      await reel.open(SMALL);
    }
    const close = vi.spyOn(runs.picture(7)!.from as ImageBitmap, "close");
    rests.close();
    await vi.advanceTimersByTimeAsync(KEEPS_MS);
    expect(close).not.toHaveBeenCalled();
    runs.close();
    await vi.advanceTimersByTimeAsync(KEEPS_MS);
    expect(close).toHaveBeenCalledOnce();
  });

  it("close what arrives too late", async () => {
    const { open } = fakeFilms();
    const [left, stopped] = [reelOf("sky", "night"), reelOf("ink", "night")];
    const loading = left.load();
    left.dispose();
    expect(await loading).toBe(false);
    await stopped.load();
    const opening = stopped.open(WHOLE);
    expect(stopped.waiting).toBe(true);
    stopped.close();
    await opening;
    expect([...open.values()]).toEqual([films.width]);
  });
});
