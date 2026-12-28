// The real shell with the real change of page: what a stage registers with the shell when it mounts is still
// there afterwards, whatever came in between.
import { act, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { Profiler, useEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Shell } from "../../main/App";
import { settings } from "../meeting/testing/daemon";
import { useLocalPrefs, useTrying } from "../prefs";
import { registerStage } from "../shell/registry";
import { useKeyHandler, useStageHead } from "../shell/api";
import { resetShell } from "../shell/state";
import { resetTurn } from "../shell/turn";
import { go, h1 } from "../../testing/hands";
import { aProject } from "../../testing/made";
import { openShell } from "../../testing/shell";
import { tidy } from "../../testing/tidy";
import { moves, pictures, plays, written } from "./testing/plays";

vi.mock("motion/mini", () => import("./testing/plays"));
vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

tidy();
moves({ withPictures: true });

let log: string[] = [];

/** A stage that says when it comes and goes, heads its page and takes a key. */
const stage = (name: string) =>
  function Stage() {
    useStageHead({ kicker: [name], title: name, titleText: name });
    useKeyHandler((e) => {
      if (e.key === "k") log.push(`${name} has the keys`);
      return e.key === "k";
    });
    useEffect(() => {
      log.push(`${name} in`);
      return () => void log.push(`${name} out`);
    }, []);
    return <div className="lm-canvas" />;
  };

const press = () => act(async () => void fireEvent.keyDown(window, { key: "k" }));

beforeEach(async () => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetTurn();
  registerStage({ key: "chores", Component: stage("chores") });
  registerStage({ key: "lab", Component: stage("lab") });
  registerStage({ key: "projects", Component: stage("projects") });
  await openShell("#chores", { spaces: [aProject()] });
  await waitFor(() => expect(h1()).toBe("chores"));
  log = [];
});

describe("a change of page in the shell", () => {
  it("lets one stage go before the next comes, and the next has the head and the keys", async () => {
    await go("#lab");
    expect(h1()).toBe("chores");
    await press();
    await pictures.at(-1)!.take();
    expect(h1()).toBe("lab");
    await press();
    expect(log).toEqual(["chores has the keys", "chores out", "lab in", "lab has the keys"]);
  });

  it("goes past a page that was asked for and left at once", async () => {
    const before = pictures.length;
    await go("#lab");
    await go("#projects");
    for (const p of pictures.slice(before)) await p.take();
    expect(h1()).toBe("projects");
    await press();
    expect(log).toEqual(["chores out", "projects in", "projects has the keys"]);
  });

  it("changes in the same moment under calm, as it does in every other test", async () => {
    document.documentElement.setAttribute("data-motion", "calm");
    const before = pictures.length;
    await go("#lab");
    expect(h1()).toBe("lab");
    expect(pictures).toHaveLength(before);
    plays.length = 0;
    await written();
    expect(plays).toHaveLength(0);
  });
});

describe("what the shell draws again", () => {
  let drawn = 0;
  const once = (name: string) =>
    function Stage() {
      drawn++;
      return <div className="lm-canvas">{name}</div>;
    };
  const frame = () => document.querySelector<HTMLElement>(".lm-frame")!;

  beforeEach(async () => {
    cleanup();
    drawn = 0;
    registerStage({ key: "chores", Component: once("chores") });
    await openShell("#chores", { spaces: [aProject()], settings: settings() });
  });

  it("wears a colour that is tried on, and draws nothing for it", async () => {
    const shell = vi.fn();
    cleanup();
    await openShell("#chores", { spaces: [aProject()], settings: settings() }, <Profiler id="shell" onRender={shell}><Shell /></Profiler>);
    shell.mockClear();
    await act(async () => useTrying.setState({ accent: 86 }, true));
    expect(frame().style.getPropertyValue("--lm-own-hue")).toBe("86");
    await act(async () => useTrying.setState({}, true));
    expect(frame().hasAttribute("data-accent")).toBe(false);
    expect(shell).not.toHaveBeenCalled();
  });

  it("leaves the page as it is when the window takes another light or another form", async () => {
    const before = drawn;
    expect(before).toBeGreaterThan(0);
    await act(async () => useLocalPrefs.setState({ session: { palette: "pearl", form: "stone", accent: 200 } }));
    expect([frame().dataset.palette, frame().dataset.her, frame().style.getPropertyValue("--lm-own-hue")]).toEqual(["pearl", "stone", "200"]);
    await act(async () => useLocalPrefs.setState({ session: { palette: "pearl", form: "battoulah", accent: "own" } }));
    expect([frame().dataset.her, frame().style.getPropertyValue("--lm-own-hue")]).toEqual(["battoulah", "300"]);
    expect(drawn).toBe(before);
  });
});
