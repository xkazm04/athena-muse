// A colour that is only looked at (ADR 0115): a hand that passes shows nothing, one that stays colours the window, and
// React has no part in it.
import { act, render } from "@testing-library/react";
import { Profiler, useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tidy } from "../../testing/tidy";
import type { AthenaForm } from "../meeting/types";
import { useTrying, type Accent } from "../prefs";
import { follow, lookAt, lookAway, useTried } from "./tried";

let drawn = 0;
function Window({ kept, on, form }: { kept: Accent; on?: boolean; form: AthenaForm }) {
  const page = useRef<HTMLDivElement>(null);
  useTried(page, { accent: kept, form }, on);
  return <div ref={page} id="page" />;
}
const show = (kept: Accent, on?: boolean, form: AthenaForm = "flock") => (
  <Profiler id="window" onRender={() => void drawn++}>
    <Window kept={kept} on={on} form={form} />
  </Profiler>
);
const page = () => document.getElementById("page")!;
const hue = () => (page().hasAttribute("data-accent") ? page().style.getPropertyValue("--lm-own-hue") : "own");
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  drawn = 0;
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame", "performance"] });
});
tidy();
afterEach(() => {
  lookAway();
  vi.useRealTimers();
});

describe("a colour that is tried on", () => {
  it("is worn over the kept one, and leaves it as it was, without a thing being drawn again", async () => {
    render(show(200));
    expect(hue()).toBe("200");
    lookAt(86);
    await pass(100);
    expect(hue()).toBe("86");
    lookAt("own");
    await pass(100);
    expect(hue()).toBe("own");
    lookAt(null);
    await pass(100);
    expect(hue()).toBe("200");
    expect(drawn).toBe(1);
  });

  it("shows nothing of what a hand only passes, and does not go back between two neighbours", async () => {
    render(show("own"));
    const seen: string[] = [];
    const off = useTrying.subscribe(() => seen.push(hue()));
    for (const accent of [12, 40, 86]) {
      lookAt(accent);
      await pass(30);
      lookAt(null);
    }
    lookAt(150);
    await pass(100);
    lookAt(null);
    lookAt(200);
    await pass(100);
    off();
    expect(seen).toEqual(["150", "200"]);
  });

  it("follows the bead with every second picture, and ends where the bead does", async () => {
    render(show("own"));
    const seen: string[] = [];
    const off = useTrying.subscribe(() => seen.push(hue()));
    for (let deg = 100; deg < 110; deg++) {
      follow(deg);
      await pass(16);
    }
    await pass(64);
    off();
    expect(seen.length).toBeLessThanOrEqual(6);
    expect(seen.at(-1)).toBe("109");
  });

  it("is over at once when it is taken away, whatever was still to come", async () => {
    render(show("own"));
    follow(100);
    follow(120);
    lookAt(30);
    lookAway();
    expect(hue()).toBe("own");
    await pass(200);
    expect(hue()).toBe("own");
  });

  it("is what her form brings where the person has none, and no choice of theirs is lost to it", async () => {
    const { rerender } = render(show("own", true, "battoulah"));
    expect(hue()).toBe("300");
    lookAt(86);
    await pass(100);
    expect(hue()).toBe("86");
    lookAt(null);
    await pass(100);
    expect(hue()).toBe("300");
    rerender(show(200, true, "battoulah"));
    expect(hue()).toBe("200");
    lookAt("own");
    await pass(100);
    expect(hue()).toBe("300");
    rerender(show("own", false, "battoulah"));
    expect(hue()).toBe("own");
    lookAway();
    rerender(show("own", true, "stone"));
    expect(hue()).toBe("own");
  });

  it("reaches no page that wears a project's colour, and takes the kept one off there", async () => {
    const { rerender } = render(show(200));
    rerender(show(200, false));
    expect(hue()).toBe("own");
    lookAt(86);
    await pass(100);
    expect(hue()).toBe("own");
    rerender(show(200, true));
    expect(hue()).toBe("86");
  });
});
