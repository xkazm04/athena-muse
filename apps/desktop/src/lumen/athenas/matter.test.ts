// @vitest-environment node
// The scripts that find somebody in a picture and draw them (public/athenas/matter). What needs a card or a canvas is
// looked at in Chrome; here is everything that is only numbers, with pictures nobody drew. SIMULATED: a few hundred dots
// in the shape of a head.

import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { runInThisContext } from "node:vm";
import { beforeAll, describe, expect, it } from "vitest";

interface Picture {
  w: number;
  h: number;
  data: Uint8ClampedArray;
}
type Work<T> = Generator<void, T, void>;
interface Ember {
  x: number;
  y: number;
}
interface Places {
  eyes: { x: number[]; rim: number[]; shut: number[]; iris: [number, number, number] }[];
  mouth: { x: number[]; seam: number[]; end: number };
  chin: number[];
}
interface Own {
  calmly<T>(work: Work<T>, how?: { signal?: AbortSignal }): Promise<T>;
  lightOf(p: Picture): Work<Float32Array>;
  embersIn(p: Picture, light: Float32Array): Work<Ember[] | null>;
  fitsOf(p: Picture): Work<{ x: number; y: number; w: number; h: number }>;
  faceOf(first: Picture, second: Picture, made: object): Work<{ places: Places; mute: boolean }>;
  zipped(files: Record<string, Uint8Array>): Uint8Array;
}
interface Kit {
  offTheGround(data: Uint8ClampedArray, seat: object, film: object, ground: readonly number[]): Work<void>;
  whole<T>(work: Work<T>): T;
}

const HERE = fileURLToPath(new URL("../../../public/athenas/matter/", import.meta.url));
let own: Own;
let matter: { files: string[]; making: string[]; make: { WHY: string[] } };
let film: Kit;

beforeAll(() => {
  const page = globalThis as unknown as { window?: unknown };
  page.window = {};
  const run = (file: string) => void runInThisContext(readFileSync(HERE + file, "utf8"), { filename: file });
  run("being.js");
  matter = (page.window as { Matter: typeof matter }).Matter;
  // the last three of them are of use to a card only
  for (const file of [...matter.files, ...matter.making, "film.js"]) run(file);
  own = (matter as unknown as { own: Own }).own;
  film = (page.window as { FilmKit: Kit }).FilmKit;
});

/** Always the same chance. */
function chance(seed = 7): () => number {
  let n = seed;
  return () => (n = (n * 48271) % 2147483647) / 2147483647;
}
const black = (w = 600, h = 800): Picture => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  return { w, h, data };
};
/** A round light with soft edges. */
function glow({ w, h, data }: Picture, x: number, y: number, r: number, [red, green, blue] = [255, 160, 70]): void {
  for (let b = Math.max(0, Math.floor(y - 3 * r)); b <= Math.min(h - 1, y + 3 * r); b++)
    for (let a = Math.max(0, Math.floor(x - 3 * r)); a <= Math.min(w - 1, x + 3 * r); a++) {
      const v = Math.exp(-((a - x) ** 2 + (b - y) ** 2) / (2 * r * r));
      const i = (b * w + a) * 4;
      for (const [k, c] of [red, green, blue].entries()) data[i + k] = Math.max(data[i + k]!, c! * v);
    }
}
const EYES = [230, 370] as const;
const LINE = 330;
/** The outline of a head and its hair in embers, two irises, two lips. `other`: eyes shut and mouth open. */
function head({ other = false, eyes = true } = {}): Picture {
  const p = black();
  const random = chance();
  for (let i = 0; i < 700; i++) {
    const at = random() * 2 * Math.PI;
    const far = 1 + 0.35 * random();
    glow(p, 300 + 150 * far * Math.cos(at), 360 + 200 * far * Math.sin(at), 1.2);
  }
  for (const x of EYES) {
    for (let k = -4; k <= 4; k++) {
      if (!eyes) continue;
      const bow = 1 - (k / 4) ** 2;
      glow(p, x + k * 8, other ? LINE + 14 * bow : LINE - 16 * bow, 1.4);
    }
    if (!other && eyes) glow(p, x, LINE, 7, [255, 230, 180]);
  }
  for (let k = -5; k <= 5; k++) {
    glow(p, 300 + k * 7, 448, 1.3);
    glow(p, 300 + k * 7, other ? 478 : 460, 1.3);
  }
  return p;
}
const MADE = { pose: "front", crop: "face", eyes: "iris", heart: "none" };
const why = (work: Work<unknown>) =>
  own.calmly(work).then(
    () => "lives",
    (e: { code?: string; of?: string }) => `${e.code} ${e.of}`,
  );

