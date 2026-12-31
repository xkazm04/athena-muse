// The real one, where a stage comes later (the other tests see every stage at once: vite.config.ts).
import { cleanup, render, waitFor } from "@testing-library/react";
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useRegistry } from "./shell/registry";
import { bringRest, bringStage, useOnItsWay } from "./stages";

vi.mock("../lib/api");
afterEach(cleanup);

const develop = () => useRegistry.getState().stages.develop!;

describe("a stage that comes later", () => {
  it("has a stand-in from the start, says it is on its way, and gives its place to the stage", async () => {
    const standIn = develop();
    expect(standIn.blueprint).toBe("none");
    const { container, unmount } = render(<standIn.Component project={null} phase="develop" step={null} />);
    expect(container.querySelector("[aria-busy]")).toBeTruthy();
    expect(useOnItsWay.getState().stage).toBe(true);
    await waitFor(() => expect(develop().Component).not.toBe(standIn.Component), { timeout: 10_000 });
    unmount(); // the shell draws the stage in its place
    expect(useOnItsWay.getState().stage).toBe(false);
  });

  it("is brought once, and every other one when the window is quiet", async () => {
    const quiet = vi.fn(async () => undefined);
    await bringRest(quiet);
    expect(quiet).toHaveBeenCalledTimes(8);
    const { settings, build, setup } = useRegistry.getState().stages;
    expect(build!.blueprint).toBe("key");
    expect(setup!.steps).toBeTypeOf("function");
    await bringStage("settings");
    expect(useRegistry.getState().stages.settings).toBe(settings);
  }, 20_000);

  it("is her page too: it has the whole window from the start, and is drawn at once when it was brought", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null); // jsdom draws nothing
    const owner = () => useRegistry.getState().stages.avatar!;
    expect(owner().whole).toBe(true);
    await bringStage("avatar");
    const Stage = owner().Component;
    render(<Stage project={null} phase={null} step={null} />);
    // nothing is waited for: it is there with the first picture
    expect(document.querySelector(".lm-av")).toBeTruthy();
  }, 20_000);

  it("leaves no sheet of its own behind: each comes with the window, in its place", () => {
    const lumen = "src/lumen"; // vitest runs from apps/desktop
    const listed = [...readFileSync(`${lumen}/sheets.ts`, "utf8").matchAll(/^import "\.\/(.+)";$/gm)].map((m) => m[1]!);
    const theirs = readdirSync(lumen, { recursive: true, encoding: "utf8" })
      .map((f) => f.replaceAll("\\", "/"))
      // the frame brings the first four itself; her own page and the one where one is made stand over the first meeting's sheets, and come with them
      // her small window is a page of its own, and brings its sheet itself
      // a talk's sheet comes with the talk: every name in it is a talk's own (`lm-tl`), so it lands over nothing
      .filter((f) => f.endsWith(".css") && !/^(theme|shell|service|motion|meeting\/(?!seats\/)|avatar\/page|making\/making|small|talk\/page)/.test(f));
    expect([...listed].sort()).toEqual(theirs.sort());
    const talk = readFileSync(`${lumen}/talk/page/talk.css`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect([...talk.matchAll(/\.([a-z][\w-]*)/g)].map((m) => m[1]!).filter((name) => !name.startsWith("lm-tl"))).toEqual([]);
  });

  it("knows how every card reads before any stage came", () => {
    expect(Object.keys(useRegistry.getState().cards).sort()).toEqual(expect.arrayContaining(["run_merge", "site_trust", "twin_send", "twin_send_web"]));
  });
});
