// A design's pictures: each read once however often it is shown, two at a time, and again after a failure.
import { expect, it, vi } from "vitest";
import type { PictureRef } from "../../lib/contract";
import { picturesOf } from "./pictures";

const ref = (n: number): PictureRef => ({ src: `/p/${n}`, alt: "(Simulated) a sea", origin: "generated" });
const never = new AbortController().signal;

it("reads each picture once, for every place that shows it", async () => {
  const read = vi.fn(async (p: PictureRef) => new Blob([p.src]));
  const load = picturesOf(read);
  const [card, page] = await Promise.all([load(ref(1), never), load(ref(1), never)]);
  expect(card).toBe(page);
  await load(ref(2), never);
  expect(read).toHaveBeenCalledTimes(2);
});

it("reads two at a time, so a design of many areas does not take the window", async () => {
  const done: (() => void)[] = [];
  const read = vi.fn(() => new Promise<Blob>((r) => done.push(() => r(new Blob()))));
  const load = picturesOf(read);
  const all = [1, 2, 3, 4, 5].map((n) => load(ref(n), never));
  await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  done[0]!();
  await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(3));
  for (let i = 1; i < 5; i++) {
    await vi.waitFor(() => expect(done.length).toBeGreaterThan(i));
    done[i]!();
  }
  await Promise.all(all);
  expect(read).toHaveBeenCalledTimes(5);
});

it("reads one that failed again when it is next shown", async () => {
  const read = vi.fn(async () => new Blob()).mockRejectedValueOnce(new Error("gone"));
  const load = picturesOf(read);
  await expect(load(ref(1), never)).rejects.toThrow("gone");
  await expect(load(ref(1), never)).resolves.toBeInstanceOf(Blob);
});