describe("the folder", () => {
  it("is loaded whole, and in files anybody can read", () => {
    const making = readdirSync(`${HERE}making`).map((f) => `making/${f}`);
    const there = [...readdirSync(HERE).filter((f) => f.endsWith(".js")), ...making];
    // the door itself, and what films need
    expect([...matter.files, ...matter.making, "being.js", "film.js"].sort()).toEqual(there.sort());
    for (const file of there) {
      const text = readFileSync(HERE + file, "utf8");
      expect(text.startsWith("// "), `${file} says what it is for`).toBe(true);
      expect(Math.max(...text.split("\n").map((l) => l.length)), file).toBeLessThanOrEqual(140);
    }
  });
});

describe("embers", () => {
  it("are counted one by one, each where it is", async () => {
    const p = black();
    const drawn = Array.from({ length: 400 }, (_, i) => ({ x: 60 + (i % 20) * 24, y: 80 + Math.floor(i / 20) * 30 }));
    for (const { x, y } of drawn) glow(p, x, y, 1.6);
    const found = (await own.calmly(own.embersIn(p, await own.calmly(own.lightOf(p)))))!;
    expect(found).toHaveLength(400);
    // the middle of a point is half a point further than its number
    const off = drawn.map(({ x, y }) => Math.min(...found.map((e) => Math.hypot(e.x - x - 0.5, e.y - y - 0.5))));
    expect(Math.max(...off)).toBeLessThan(0.3);
  });

  it("are no longer counted when there are more than anybody could be made of", async () => {
    const p = black(1024, 1024);
    for (let y = 4; y < 1020; y += 6) for (let x = 4; x < 1020; x += 6) p.data.set([255, 200, 90], (y * p.w + x) * 4);
    expect(await own.calmly(own.embersIn(p, await own.calmly(own.lightOf(p))))).toBeNull();
    expect(await why(own.fitsOf(p))).toBe("surface first");
  });
});

describe("whether somebody can come alive from a picture", () => {
  it("frames whoever can, four wide to five high", async () => {
    const frame = await own.calmly(own.fitsOf(head()));
    expect(frame.w / frame.h).toBeCloseTo(0.8, 2);
    expect(frame.x + frame.w / 2).toBeGreaterThan(270);
    expect(frame.x + frame.w / 2).toBeLessThan(330);
  });

  it("says why not, for every reason there is", async () => {
    const white = black();
    white.data.fill(255);
    const cut = head();
    for (let y = 300; y < 700; y++) for (let x = 0; x < 30; x++) cut.data.set([255, 200, 120], (y * cut.w + x) * 4);
    const ball = black();
    glow(ball, 300, 400, 80);
    const few = black();
    for (let i = 0; i < 60; i++) glow(few, 100 + (i % 10) * 40, 200 + Math.floor(i / 10) * 60, 1.5);
    expect(await why(own.fitsOf(white))).toBe("bright first");
    expect(await why(own.fitsOf(cut))).toBe("edge first");
    expect(await why(own.fitsOf(ball))).toBe("surface first");
    expect(await why(own.fitsOf(few))).toBe("sparse first");
    expect(await why(own.faceOf(head(), black(), MADE))).toBe("other second");
    expect(await why(own.faceOf(head({ eyes: false }), head({ eyes: false }), MADE))).toBe("other_eyes second");
    for (const code of ["bright", "edge", "surface", "sparse", "face", "unread", "other", "other_eyes"]) expect(matter.make.WHY).toContain(code);
  });

  it("takes a picture of nothing but specks without falling over them", async () => {
    const p = black(1200, 1200);
    // too faint for an ember, and a hundred and eighty thousand of them
    for (let y = 1; y < 1199; y += 4) for (let x = 1; x < 1199; x += 4) for (const o of [0, 1]) p.data.set([30, 30, 30], ((y + o) * p.w + x + o) * 4);
    expect(await why(own.fitsOf(p))).toMatch(/^(sparse|surface) first$/);
  });
});

