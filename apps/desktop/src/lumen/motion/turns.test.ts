import { act, render } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { afterStanding, Later, pageComes, pageGoes, readBehind, resetTurns } from "./turns";

let done: string[] = [];
const does = (name: string) => afterStanding(() => done.push(name));
/** One picture after the other, 16 ms each. */
const pictures = (n: number) => vi.advanceTimersByTimeAsync(n * 17);

beforeEach(() => {
  vi.useFakeTimers();
  resetTurns();
  done = [];
});
afterEach(() => vi.useRealTimers());

describe("what waits until a page stands", () => {
  it("is done at once when no page is on its way", () => {
    does("read");
    expect(done).toEqual(["read"]);
  });

  it("is done when the last part has come, one a picture, in the order it was asked for", async () => {
    pageGoes();
    pageComes(0.8);
    ["ways", "friends", "devices"].forEach(does);
    await vi.advanceTimersByTimeAsync(799);
    expect(done).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toEqual(["ways"]);
    does("asked while they go");
    await pictures(1);
    expect(done).toEqual(["ways", "friends"]);
    await pictures(3);
    expect(done).toEqual(["ways", "friends", "devices", "asked while they go"]);
  });

  it("is not a read of what the page has nothing of yet", async () => {
    pageComes(0.8);
    readBehind(false, () => done.push("new"));
    readBehind(true, () => done.push("renewed"));
    const off = readBehind(true, () => done.push("left"));
    off();
    expect(done).toEqual(["new"]);
    await vi.advanceTimersByTimeAsync(800);
    expect(done).toEqual(["new", "renewed"]);
  });

  it("counts from when the page before begins to fade", async () => {
    let fades!: () => void;
    pageComes(0.5, new Promise<void>((r) => (fades = r)));
    does("read");
    await vi.advanceTimersByTimeAsync(2000);
    expect(done).toEqual([]);
    fades();
    await vi.advanceTimersByTimeAsync(500);
    expect(done).toEqual(["read"]);
  });

  it("goes on waiting when another page is wanted, and is not done when it was called off", async () => {
    pageComes(0.5);
    const off = does("the page's own");
    does("everybody's");
    await vi.advanceTimersByTimeAsync(300);
    pageGoes();
    off();
    await vi.advanceTimersByTimeAsync(1000);
    pageComes(0.5);
    await vi.advanceTimersByTimeAsync(499);
    expect(done).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toEqual(["everybody's"]);
  });

  it("is done when the page that was wanted was taken back, and not between two that are", async () => {
    const back = pageGoes();
    does("read");
    back();
    const again = pageGoes(); // in the same moment: another address
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toEqual([]);
    again();
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toEqual(["read"]);
  });

  it("does not wait where nothing moves, nor for a picture in a window nobody sees", async () => {
    vi.stubGlobal("requestAnimationFrame", () => 0);
    pageGoes();
    ["a", "b"].forEach(does);
    pageComes(0);
    expect(done).toEqual(["a"]);
    await vi.advanceTimersByTimeAsync(120);
    expect(done).toEqual(["a", "b"]);
    vi.unstubAllGlobals();
  });
});

describe("a dear piece of a page", () => {
  const page = () => ["c", "a", "b"].map((name) => createElement(Later, { key: name, order: name.charCodeAt(0), room: "-", children: name }));
  const next = (n = 1) => act(async () => void (await pictures(n)));

  it("has a picture of its own after the page's first, the lowest order first, while the parts come in", async () => {
    pageGoes();
    const { container } = render(createElement("p", null, page()));
    pageComes(0.8);
    expect(container.textContent).toBe("---");
    await next();
    expect(container.textContent).toBe("-a-");
    await next();
    expect(container.textContent).toBe("-ab");
    await next();
    expect(container.textContent).toBe("cab");
  });

  it("is there at once on a page that stands, and where nothing moves", () => {
    const { container } = render(createElement("p", null, page()));
    expect(container.textContent).toBe("cab");
  });

  it("is forgotten with its page", async () => {
    pageGoes();
    const { container, unmount } = render(createElement("p", null, page()));
    unmount();
    const { container: other } = render(createElement("p", null, createElement(Later, { order: 9, children: "z" })));
    await next(2);
    expect([container.textContent, other.textContent]).toEqual(["", "z"]);
  });
});
