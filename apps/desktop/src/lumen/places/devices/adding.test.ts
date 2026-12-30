import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Card, TurnEvent } from "../../../lib/contract";
import type { DevicesView, OverlayState } from "../../../lib/fleet";
import { resetDevicesForTests } from "../../settings/devices/store";
import { failedThere, farOf, setAddingDeps, useAdding, useStopped } from "./adding";

const card = (id: string, tool: string) => ({ id, action: "setup_act", state: "waiting", args: { tool } }) as unknown as Card;
const start = (simulated: boolean) => ({ type: "start", simulated }) as TurnEvent;
const text = (delta: string) => ({ type: "text", delta }) as TurnEvent;

let turns: TurnEvent[][];
let bodies: object[];
let road: OverlayState;

beforeEach(() => {
  [turns, bodies, road] = [[], [], "absent"];
  setAddingDeps({
    open: vi.fn(async () => ({})),
    stream: async (body, on) => {
      bodies.push(body);
      for (const e of turns.shift() ?? []) on(e);
    },
    look: async () => void (road = "logged_out"),
    overlay: () => road,
    door: () => false,
    sleep: async () => undefined,
    card: () => undefined,
    waits: () => undefined,
  });
});
afterEach(() => {
  useAdding.getState().end();
  setAddingDeps({});
  resetDevicesForTests();
});

describe("a device added with her", () => {
  it("begins at the press, tells her which device, and goes on by herself once a signed step did its work", async () => {
    turns = [[start(false), text("First "), text("the road."), { type: "card", card: card("c1", "install_overlay") } as TurnEvent], [start(false), text("Now sign in.")]];
    await useAdding.getState().begin("phone");
    expect(bodies[0]).toEqual({ text: "Set up my phone" });
    expect(useAdding.getState()).toMatchObject({ step: { id: "c1", tool: "install_overlay" }, busy: false, failed: null, byHand: false });
    await useAdding.getState().signed();
    expect(road).toBe("logged_out");
    expect(bodies[1]).toEqual({ start: true });
    expect(useAdding.getState().said).toEqual([{ who: "her", text: "First the road." }, { who: "her", text: "Now sign in." }]);
  });

  it("goes on once for one signature", async () => {
    turns = [[start(false), text("Sign."), { type: "card", card: card("c1", "open_pairing") } as TurnEvent], [start(false), text("Open.")], [text("Twice.")]];
    await useAdding.getState().begin("pc");
    await Promise.all([useAdding.getState().signed(), useAdding.getState().signed()]);
    expect(bodies).toHaveLength(2);
  });

  it("says why it failed, and only then may it be done by hand", async () => {
    setAddingDeps({ open: async () => Promise.reject(new Error("no")) });
    await useAdding.getState().begin("phone");
    expect(useAdding.getState()).toMatchObject({ busy: false, failed: { by: "refused", words: "no" }, byHand: false });
    useAdding.getState().hand();
    expect(useAdding.getState().byHand).toBe(true);
  });

  it("takes up a step that already waits: she files no second one", async () => {
    setAddingDeps({ open: async () => ({}), stream: async (_, on) => [start(true), text("It waits.")].forEach(on), waits: () => card("c0", "open_pairing") });
    await useAdding.getState().begin("phone");
    expect(useAdding.getState()).toMatchObject({ step: { id: "c0", tool: "open_pairing" }, failed: null });
  });

  it("knows an engine that only plays: its words are no help", async () => {
    turns = [[start(true), text("You said: set up my phone")]];
    await useAdding.getState().begin("phone");
    expect(useAdding.getState()).toMatchObject({ said: [], failed: { by: "engine" } });
  });

  it("drops what an older way still brings", async () => {
    let let_go = () => undefined as void;
    setAddingDeps({
      open: async () => ({}),
      stream: async (_, on) => {
        await new Promise<void>((r) => (let_go = r));
        on(text("late"));
      },
    });
    const old = useAdding.getState().begin("phone");
    await Promise.resolve();
    await Promise.resolve();
    useAdding.getState().end();
    let_go();
    await old;
    expect(useAdding.getState()).toMatchObject({ kind: null, said: [], busy: false });
  });
});

