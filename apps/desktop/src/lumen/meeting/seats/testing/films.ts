// Her films for tests: nothing is fetched and nothing unpacked, but every picture that is open is counted, so a
// test can say that all of them were given back.

import { vi } from "vitest";
import { shelf } from "../shelf";

export interface FakeFilms {
  /** The addresses that were asked for, in order. */
  asked: string[];
  /** The pictures that are open: how wide each of them is. */
  open: Map<ImageBitmap, number>;
}

interface Way {
  /** What stands in the address of films that cannot be had. */
  missing?: readonly string[];
  /** How many ms each film, and each time it is unpacked, takes. */
  late?: () => number;
}

export function fakeFilms({ missing = [], late }: Way = {}): FakeFilms {
  shelf.clear(); // what a test before this one left there
  const films: FakeFilms = { asked: [], open: new Map() };
  const wait = () => (late ? new Promise((done) => setTimeout(done, late())) : Promise.resolve());
  vi.stubGlobal("fetch", async (address: string) => {
    films.asked.push(address);
    await wait();
    return { ok: !missing.some((part) => address.includes(part)), blob: async () => new Blob() };
  });
  vi.stubGlobal("createImageBitmap", async (_file: Blob, ...how: unknown[]) => {
    const [x, , w, h] = how as number[];
    const size = typeof x === "number" ? { width: w!, height: h! } : sizeOf(how[0] as ImageBitmapOptions | undefined);
    await wait();
    const map = { ...size, close: () => void films.open.delete(map) } as ImageBitmap;
    films.open.set(map, map.width);
    return map;
  });
  return films;
}

const sizeOf = (how: ImageBitmapOptions = {}) => ({ width: how.resizeWidth ?? 1728, height: how.resizeHeight ?? 2112 });
