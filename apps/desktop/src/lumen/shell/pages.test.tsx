// From every page to every other, over the registry: there is one place for her, it is where shell/pages.ts says, and no
// other one stands there on the way, not even for the commit in which a page mounts. A new stage is walked by itself; it
// needs an address here.
import { act, waitFor } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import { useMain } from "../../main/store";
import { go } from "../../testing/hands";
import { aProject } from "../../testing/made";
import { openShell } from "../../testing/shell";
import { tidy } from "../../testing/tidy";
import { herIn } from "../her/testing/quiet";
import { type HomeKind, HOMES, useHomeKind } from "../home/kind";
import { resetHome } from "../home/store";
import { aHome, homeIs } from "../home/testing/homes";
import { openMaking } from "../making/open";
import { PAGES, whereSheIs } from "./pages";
import { useRegistry } from "./registry";
import { resetShell } from "./state";
import type { HerPlace, StageKey } from "./types";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

tidy();

const one = aProject({ id: "spc_a", name: "Café on Linden Street" });
const AT: Record<StageKey, string> = {
  home: "#home", projects: "#projects", many: "#projects/all", project: "#projects/spc_a", athena: "#athena", lab: "#lab", avatar: "#avatar", making: "#make",
  devices: "#devices", monitoring: "#monitoring", settings: "#settings", twin: "#projects/spc_a/twin", setup: "#setup", build: "#start",
  use: "#p/spc_a/use", develop: "#p/spc_a/develop",
};
const stages = () => Object.keys(useRegistry.getState().stages) as StageKey[];

/** Goes there, and answers every place she had on the way that was not there before. */
async function walk(hash: string): Promise<string[]> {
  const came: string[] = [];
  const see = (all: MutationRecord[]) => {
    for (const { addedNodes } of all) for (const n of addedNodes) if (n instanceof Element) for (const el of [n, ...n.querySelectorAll("*")]) if (el.classList.contains("lm-her")) came.push(el.getAttribute("data-seat")!);
  };
  const seen = new MutationObserver(see);
  seen.observe(document.body, { childList: true, subtree: true });
  await go(hash);
  see(seen.takeRecords());
  seen.disconnect();
  return came;
}
/** What is wrong after a step, in words; "" nothing. */
function wrong(to: HerPlace, came: string[], beside = false): string {
  const layers = document.querySelectorAll(".lm-material").length;
  const places = document.querySelectorAll(".lm-her").length;
  const { seat } = quiet.her;
  if (places > 1) return `${places} places for her`;
  if (layers !== (beside ? 1 : 0)) return `${layers} layers of what she is made of, and a page beside Home has one`;
  if (seat && !document.querySelector(`.lm-her[data-seat="${seat}"]`) && seat !== "avatar" && seat !== "making") return `she is in ${seat}, which is not there`;
  // a talk that begins a project has her on it: only a talk knows that it is one (interview/here.ts)
  if ((seat === "corner" ? "corner" : seat ? "seat" : "none") !== to && seat !== "talk") return `she is in ${seat}, and pages.ts says ${to}`;
  if (to === "seat" && came.includes("corner")) return "the corner was drawn on the way";
  return "";
}

let quiet: ReturnType<typeof herIn>;
async function begin(hash: string) {
  await openShell(hash, { spaces: [one] });
  await act(async () => void (quiet = herIn("home")));
}

beforeEach(() => {
  localStorage.clear();
  resetShell();
  resetHome();
  homeIs("near");
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  // what a page reads never comes, but for home and the list: a page has her place whatever it knows
  for (const f of Object.values(api)) if (vi.isMockFunction(f)) f.mockImplementation(() => new Promise(() => undefined));
  vi.mocked(api.home).mockResolvedValue(aHome());
});

describe("her place", () => {
  beforeAll(async () => {
    openMaking(true); // the way there is closed until it is released (ADR 0192)
    await Promise.all([import("../avatar/AvatarPlace"), import("../making/MakingPlace")]);
  });
  afterAll(() => openMaking(false));

  it("is one, and where the page says, from every page to every other", async () => {
    expect(stages().filter((key) => !AT[key])).toEqual([]);
    const keys = stages();
    await begin(AT[keys[0]!]);
    const bad: string[] = [];
    let from = keys[0]!;
    const step = async (to: StageKey) => {
      const came = await walk(AT[to]);
      const say = wrong(whereSheIs(PAGES[to], { step: null, home: "day" }), came, PAGES[to].open || to === "avatar");
      if (say) bad.push(`${from} to ${to}: ${say}`);
      from = to;
    };
    // i, j, i, j + 1, ... goes every way in both directions
    for (const [i, a] of keys.entries()) {
      for (const b of keys.slice(i + 1)) {
        if (from !== a) await step(a);
        await step(b);
      }
    }
    expect(bad).toEqual([]);
  }, 60_000);

  it("follows the version of a page, and the place in its address", async () => {
    await begin("#lab");
    const bad: string[] = [];
    const see = async (name: string, hash: string, place: HerPlace, beside: boolean) => {
      // a version is brought when it is first shown
      await walk(hash);
      await waitFor(() => expect(document.querySelector('.lm-stage__body > [aria-busy="true"]')).toBeNull());
      await walk("#lab");
      const say = wrong(place, await walk(hash), beside);
      if (say) bad.push(`${name}: ${say}`);
      await walk("#lab");
    };
    for (const version of HOMES) {
      act(() => useHomeKind.getState().choose(version as HomeKind));
      await see(`home ${version}`, "#home", whereSheIs(PAGES.home, { step: null, home: version }), false);
    }
    for (const step of ["days", "you", "projects", "us"]) await see(`athena ${step}`, `#athena/${step}`, whereSheIs(PAGES.athena, { step, home: "day" }), true);
    expect(bad).toEqual([]);
    expect(useMain.getState().route.view).toBe("lab");
  }, 30_000);
});
