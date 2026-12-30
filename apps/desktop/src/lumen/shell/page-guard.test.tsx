// A page that throws: only it goes. The bar, the dock and she stay, and there is a way on.
import { act, fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import { useMain } from "../../main/store";
import { go } from "../../testing/hands";
import { openShell } from "../../testing/shell";
import { tidy } from "../../testing/tidy";
import { aHome, cafe, homeIs } from "../home/testing/homes";
import { resetHome } from "../home/store";
import { registerStage } from "./registry";
import { resetShell } from "./state";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

let broken = true;
function Breaks() {
  if (broken) throw new Error("a page that broke");
  return <p>All of them</p>;
}
/** Every project's page, in place of the app's own. */
const breaks = async () => {
  await openShell("#projects", { spaces: [cafe] });
  await act(async () => void registerStage({ key: "projects", Component: Breaks, blueprint: "none" }));
};

beforeEach(() => {
  localStorage.clear();
  broken = true;
  resetShell();
  resetHome();
  homeIs("near");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.mocked(api.home).mockResolvedValue(aHome());
  vi.mocked(api.needs).mockResolvedValue({ needs: [] });
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.spaces).mockResolvedValue([cafe]);
  vi.mocked(api.conversation).mockResolvedValue([]);
  vi.mocked(api.memory).mockResolvedValue({ rows: [], showing: 0, total: 0 });
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
});

tidy();

const press = (name: string) => act(async () => void fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name })));

describe("a page that throws", () => {
  it("leaves the bar, the dock and her where they are, says so, and is shown again when it can be", async () => {
    await breaks();
    expect(screen.getByRole("alert").textContent).toContain("This page could not be shown just now.");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Something went wrong here"); // it is not being read
    expect(document.querySelector("[data-lm-bar]")).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Ask Athena" })).toBeTruthy();
    expect(document.querySelector('.lm-her[data-seat="corner"]')).toBeTruthy();
    expect(vi.mocked(console.error).mock.calls.some(([first]) => String(first).startsWith("[athena] the page projects"))).toBe(true);
    broken = false;
    await press("Show it again");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("All of them")).toBeTruthy();
  });

  it("leads home, and does not stay when another page is opened", async () => {
    await breaks();
    await press("Go to Home");
    expect(useMain.getState().route).toEqual({ view: "home" });
    expect(screen.queryByText("This page could not be shown just now.")).toBeNull();
    await go("#projects");
    expect(screen.getByRole("alert").textContent).toContain("could not be shown");
  });
});