describe("where everything of a face is", () => {
  it("finds eyes, mouth and chin in the two pictures", async () => {
    const { places, mute } = await own.calmly(own.faceOf(head(), head({ other: true }), MADE));
    places.eyes.forEach((eye, k) => {
      expect(Math.abs(eye.iris[0] - EYES[k]!), "iris across").toBeLessThan(8);
      expect(Math.abs(eye.iris[1] - LINE), "iris down").toBeLessThan(10);
      expect(eye.x[0]!).toBeLessThan(EYES[k]!);
      expect(eye.x[1]!).toBeGreaterThan(EYES[k]!);
      expect(eye.rim[4]!, "the open lid is above the shut one").toBeLessThan(eye.shut[4]!);
    });
    expect(mute).toBe(false);
    expect(Math.abs(places.mouth.seam[4]! - 454), "between the lips").toBeLessThan(8);
    expect(places.chin[1]!).toBeGreaterThan(places.mouth.seam[4]!);
    expect(places.mouth.end).toBeGreaterThan(places.chin[1]!);
  });
});

describe("long work", () => {
  function* counting(ms: number, steps: number): Work<number> {
    for (let i = 0; i < steps; i++) {
      const until = performance.now() + ms;
      while (performance.now() < until);
      yield;
    }
    return steps;
  }

  it("gives the page its turn in between", async () => {
    let turns = 0;
    const beside = setInterval(() => turns++, 1);
    expect(await own.calmly(counting(2, 40))).toBe(40);
    clearInterval(beside);
    expect(turns).toBeGreaterThan(3);
  });

  it("stops when it is given up", async () => {
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 10);
    await expect(own.calmly(counting(2, 5000), { signal: stop.signal })).rejects.toThrow(/abort/i);
  });
});

describe("the file somebody travels in", () => {
  it("is a zip with nothing in it but its parts", () => {
    const parts = { "manifest.json": new TextEncoder().encode('{"a":1}'), "look.webp": new Uint8Array([1, 2, 3, 250]) };
    const zip = own.zipped(parts);
    const view = new DataView(zip.buffer);
    let at = 0;
    for (const [name, bytes] of Object.entries(parts)) {
      expect(view.getUint32(at, true)).toBe(0x04034b50);
      expect([view.getUint16(at + 8, true), view.getUint32(at + 18, true), view.getUint32(at + 22, true)]).toEqual([0, bytes.length, bytes.length]);
      const from = at + 30 + name.length;
      expect(new TextDecoder().decode(zip.subarray(at + 30, from))).toBe(name);
      expect([...zip.subarray(from, from + bytes.length)]).toEqual([...bytes]);
      at = from + bytes.length;
    }
    // the list at the end begins right after the last part, and the zip ends with it
    expect(view.getUint32(at, true)).toBe(0x02014b50);
    expect(view.getUint32(zip.length - 22 + 16, true)).toBe(at);
    // the sum of `{"a":1}` as Python's zlib works it out
    expect(view.getUint32(14, true)).toBe(0x561bacaf);
  });
});

describe("a seat in the row", () => {
  const FILM = { width: 96, height: 120, columns: 1, moments: 1, rest: 0 };
  const GROUND = [4, 6, 12];
  /** How strong the strongest of a sheet is once it is as small as a seat. */
  function strongest(level: number, seat: object): number {
    const data = new Uint8ClampedArray(FILM.width * FILM.height * 4);
    for (let i = 0; i < data.length; i += 4) {
      const [x, y] = [(i / 4) % FILM.width, Math.floor(i / 4 / FILM.width)];
      const on = x % 2 === 0 && y % 2 === 0 && Math.hypot(x - 48, y - 60) < 30;
      data.set([...GROUND.map((g) => (on ? g + (255 - g) * level : g)), 255], i);
    }
    film.whole(film.offTheGround(data, { reach: 0.3, ...seat }, FILM, GROUND));
    let most = 0;
    for (let y = 40; y < 80; y += 4)
      for (let x = 32; x < 64; x += 4) {
        let sum = 0;
        for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) sum += (data[((y + b) * FILM.width + x + a) * 4]! * data[((y + b) * FILM.width + x + a) * 4 + 3]!) / 255;
        most = Math.max(most, sum / 16);
      }
    return most;
  }

  it("lifts whoever would be a haze in it, and nobody who is strong enough", () => {
    expect(strongest(0.3, { least: 0.2 })).toBeGreaterThan(strongest(0.3, {}) * 1.8);
    expect(strongest(0.9, { least: 0.2 })).toBeCloseTo(strongest(0.9, {}), 5);
  });
});
