import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { holdPicture, KEPT, usePictureAt } from "./pictures";

const made = vi.fn();
const revoked = vi.fn();
beforeEach(() => {
  let n = 0;
  made.mockReset().mockImplementation(() => `blob:${++n}`);
  revoked.mockReset();
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: made, revokeObjectURL: revoked }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const blob = () => Promise.resolve(new Blob(["x"]));

it("reads a picture once for every place that shows it, and lets the oldest go, never one on screen", async () => {
  const read = vi.fn(blob);
  const [one, two] = [holdPicture("a/shown", read), holdPicture("a/shown", read)];
  expect(await one.url).toBe(await two.url);
  expect(read).toHaveBeenCalledTimes(1);
  one.done();
  one.done(); // said twice, counted once: the other place still shows it

  for (let i = 0; i <= KEPT + 1; i++) {
    const h = holdPicture(`a/${i}`, blob);
    await h.url;
    h.done();
  }
  await Promise.resolve();
  expect(revoked.mock.calls).toEqual([["blob:2"], ["blob:3"]]); // the two oldest; not the one shown, blob:1
  two.done();
});

it("asks again for a picture that was refused", async () => {
  const read = vi.fn<() => Promise<Blob>>().mockRejectedValueOnce(new Error("no")).mockImplementation(blob);
  expect(await holdPicture("b/x", read).url).toBeNull();
  expect(await holdPicture("b/x", read).url).toMatch(/^blob:/);
});

it("shows nothing until the picture is read", async () => {
  const Shown = () => <p>{usePictureAt("c/x", blob) ?? "none"}</p>;
  render(<Shown />);
  expect(screen.getByText("none")).toBeTruthy();
  await act(async () => undefined);
  expect(screen.getByText(/^blob:/)).toBeTruthy();
});
