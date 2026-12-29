// Her films, unpacked a few at a time and away from the page (ADR 0109).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Done, type Job, unpack, Unpacker } from "./unpack";

/** The worker's side, which answers when the test says so. */
class Other {
  static all: Other[] = [];
  onmessage: ((e: MessageEvent<Done>) => void) | null = null;
  onerror: (() => void) | null = null;
  jobs: Job[] = [];
  terminate = vi.fn();
  constructor() {
    Other.all.push(this);
  }
  postMessage(job: Job) {
    this.jobs.push(job);
  }
  async answer(got: unknown = { cut: null, film: { width: 1 } }) {
    const { id } = this.jobs.shift()!;
    this.onmessage?.({ data: { id, got } } as MessageEvent<Done>);
    await settled();
  }
}
const settled = () => new Promise<void>((done) => setTimeout(done, 0));
const file = (name: string) => Object.assign(new Blob(), { name });
const namesOf = (jobs: Job[]) => jobs.map((j) => (j.file as Blob & { name: string }).name);
const always = () => true;

beforeEach(() => {
  Other.all = [];
  vi.stubGlobal("Worker", Other);
});
afterEach(() => vi.unstubAllGlobals());

describe("the films", () => {
  it("are unpacked three at a time, and one a hand is on goes before those that wait", async () => {
    const all = new Unpacker();
    for (const name of ["a", "b", "c", "d", "e"]) void all.run(file(name), {}, always);
    void all.run(file("hand"), {}, always, true);
    await settled();
    const [other] = Other.all;
    expect(namesOf(other!.jobs)).toEqual(["a", "b", "c"]);
    await other!.answer();
    expect(namesOf(other!.jobs)).toEqual(["b", "c", "hand"]);
    await other!.answer();
    expect(namesOf(other!.jobs)).toEqual(["c", "hand", "d"]);
  });

  it("are left out when nobody wants them by the time it is their turn", async () => {
    const all = new Unpacker();
    let wanted = true;
    for (const name of ["a", "b", "c"]) void all.run(file(name), {}, always);
    const late = all.run(file("d"), {}, () => wanted);
    void all.run(file("e"), {}, always);
    wanted = false;
    await settled();
    await Other.all[0]!.answer();
    expect(await late).toBeNull();
    expect(namesOf(Other.all[0]!.jobs)).toEqual(["b", "c", "e"]);
  });

  it("are unpacked by the page when the worker cannot be had, those it was asked for too", async () => {
    const made = vi.fn<(file: Blob, ...how: unknown[]) => Promise<ImageBitmap>>(async () => ({ width: 7 }) as ImageBitmap);
    vi.stubGlobal("createImageBitmap", made);
    const all = new Unpacker();
    const asked = all.run(file("a"), { film: [10, 20] }, always);
    await settled();
    Other.all[0]!.onerror!();
    expect(await asked).toEqual({ cut: null, film: { width: 7 } });
    expect(made.mock.calls[0]![1]).toMatchObject({ resizeWidth: 10, resizeHeight: 20 });
    expect(await all.run(file("b"), { cut: [1, 2, 3, 4] }, always)).toEqual({ cut: { width: 7 }, film: null });
    expect(made.mock.calls[1]!.slice(1)).toEqual([1, 2, 3, 4]);
  });

  it("are decoded once, also when a moment and the whole of them are wanted", async () => {
    const [whole, piece, small] = [1728, 288, 864].map((width) => ({ width, close: vi.fn() }));
    const made = vi.fn(async (from: unknown, ...how: unknown[]) => (from !== whole ? whole : typeof how[0] === "number" ? piece : small));
    vi.stubGlobal("createImageBitmap", made);
    const from = file("a");
    expect(await unpack(from, { cut: [1, 2, 3, 4], film: [864, 1056] })).toEqual({ cut: piece, film: small });
    expect(made.mock.calls.filter(([what]) => what === from)).toHaveLength(1);
    expect(whole!.close).toHaveBeenCalledOnce();
    expect(await unpack(from, { cut: [1, 2, 3, 4], film: "whole" })).toEqual({ cut: piece, film: whole });
    expect(whole!.close).toHaveBeenCalledOnce();
  });

  it("need no worker while nothing has to be unpacked", async () => {
    const all = new Unpacker();
    expect(Other.all).toEqual([]);
    void all.run(file("a"), {}, always);
    void all.run(file("b"), {}, always);
    await settled();
    expect(Other.all).toHaveLength(1);
  });

  it("say so when a file is no picture, and leave nobody waiting when the row goes", async () => {
    const all = new Unpacker();
    const broken = all.run(file("a"), {}, always);
    const never = all.run(file("b"), {}, always);
    await settled();
    await Other.all[0]!.answer(null);
    expect(await broken).toBeNull();
    all.dispose();
    expect(await never).toBeNull();
    expect(Other.all[0]!.terminate).toHaveBeenCalledOnce();
  });
});
