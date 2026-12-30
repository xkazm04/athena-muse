// Who makes her: the frame, once, as the person chose her, in the light of the page.
import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetMain, useMain } from "../../main/store";
import { tidy } from "../../testing/tidy";
import * as api from "../../lib/api";
import { go } from "../../testing/hands";
import { openShell } from "../../testing/shell";
import { homeIs } from "../home/testing/homes";
import { resetShell } from "../shell/state";
import { readShelf, resetShelf, wears } from "../athenas/shelf";
import { cardFor, fakeDaemon, ID } from "../athenas/testing/packages";
import { resetTurn, useTurn } from "../shell/turn";
import { Her } from "./Her";
import type { HerHow } from "./scene";
import { Seat } from "./Seat";
import { useHer } from "./store";
import { quietHer } from "./testing/quiet";

const made = vi.hoisted(() => ({ all: [] as { how: HerHow; quiet: unknown }[], next: null as unknown as (how: HerHow) => unknown }));
vi.mock("./scene", () => ({ createHer: (how: HerHow) => made.next(how) }));
vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

type Quiet = ReturnType<typeof quietHer>;
const all = () => made.all as { how: HerHow; quiet: Quiet }[];
const last = () => all().at(-1)!;
const settings = (form?: string) => useMain.setState({ settings: { look: { palette: "lumen", form } } as never });
/** The scene is brought when it is needed. */
const comes = () => act(async () => void (await vi.dynamicImportSettled()));

beforeEach(() => {
  made.all.length = 0;
  made.next = (how) => {
    const quiet = quietHer();
    made.all.push({ how, quiet });
    return quiet.her;
  };
  vi.stubGlobal("WebGL2RenderingContext", class {});
  resetMain();
  resetShelf();
  resetTurn();
  useHer.setState({ her: null, seen: null, missing: null });
});

tidy();

describe("she", () => {
  it("is who the settings say, once they say it, in the light of the page", async () => {
    const { rerender } = render(<Her palette="lumen" />);
    await comes();
    expect(last().how.light).toBe("night");
    expect(last().quiet.told.form).toBeNull();
    act(() => settings("breath"));
    expect(last().quiet.told.form).toBe("breath");
    act(() => settings("glass"));
    expect(last().quiet.told.form).toBe("glass");
    rerender(<Her palette="pearl" />);
    expect(last().quiet.told.light).toBe("day");
    expect(all()).toHaveLength(1);
  });

  it("is herself by default when they name nobody this app knows, or take too long", async () => {
    settings("someone");
    const { unmount } = render(<Her palette="lumen" />);
    await comes();
    expect(last().quiet.told.form).toBe("flock");
    unmount();
    useMain.setState({ settings: null });
    vi.useFakeTimers();
    render(<Her palette="lumen" />);
    await comes();
    expect(last().quiet.told.form).toBeNull();
    act(() => vi.advanceTimersByTime(3100));
    expect(last().quiet.told.form).toBe("flock");
  });

  it("comes out of a package, and lets whoever is there stay until it is known whether she can", async () => {
    const daemon = fakeDaemon([]);
    settings("glass");
    render(<Her palette="lumen" />);
    await comes();
    act(() => settings(ID));
    expect(last().quiet.told.form).toBe("glass");
    // she is not on this computer: the one who can always be had comes
    wears(ID);
    await act(async () => void (await readShelf()));
    expect(last().quiet.told.form).toBe("flock");
    daemon.cards = [cardFor()];
    await act(async () => void (await readShelf()));
    await vi.waitFor(() => expect(last().quiet.told.form).toBe(ID));
    expect(all()).toHaveLength(1);
  });

  it("is told what she does, and that somebody is there", async () => {
    settings("flock");
    render(<Her palette="lumen" />);
    await comes();
    act(() => useTurn.setState({ running: true }));
    await vi.waitFor(() => expect(last().quiet.told.does).toBe("working"));
    const before = last().quiet.told.wakes;
    dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    expect(last().quiet.told.wakes).toBe(before + 1);
  });

  it("is made again, calm, when less movement is asked for", async () => {
    settings("flock");
    render(<Her palette="lumen" />);
    await comes();
    expect(last().how.calm).toBe(false);
    await act(async () => document.documentElement.setAttribute("data-motion", "calm"));
    await comes();
    expect(all().map(({ how, quiet }) => [how.calm, quiet.told.gone])).toEqual([[false, true], [true, false]]);
    expect(useHer.getState().her).toBe(last().quiet.her);
  });

  it("is not made where there is no graphics card, nor for a page that has gone meanwhile", async () => {
    vi.stubGlobal("WebGL2RenderingContext", undefined);
    render(<Her palette="lumen" />).unmount();
    vi.stubGlobal("WebGL2RenderingContext", class {});
    render(<Her palette="lumen" />).unmount();
    await comes();
    expect(all()).toHaveLength(0);
    expect(useHer.getState().her).toBeNull();
  });
});

describe("she in the whole window", () => {
  it("is kept while the setup stands, without a seat there, and never made twice; a window that opens in it waits with her", async () => {
    vi.mocked(api.home).mockRejectedValue(new Error("not read here"));
    vi.mocked(api.needs).mockResolvedValue({ needs: [] });
    vi.mocked(api.cards).mockResolvedValue([]);
    vi.mocked(api.conversation).mockResolvedValue([]);
    vi.mocked(api.memory).mockResolvedValue({ rows: [], showing: 0, total: 0 });
    resetShell();
    homeIs("near");
    await openShell("#setup");
    await comes();
    expect(all()).toHaveLength(0);
    await go("#home");
    await comes();
    expect(last().quiet.her.seat).toBe("home");
    await go("#setup");
    await comes();
    expect(last().quiet.her.seat).toBeNull();
    await go("#home");
    await comes();
    expect(all().map(({ quiet }) => [quiet.told.gone, quiet.her.seat])).toEqual([[false, "home"]]);
  });
});

describe("her seat on a page", () => {
  it("is taken when she comes, says when she can be seen, and is free when the page goes", async () => {
    settings("flock");
    const page = (id: "home" | "corner") => (
      <>
        <Her palette="lumen" />
        <Seat key={id} id={id} stand={id === "home" ? { line: 0.64, her: {} } : undefined} />
      </>
    );
    const { rerender, container, unmount } = render(page("home"));
    const el = () => container.querySelector(".lm-her")!;
    expect(el().hasAttribute("data-seen")).toBe(false);
    await comes();
    const { quiet, how } = last();
    expect([quiet.her.seat, quiet.told.stands[0]!.line]).toEqual(["home", 0.64]);
    act(() => how.seen("home"));
    expect(el().hasAttribute("data-seen")).toBe(true);
    rerender(page("corner"));
    expect(quiet.her.seat).toBe("corner");
    expect(el().hasAttribute("data-seen")).toBe(false);
    act(() => how.missing("flock"));
    expect(useHer.getState().missing).toBe("flock");
    unmount();
    expect([quiet.her.seat, quiet.told.gone]).toEqual([null, true]);
  });
});
