// Her corner in the whole window, over a mocked daemon: she stands at the start of the dock on every page but home, says
// how she is and how much waits, takes the person home, and listens while she is held.
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import { useMain } from "../../main/store";
import { go } from "../../testing/hands";
import { engine } from "../../testing/made";
import { openShell, type MainState } from "../../testing/shell";
import { tidy } from "../../testing/tidy";
import { useHomeKind } from "../home/kind";
import { resetHome, useHome } from "../home/store";
import { aHome, cafe, flat, homeIs, wait } from "../home/testing/homes";
import { PREF_KEYS, useLocalPrefs } from "../prefs";
import { resetShell } from "../shell/state";
import { resetTurn, useComing } from "../shell/turn";
import { resetVoice, say } from "../shell/words";
import { resetHold, setMicForTest, useHear } from "../voice/hold";
import type { Take } from "../voice/recorder";
import { resetVoiceStatus, useVoiceStatus } from "../voice/status";
import { useHer } from "./store";
import { herIn } from "./testing/quiet";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const open = async (hash: string, over: MainState = {}) => openShell(hash, { spaces: [cafe, flat], ...over });
const her = () => screen.getByRole("button", { name: /^Athena: / });
const name = () => her().getAttribute("aria-label");
const corner = () => document.querySelector(".lm-hc");
const press = (what: "pointerDown" | "pointerUp") => act(async () => void fireEvent[what](her()));

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  homeIs("day");
  resetShell();
  resetVoice();
  resetTurn();
  useComing.setState({ turns: {} });
  resetHold();
  resetVoiceStatus();
  resetHome();
  vi.mocked(api.home).mockResolvedValue(aHome({ waits: [wait()], waits_total: 7 }));
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.needs).mockResolvedValue({ needs: [] });
  vi.mocked(api.spaces).mockResolvedValue([cafe, flat]);
  vi.mocked(api.memory).mockResolvedValue({ rows: [], showing: 0, total: 0 });
  vi.mocked(api.conversation).mockResolvedValue([]);
  vi.mocked(api.spaceReport).mockRejectedValue(new Error("not read here"));
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
});

tidy();

describe("her corner", () => {
  it("says how she is and how much waits, the same number as at home, and a click goes home", async () => {
    await open("#athena");
    await waitFor(() => expect(name()).toBe("Athena: Here. 7 things wait for you. Go to her"));
    expect(corner()!.querySelector(".lm-hc__n")!.textContent).toBe("7");
    await act(async () => void fireEvent.click(her()));
    expect(useMain.getState().route).toEqual({ view: "home" });
    expect(corner()).toBeNull(); // there she is herself
    expect(document.querySelector('.lm-her[data-seat="home"]')).toBeTruthy();
  });

  it("goes by what is known here until home could be read", async () => {
    vi.mocked(api.home).mockRejectedValue(new Error("gone"));
    await open("#athena", { waiting: ["crd_1", "crd_2"].map((id) => ({ id, kind: "card", title: "Send the offer", space_id: "", state: "waiting" })) as never });
    expect(name()).toBe("Athena: Here. 2 things wait for you. Go to her");
  });

  it("says what she does, and where, in a word beside her", async () => {
    await open("#athena");
    act(() => useComing.setState({ turns: { spc_flat: { turnId: "t1", stopping: false } } }));
    await waitFor(() => expect(corner()!.getAttribute("data-doing")).toBe("working"));
    expect(corner()!.querySelector(".lm-hc__how")!.textContent).toBe(`Working in ${flat.name}`);
    await act(async () => useMain.setState({ engine: { ...engine, blocked: "No engine is signed in." } }));
    expect(corner()!.querySelector(".lm-hc__how")!.textContent).toBe("Not reachable");
    expect(name()).toMatch(/^Athena: Not reachable\./);
  });

  it("stands in every place but the setup, which has her own mark; and there is one of her", async () => {
    await open("#memory");
    const quiet = herIn("corner");
    await act(async () => undefined);
    expect(document.querySelectorAll(".lm-her")).toHaveLength(1);
    const seat = document.querySelector(".lm-her");
    await go("#athena");
    expect(corner()).toBeTruthy();
    expect(document.querySelector(".lm-her")).toBe(seat); // she stays where she is while the pages change
    expect(quiet.her.seat).toBe("corner");
    await go("#setup/tone");
    expect(corner()).toBeNull();
    expect(document.querySelector(".lm-her")).toBeNull();
  });

  it("leads from the page of panels to the living home they used last", async () => {
    vi.mocked(api.chores).mockResolvedValue([]);
    homeIs("far");
    homeIs("panels");
    await open("#home");
    await act(async () => void fireEvent.click(her()));
    expect(useHomeKind.getState().kind).toBe("far");
    await waitFor(() => expect(document.querySelector('.lm-home[data-kind="far"]')).toBeTruthy());
    expect(corner()).toBeNull();
  });

  it("is still a way home where she cannot be drawn", async () => {
    await open("#athena");
    useHer.setState({ her: null, missing: "flock" });
    await act(async () => void fireEvent.click(her()));
    expect(useMain.getState().route).toEqual({ view: "home" });
  });

  it("keeps her words beside her when the person wants them in the corner", async () => {
    localStorage.setItem(PREF_KEYS.reply, "corner");
    useLocalPrefs.getState().reread();
    await open("#athena");
    await act(async () => say("Two offers came in."));
    expect(corner()!.querySelector(".lm-hc__words")!.textContent).toContain("Two offers came in.");
  });
});

describe("held", () => {
  const take = (): Take => ({ stream: { getAudioTracks: () => [] } as never, stop: () => ({ chunks: [new Float32Array(32_000)], hz: 16_000 }), cancel: vi.fn() });
  const canHear = () => useVoiceStatus.setState({ status: { hear: { engine: "local", state: "ready" }, speak: { engine: "off", state: "off" } } as never });

  it("listens until she is let go, and that is no click", async () => {
    let level: (v: number) => void = () => undefined;
    setMicForTest(async (tell) => {
      level = tell;
      return take();
    });
    vi.mocked(api.hear).mockResolvedValue({ text: "What waits on me?", heard: true });
    await open("#athena");
    canHear();
    await press("pointerDown");
    expect(useHear.getState().phase).toBe("idle"); // it may still be a click
    await act(async () => new Promise((r) => setTimeout(r, 360)));
    expect(useHear.getState().phase).toBe("listening");
    expect(corner()!.getAttribute("data-doing")).toBe("listening");
    await act(async () => level(0.5));
    expect((corner() as HTMLElement).style.getPropertyValue("--lm-hc-level")).toBe("0.50");
    await press("pointerUp");
    await act(async () => void fireEvent.click(her()));
    expect(useHear.getState().phase).toBe("idle");
    expect(useMain.getState().route).toEqual({ view: "athena" });
    // what was said waits in the question box: speaking sends nothing
    expect((screen.getByRole("textbox", { name: "Ask Athena" }) as HTMLInputElement).value).toBe("What waits on me?");
    setMicForTest(null);
  });

  it("for a moment only is a click", async () => {
    await open("#athena");
    canHear();
    await press("pointerDown");
    await press("pointerUp");
    await act(async () => void fireEvent.click(her()));
    await act(async () => new Promise((r) => setTimeout(r, 360)));
    expect(useHear.getState().phase).toBe("idle");
    expect(useMain.getState().route).toEqual({ view: "home" });
  });
});

describe("home without her", () => {
  it("is not read by a page she does not stand on", async () => {
    await open("#setup/tone");
    expect(api.home).not.toHaveBeenCalled();
    expect(useHome.getState().view).toBeNull();
  });
});
