// The row in which the person chooses her form (ADR 0109): one tab stop and the usual keys, a hand that has
// to stay before it means anything, a seat that is there without her film, and nothing left behind.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Seats, type SeatsProps } from "./Seats";
import { KEEPS_MS, shelf } from "./seats/shelf";
import { fakeFilms } from "./seats/testing/films";
import type { AthenaForm } from "./types";

const FORMS = [
  { id: "flock", name: "Flock" },
  { id: "glass", name: "Glass" },
  { id: "sky", name: "Sky" },
  { id: "stone", name: "Stone" },
  { id: "ink", name: "Ink" },
] as const satisfies SeatsProps["forms"];

const told = { near: vi.fn(), tried: vi.fn(), stepped: vi.fn(), hang: vi.fn() };
const row = (more: Partial<SeatsProps> = {}) => (
  <Seats forms={FORMS} light="night" chosen="sky" tried={null} calm={false} label="Her forms" use="This one" onNear={told.near} onTry={told.tried} onHang={told.hang} {...more} />
);

/** Time goes on, and everything that waits for a picture or a film gets it. */
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const seat = (name: string) => screen.getByRole("radio", { name: new RegExp(`^${name}`) });
const names = (of: (el: HTMLElement) => boolean) => screen.getAllByRole("radio").filter(of).map((el) => el.dataset.card);
const stops = () => names((el) => el.tabIndex === 0);
const near = () => names((el) => el.dataset.near !== undefined);
const hung = () => (told.hang.mock.lastCall![0] as Parameters<SeatsProps["onHang"]>[0]).map((s) => s.id);
const press = (key: string, more = {}) => fireEvent.keyDown(document.activeElement!, { key, ...more });

/** jsdom has no PointerEvent: a mouse event of the pointer's name. */
function hand(name: string | null, x = 0) {
  const event = new MouseEvent(name ? "pointermove" : "pointerout", { bubbles: true, clientX: x, clientY: 5 });
  act(() => void (name ? seat(name) : screen.getByRole("radiogroup")).dispatchEvent(event));
}

let films: ReturnType<typeof fakeFilms>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1280);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(245);
  films = fakeFilms();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const f of Object.values(told)) f.mockReset();
});