describe("a step that does not come about", () => {
  const gone = { by: "her" as const, words: "It is not here." };
  const step = [start(false), text("Sign."), { type: "card", card: card("c1", "install_overlay") } as TurnEvent];

  it("ends her way with why, and she takes it up again once it came about after all", async () => {
    let there: typeof gone | null = null;
    turns = [step, [start(false), text("Now sign in.")]];
    // the road never comes while it is looked for
    setAddingDeps({ open: async () => ({}), stream: async (b, on) => (bodies.push(b), turns.shift()!.forEach(on)), overlay: () => "absent", there: () => there, sleep: async () => void (await useAdding.getState().told((there = gone))), look: async () => undefined, card: () => undefined, waits: () => undefined });
    await useAdding.getState().begin("phone");
    await useAdding.getState().signed();
    expect(useAdding.getState()).toMatchObject({ failed: gone, byHand: false });
    expect(bodies).toHaveLength(1);
    there = null;
    await useAdding.getState().told(null);
    expect(bodies[1]).toEqual({ start: true });
    expect(useAdding.getState()).toMatchObject({ failed: null, step: null });
  });

  it("is told at once when the page comes back to it, and is no news when she is asked again", async () => {
    turns = [step];
    setAddingDeps({ open: async () => ({}), stream: async (b, on) => (bodies.push(b), turns.shift()!.forEach(on)), there: () => gone, card: () => undefined, waits: () => undefined });
    await useAdding.getState().begin("phone");
    expect(useAdding.getState().failed).toEqual(gone);
    expect(bodies).toHaveLength(0);
    await useAdding.getState().again();
    await useAdding.getState().told(gone);
    expect(useAdding.getState()).toMatchObject({ failed: null, step: { id: "c1" } });
    // it was started anew, and failed anew
    await useAdding.getState().told(null);
    await useAdding.getState().told(gone);
    expect(useAdding.getState().failed).toEqual(gone);
  });

  it("is by hand at once where the person says it does not work, and stays so", async () => {
    turns = [step];
    await useAdding.getState().begin("phone");
    useAdding.getState().stuck();
    await useAdding.getState().told(gone);
    await useAdding.getState().told(null);
    expect(useAdding.getState()).toMatchObject({ byHand: true, failed: { by: "you" } });
    expect(bodies).toHaveLength(1);
  });

  it("says why in the words of the catalog, else in the daemon's", () => {
    const view = (setup: unknown) => ({ setup }) as unknown as DevicesView;
    const why_code = { code: "devices.setup.not_installed", values: { n: 10 } };
    expect(failedThere(view({ phase: "failed", why: "plain", why_code }))?.words).toContain("after 10 minutes it is not here");
    expect(failedThere(view({ phase: "failed", why: "Windows said no.", why_code: null }))).toEqual({ by: "her", words: "Windows said no." });
    expect(failedThere(view({ phase: "installing", why: null, why_code: null }))).toBeNull();
    expect(failedThere(view(null))).toBeNull();
  });
});

describe("one that came to nothing, once the page is left", () => {
  const view = (setup: unknown) => ({ setup }) as unknown as DevicesView;
  const refused = { by: "refused", words: "no" };

  it("is told until another one begins, and what the person ended is no failure", async () => {
    setAddingDeps({ open: async () => Promise.reject(new Error("no")) });
    await useAdding.getState().begin("phone");
    useAdding.getState().end();
    expect(renderHook(() => useStopped(view(null))).result.current).toEqual({ kind: "phone", failure: refused });
    await useAdding.getState().begin("pc");
    expect(useAdding.getState().left).toBeNull();
    useAdding.getState().stuck();
    useAdding.getState().end();
    expect(renderHook(() => useStopped(view(null))).result.current).toBeNull();
  });

  it("goes on by hand at once, still knowing why, and without asking her", async () => {
    setAddingDeps({ open: async () => Promise.reject(new Error("no")) });
    await useAdding.getState().begin("phone");
    useAdding.getState().end();
    const open = vi.fn(async () => ({}));
    setAddingDeps({ open });
    useAdding.getState().byHandNow("phone");
    expect(useAdding.getState()).toMatchObject({ kind: "phone", byHand: true, failed: refused, left: null });
    expect(open).not.toHaveBeenCalled();
  });

  it("knows after a restart which device it was, and names none when nobody said", async () => {
    turns = [[start(false), text("Sign.")]];
    await useAdding.getState().begin("pc");
    useAdding.getState().end();
    const failed = view({ phase: "failed", why: "Windows said no.", why_code: null });
    expect(renderHook(() => useStopped(failed)).result.current).toMatchObject({ kind: "pc", failure: { by: "her", words: "Windows said no." } });
    localStorage.clear();
    expect(renderHook(() => useStopped(failed)).result.current?.kind).toBeNull();
  });
});

it("only ever goes forward along the way", () => {
  const at = { step: null as { tool: string } | null, signed: false, road: false, door: false, asks: false, done: false };
  const way = [
    at,
    { ...at, step: { tool: "install_overlay" } },
    { ...at, step: { tool: "install_overlay" }, signed: true },
    { ...at, step: { tool: "overlay_login" } },
    { ...at, step: { tool: "overlay_login" }, signed: true },
    { ...at, road: true, step: { tool: "open_pairing" } },
    { ...at, road: true, step: { tool: "open_pairing" }, signed: true },
    { ...at, road: true, door: true },
    { ...at, road: true, door: true, asks: true },
    { ...at, done: true },
  ].map((x) => farOf(x).far);
  expect(way).toEqual([...way].sort((a, b) => a - b));
  expect(new Set(way).size).toBe(way.length);
});