describe("the row of her forms", () => {
  it("is a group of choices with a name, and says which one is on the stage and what a touch on her seat does", () => {
    render(row());
    expect(screen.getByRole("radiogroup", { name: "Her forms" })).toBeTruthy();
    expect(screen.getAllByRole("radio").map((el) => el.getAttribute("aria-checked"))).toEqual(["false", "false", "true", "false", "false"]);
    expect(screen.getByRole("radio", { name: "Sky This one" })).toBe(seat("Sky"));
    expect(screen.getByRole("radio", { name: "Glass" })).toBe(seat("Glass"));
  });

  it("says in which light it hangs: by night she is laid over the ground as light, by day as ink", () => {
    const light = () => screen.getByRole("radiogroup").parentElement!.dataset.light;
    const { rerender } = render(row());
    expect(light()).toBe("night");
    rerender(row({ light: "day" }));
    expect(light()).toBe("day");
  });

  it("calls the one that is touched, and the one on the stage too", () => {
    render(row());
    fireEvent.click(seat("Ink"));
    fireEvent.click(seat("Sky"));
    expect(told.tried.mock.calls).toEqual([["ink"], ["sky"]]);
  });

  describe("with the keyboard", () => {
    it("is one stop, on the one who is chosen, or else on the first", () => {
      const { rerender } = render(row());
      expect(stops()).toEqual(["sky"]);
      rerender(row({ chosen: null }));
      expect(stops()).toEqual(["flock"]);
    });

    it("goes from one to the next with the arrows, around both ends, and to the ends with Home and End", () => {
      render(row());
      act(() => seat("Sky").focus());
      const way = ["ArrowRight", "ArrowRight", "ArrowRight", "ArrowLeft", "Home", "End", "ArrowUp", "ArrowDown"].map((key) => {
        press(key);
        return (document.activeElement as HTMLElement).dataset.card;
      });
      expect(way).toEqual(["stone", "ink", "flock", "ink", "flock", "ink", "stone", "ink"]);
      expect(stops()).toEqual(["ink"]);
      expect(told.tried).not.toHaveBeenCalled();
    });

    it("calls the next one with an arrow where there is a stage, as the page does without the focus", () => {
      render(row({ onStep: told.stepped }));
      act(() => seat("Sky").focus());
      for (const key of ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"]) press(key);
      expect(told.stepped.mock.calls.flat()).toEqual([1, -1, 1, -1]);
      expect(document.activeElement).toBe(seat("Sky"));
    });

    it("goes with whoever is meant, on her way or on the stage, and only while it is in the row", () => {
      const { rerender } = render(row());
      const at = () => (document.activeElement as HTMLElement).dataset.card;
      rerender(row({ near: "stone" }));
      expect(at()).toBeUndefined();
      rerender(row());
      act(() => seat("Sky").focus());
      rerender(row({ near: "stone" }));
      expect(at()).toBe("stone");
      expect(stops()).toEqual(["stone"]);
      rerender(row({ tried: "ink" }));
      expect(at()).toBe("ink");
      rerender(row({ chosen: "ink" }));
      expect(at()).toBe("ink");
      rerender(row({ chosen: "glass" }));
      expect(at()).toBe("glass");
    });

    it("goes the other way where the words run from right to left", () => {
      render(<div style={{ direction: "rtl" }}>{row()}</div>);
      act(() => seat("Sky").focus());
      press("ArrowRight");
      expect(document.activeElement).toBe(seat("Glass"));
    });

    it("comes back to the chosen one after it has left the row", () => {
      render(row());
      act(() => seat("Sky").focus());
      press("End");
      act(() => (document.activeElement as HTMLElement).blur());
      expect(stops()).toEqual(["sky"]);
    });

    it("keeps its own keys, and leaves all others to the page", () => {
      const page = vi.fn();
      render(<div onKeyDown={(e) => page(e.key)}>{row()}</div>);
      act(() => seat("Sky").focus());
      press("ArrowRight");
      press("Home");
      press("ArrowLeft", { ctrlKey: true });
      press("Escape");
      press("a");
      expect(page.mock.calls.flat()).toEqual(["ArrowLeft", "Escape", "a"]);
    });
  });

  describe("under a hand", () => {
    it("tells of a hand that stays, and at once when it has gone", async () => {
      render(row());
      hand("Glass", 1);
      expect(near()).toEqual(["glass"]);
      await pass(60);
      hand("Stone", 2);
      await pass(100);
      expect(told.near).not.toHaveBeenCalled();
      await pass(20);
      expect(told.near.mock.calls).toEqual([["stone"]]);
      hand(null);
      expect(near()).toEqual([]);
      expect(told.near.mock.calls).toEqual([["stone"], [null]]);
    });

    it("means the same seat for as long as the hand does not move, whatever moves under it", () => {
      render(row());
      hand("Glass", 1);
      hand("Stone", 1);
      expect(near()).toEqual(["glass"]);
    });

    it("shows whom the page means before whom the hand is on, and does not tell the page what it said itself", async () => {
      const { rerender } = render(row({ near: "ink" }));
      await pass(300);
      expect(near()).toEqual(["ink"]);
      expect(told.near).not.toHaveBeenCalled();
      hand("Glass", 1);
      expect(near()).toEqual(["ink"]);
      rerender(row({ near: null }));
      expect(near()).toEqual(["glass"]);
    });
  });

  describe("on the line", () => {
    it("hangs up one after the other, each where the page can bend the line over her", async () => {
      render(row());
      await pass(150);
      expect(hung()).toEqual(["flock", "glass", "sky"]);
      await pass(3000);
      expect(hung()).toEqual(["flock", "glass", "sky", "stone", "ink"]);
      const xs = (told.hang.mock.lastCall![0] as { x: number }[]).map((s) => s.x);
      expect(xs[2]).toBeCloseTo(640, 0);
      expect([...xs].sort((a, b) => a - b)).toEqual(xs);
    });

    it("says how near a hand is, and is at rest again after it has gone", async () => {
      render(row());
      await pass(3000);
      hand("Glass", 1);
      await pass(1500);
      const all = told.hang.mock.lastCall![0] as { id: AthenaForm; w: number; near: number }[];
      expect(all.map((s) => s.near)).toEqual([0, 1, 0, 0, 0]);
      expect(all[1]!.w).toBeGreaterThan(all[3]!.w * 1.4);
      hand(null);
      await pass(2000);
      told.hang.mockClear();
      await pass(1000);
      expect(told.hang).not.toHaveBeenCalled();
    });

    it("has nobody before it is hung up, and nobody when it has gone", async () => {
      const { rerender } = render(row({ at: "up" }));
      await pass(1000);
      expect(hung()).toEqual([]);
      rerender(row({ at: "down" }));
      await pass(3000);
      expect(hung()).toHaveLength(5);
      rerender(row({ at: "gone" }));
      await pass(50);
      expect(hung()).toEqual([]);
      // as far as they have to go up, until the last name is behind the line
      expect(screen.getByRole("radiogroup").parentElement!.style.getPropertyValue("--lm-seats-height")).toBe("245px");
    });

    it("is there at once for whoever asked for less movement", async () => {
      render(row({ calm: true }));
      await pass(0);
      expect(hung()).toHaveLength(5);
      told.hang.mockClear();
      hand("Glass", 1);
      const all = told.hang.mock.calls[0]![0] as { near: number }[];
      expect(all.map((s) => s.near)).toEqual([0, 1, 0, 0, 0]);
    });

    it("has as many seats as there are forms", async () => {
      const { rerender } = render(row());
      await pass(3000);
      rerender(row({ forms: FORMS.slice(0, 2), chosen: "flock" }));
      await pass(1000);
      expect(hung()).toEqual(["flock", "glass"]);
    });
  });

  it("keeps the seat and the name of one whose film cannot be had", async () => {
    vi.unstubAllGlobals();
    fakeFilms({ missing: ["glass"] });
    render(row());
    await pass(1000);
    expect(names((el) => el.dataset.empty !== undefined)).toEqual(["glass"]);
    expect(seat("Glass").textContent).toContain("Glass");
    expect(hung()).toContain("glass");
  });

  it("brings the films of another light, and gives back those of the one before", async () => {
    const { rerender } = render(row());
    await pass(3000);
    rerender(row({ light: "day" }));
    await pass(3000);
    expect(films.asked).toHaveLength(10);
    expect(films.asked[9]).toMatch(/ink-day\.webp$/);
    // the small ones stay a while for the next row (seats/shelf.ts)
    await pass(KEEPS_MS);
    expect(films.open.size).toBe(5);
  });

  it("leaves nothing behind", async () => {
    const { unmount } = render(row());
    await pass(200);
    hand("Glass", 1);
    unmount();
    expect(hung()).toEqual([]);
    told.near.mockClear();
    told.hang.mockClear();
    await pass(3000);
    shelf.clear(); // what stays for the next row (seats/shelf.ts)
    expect(films.open.size).toBe(0);
    expect(told.near).not.toHaveBeenCalled();
    expect(told.hang).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("those beside the fourteen", () => {
  const EVIL = '<img src=x onerror="document.title=1">';
  const OWN = [
    { id: "x-000000000001", name: EVIL },
    { id: "x-000000000002", name: "W".repeat(40) },
  ];
  const more = [
    { id: "shelf", name: "More Athenas", mark: "…", onOpen: vi.fn() },
    { id: "make", name: "Make your own", mark: "+", onOpen: vi.fn() },
  ];
  const lead = (name: string) => screen.getByRole("button", { name });
  beforeEach(() => more.forEach((m) => m.onOpen.mockReset()));

  it("have a stranger's name as text and as nothing else", () => {
    render(row({ forms: [...FORMS, ...OWN] }));
    const [evil, wide] = OWN.map((o) => screen.getByRole("radio", { name: o.name }));
    expect(document.querySelector("img")).toBeNull();
    expect(evil!.querySelector("bdi")!.textContent).toBe(EVIL);
    // what is cut in the row can be read under the hand
    expect(wide!.title).toBe("W".repeat(40));
    expect(seat("Glass").title).toBe("");
  });

  it("are chosen like the others", () => {
    render(row({ forms: [...FORMS, ...OWN] }));
    fireEvent.click(screen.getByRole("radio", { name: OWN[1]!.name }));
    expect(told.tried).toHaveBeenCalledWith(OWN[1]!.id);
  });

  it("are followed by seats that lead elsewhere: no part of the choice, each a stop for the Tab key", async () => {
    render(row({ forms: [...FORMS, ...OWN], more }));
    const group = screen.getByRole("radiogroup");
    expect(screen.getAllByRole("radio")).toHaveLength(FORMS.length + OWN.length);
    for (const m of more) {
      expect(group.contains(lead(m.name))).toBe(false);
      expect(lead(m.name).tabIndex).toBe(0);
    }
    fireEvent.click(lead("Make your own"));
    expect(more[1]!.onOpen).toHaveBeenCalledOnce();
    expect(told.tried).not.toHaveBeenCalled();
  });

  it("let the arrows go round among those who can be chosen, and not into the seats after them", () => {
    render(row({ forms: [...FORMS, ...OWN], more }));
    act(() => screen.getByRole("radio", { name: OWN[1]!.name }).focus());
    press("ArrowRight");
    expect(document.activeElement).toBe(seat("Flock"));
    press("End");
    expect((document.activeElement as HTMLElement).dataset.card).toBe(OWN[1]!.id);
  });

  it("nobody's files are fetched for a hand on a seat that leads elsewhere", async () => {
    render(row({ more }));
    const event = new MouseEvent("pointermove", { bubbles: true, clientX: 9, clientY: 5 });
    act(() => void lead("More Athenas").dispatchEvent(event));
    await pass(400);
    expect(lead("More Athenas").hasAttribute("data-near")).toBe(true);
    expect(told.near).not.toHaveBeenCalled();
  });
});
