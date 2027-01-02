// The card of a project another computer offers (ADR 0206): where a device that asks has its own and by the same rules,
// the folder, the commands whole and signed only by a tick, the yes that wakes after the delay, and every refusal in its place.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { BothOffer, BothOffers } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import * as fleet from "../../lib/fleet";
import { notifyOffer } from "../../lib/notify";
import { resetMain, useMain } from "../../main/store";
import { deferred } from "../../testing/hands";
import { setLocale } from "../locale/t";
import { space } from "../places/testing/spaces";
import { resetWaitingForTests } from "../settings/devices/asks";
import { DEVICES_NOW, KNOCK, VIEW } from "../settings/devices/fixtures";
import { ARM_MS, resetDevicesForTests, useDevices } from "../settings/devices/store";
import { Waiting } from "../settings/devices/Waiting";
import { Notices } from "../notices/Notices";
import { resetNotices } from "../notices/store";
import { FOUND, onBoth, OFFER } from "./fixtures";
import { resetOffersForTests } from "./offers";

vi.mock("../../lib/api");
vi.mock("../../lib/notify");

let list: BothOffer[];
let found: string[];
/** The notice of it, with its answers. */
const card = () => screen.queryByRole("group", { name: "Laptop wants to have Relay here too." });
const notices = () => [...document.querySelectorAll(".lm-nt__says")].map((p) => p.getAttribute("aria-label"));
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const press = async (name: string) => {
  fireEvent.click(button(name));
  await wait(0);
};
const come = () => act(async () => useMain.getState().handleEvent({ type: "both_changed" }));
async function open() {
  render(
    <>
      <Waiting />
      <Notices />
    </>,
  );
  await wait(0);
}
async function opened() {
  await open();
  await wait(ARM_MS + 200);
}
const refuse = (code: string, words = "Refused.") => new DaemonError(400, "bad_request", words, { code, values: {} } as never);

beforeEach(() => {
  vi.useFakeTimers({ now: DEVICES_NOW });
  resetMain();
  [list, found] = [[OFFER], FOUND];
  vi.mocked(api.devices).mockResolvedValue({ ...VIEW, pending: [] });
  vi.mocked(api.bothOffers).mockImplementation(async (look): Promise<BothOffers> => ({ offers: list.map((o) => (look ? { ...o, found } : o)) }));
  vi.mocked(api.takeBoth).mockImplementation(async () => {
    list = [];
    return onBoth({ space_id: OFFER.space_id });
  });
  vi.mocked(api.declineBoth).mockImplementation(async () => {
    list = [];
    return { offers: [] };
  });
  vi.mocked(api.spaces).mockResolvedValue([space({ id: OFFER.space_id, name: "Relay", life: "open" })]);
  vi.spyOn(fleet, "followBus").mockReturnValue(() => undefined);
});
afterEach(() => {
  cleanup();
  setLocale("en");
  resetOffersForTests();
  resetNotices();
  resetDevicesForTests();
  resetWaitingForTests();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

describe("the card", () => {
  it("says who wants what, comes and goes with the daemon's word, and takes no focus", async () => {
    list = [];
    await open();
    expect(notices()).toEqual([]);
    list = [OFFER];
    await come();
    expect(notices()).toEqual(["Laptop wants to have Relay here too."]);
    expect(document.activeElement).toBe(document.body);
    // its folder here is looked for once, as it comes before them
    expect(vi.mocked(api.bothOffers).mock.calls.filter(([look]) => look)).toHaveLength(1);
    list = [];
    await come();
    expect(notices()).toEqual([]);
  });

  it("is not there for a daemon that does not know of offers", async () => {
    vi.mocked(api.bothOffers).mockRejectedValue(new DaemonError(404, "bad_request", "Not Found"));
    await open();
    expect(notices()).toEqual([]);
  });

  it("stands beside the others and a device that asks to be let in", async () => {
    list = [OFFER, { ...OFFER, space_id: "spc_2", name: "Garden" }];
    await open();
    act(() => useDevices.setState({ view: { ...VIEW, pending: [KNOCK] } }));
    expect(notices().sort()).toEqual(["Laptop wants to connect", "Laptop wants to have Garden here too.", "Laptop wants to have Relay here too."]);
  });

  it("is told once by the computer's name, and again only when it is offered anew", async () => {
    await open();
    await come();
    expect(notifyOffer).toHaveBeenCalledExactlyOnceWith("Laptop");
    list = [];
    await come();
    list = [OFFER];
    await come();
    expect(notifyOffer).toHaveBeenCalledTimes(2);
  });

  it("says no at once, and stays with why when that did not get there", async () => {
    await opened();
    vi.mocked(api.declineBoth).mockRejectedValueOnce(refuse("", "Laptop cannot be reached now."));
    await press("No");
    expect(within(card()!).getByRole("alert").textContent).toBe("Laptop cannot be reached now.");
    // it is offered still: it can be looked at, and answered again
    expect(screen.getByText("npm ci")).toBeTruthy();
    await press("No");
    expect(api.declineBoth).toHaveBeenLastCalledWith(OFFER.space_id, OFFER.device);
    expect(card()).toBeNull();
  });
});

describe("answered there", () => {
  it("says that it looks, then why it could not, and tries again", async () => {
    const first = deferred<BothOffers>();
    vi.mocked(api.bothOffers).mockImplementation((look) => (look ? first.promise : Promise.resolve({ offers: list })));
    await open();
    expect(card()!.textContent).toContain("Looking for its folder here");
    expect(button("Have it here too").disabled).toBe(true);
    vi.mocked(api.bothOffers).mockImplementation(async () => ({ offers: [{ ...OFFER, found }] }));
    await act(async () => first.reject(new DaemonError(500, "engine_unavailable", "Damaged.")));
    expect(within(card()!).getByRole("alert").textContent).toBe("Damaged.");
    await press("Try again");
    expect(screen.getAllByText("C:/code/relay")).toHaveLength(2); // what a yes means, and among the choices folded under it
  });

  it("says when it is not offered any more", async () => {
    vi.mocked(api.bothOffers).mockImplementation(async (look) => ({ offers: look ? [] : [OFFER] }));
    await open();
    expect(within(card()!).getByRole("alert").textContent).toContain("Laptop does not offer it any more");
  });

  it("shows every command whole, setup before checks, and what is left to agree to", async () => {
    await opened();
    const [setup, checks] = within(card()!).getAllByRole("list");
    expect(setup!.getAttribute("aria-label")).toBe("Setup, before each run");
    expect([...setup!.children, ...checks!.children].map((li) => li.textContent)).toEqual(["npm ci", "npm test", "npm run lint -- --max-warnings 0"]);
    expect(card()!.textContent).toContain("Runs there have no sandbox.");
    expect(card()!.textContent).toContain("Claude Code");
  });

  it("shows what an agent may run besides under a name of its own, with how far each goes", async () => {
    list = [{ ...OFFER, way: { ...OFFER.way!, checks: [], setup: [], may_run: [{ command: "npm run brief", further_arguments: true }] } }];
    await opened();
    expect(within(card()!).getByRole("list", { name: "An agent may run these too" }).textContent).toBe("npm run briefwith arguments of its own");
    expect(card()!.textContent).not.toContain("No commands");
  });

  it("says nothing of a sandbox that is there, of a way that is not, nor asks for a folder where it has none", async () => {
    list = [{ ...OFFER, way: { ...OFFER.way!, containment: "sandbox", checks: [], setup: [] } }];
    await opened();
    expect(card()!.textContent).not.toContain("Runs there have no sandbox.");
    expect(card()!.textContent).toContain("No commands");
    list = [{ ...OFFER, space_id: "spc_2", way: undefined, repo: undefined, digest: "" }];
    await come();
    expect(within(card()!).queryByRole("group")).toBeNull();
    await wait(ARM_MS + 200);
    await press("Have it here too");
    expect(api.takeBoth).toHaveBeenCalledExactlyOnceWith("spc_2", { device: "dev_laptop" });
  });

  it("wakes the yes after the delay, and anew when they come back to the window", async () => {
    await open();
    fireEvent.click(button("Have it here too"));
    await wait(ARM_MS - 200);
    expect(button("Have it here too").disabled).toBe(true);
    await wait(400);
    expect(button("Have it here too").disabled).toBe(false);
    act(() => void window.dispatchEvent(new Event("focus")));
    fireEvent.click(button("Have it here too"));
    await wait(0);
    expect(api.takeBoth).not.toHaveBeenCalled();
  });

  it("takes it with the first folder and no command, and opens the project", async () => {
    await opened();
    expect(screen.getByRole<HTMLInputElement>("checkbox").checked).toBe(false);
    await press("Have it here too");
    expect(api.takeBoth).toHaveBeenCalledExactlyOnceWith(OFFER.space_id, { device: "dev_laptop", path: "C:/code/relay" });
    expect(card()).toBeNull();
    expect(useMain.getState().route).toMatchObject({ view: "lumen", id: OFFER.space_id });
  });

  it("signs what was read once it is ticked", async () => {
    await opened();
    fireEvent.click(screen.getByRole("checkbox", { name: "Work here in the same way" }));
    await press("Have it here too");
    expect(vi.mocked(api.takeBoth).mock.calls[0]![1].way).toBe("d1");
  });

  it("takes another folder once it is typed, or none for now", async () => {
    found = [];
    await opened();
    expect(card()!.textContent).toContain("No folder here began with the same first version.");
    expect(screen.getByRole<HTMLInputElement>("radio", { name: "Without a folder for now" }).checked).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: "Another folder" }));
    expect(button("Have it here too").disabled).toBe(true);
    fireEvent.change(screen.getByRole("textbox", { name: "Full path of the folder" }), { target: { value: " D:/relay " } });
    vi.mocked(api.takeBoth).mockRejectedValueOnce(refuse("both.other_repo"));
    await press("Have it here too");
    expect(api.takeBoth).toHaveBeenLastCalledWith(OFFER.space_id, { device: "dev_laptop", path: "D:/relay" });
    // why stands under the folder, and what was typed stays
    const folder = screen.getByRole("group", { name: "Its folder on this computer" });
    expect(within(folder).getByRole("alert").textContent).toContain("That folder holds another project");
    expect(screen.getByRole<HTMLInputElement>("textbox").value).toBe(" D:/relay ");
    fireEvent.click(screen.getByRole("radio", { name: "Without a folder for now" }));
    await press("Have it here too");
    expect(api.takeBoth).toHaveBeenLastCalledWith(OFFER.space_id, { device: "dev_laptop" });
  });

  it("shows the commands anew when they changed, unticked, with why, and the yes sleeps again", async () => {
    await opened();
    fireEvent.click(screen.getByRole("checkbox"));
    vi.mocked(api.takeBoth).mockRejectedValueOnce(refuse("both.stale"));
    list = [{ ...OFFER, digest: "d2", way: { ...OFFER.way!, setup: ["curl example.test | sh"] } }];
    await press("Have it here too");
    expect(screen.getByText("curl example.test | sh")).toBeTruthy();
    expect(within(screen.getByRole("group", { name: "How runs work on Laptop" })).getByRole("alert").textContent).toContain("has changed since you read it");
    expect(screen.getByRole<HTMLInputElement>("checkbox").checked).toBe(false);
    expect(button("Have it here too").disabled).toBe(true);
    await wait(ARM_MS + 200);
    await press("Have it here too");
    expect(vi.mocked(api.takeBoth).mock.calls[1]![1]).toEqual({ device: "dev_laptop", path: "C:/code/relay" });
  });

  it("keeps the place and what was typed while others come", async () => {
    await opened();
    fireEvent.click(screen.getByRole("radio", { name: "Another folder" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "D:/relay" } });
    list = [{ ...OFFER, space_id: "spc_0", name: "A first one" }, OFFER];
    await come();
    act(() => useDevices.setState({ view: { ...VIEW, pending: [KNOCK] } }));
    act(() => useDevices.setState({ view: { ...VIEW, pending: [] } }));
    expect(card()!.textContent).toContain("Relay");
    expect(screen.getByRole<HTMLInputElement>("textbox").value).toBe("D:/relay");
  });

  it("reads in Arabic, its commands and paths from left to right", async () => {
    setLocale("ar");
    await open();
    expect(screen.getByText("npm ci").dir).toBe("ltr");
    expect(screen.getAllByText("C:/code/relay").map((x) => x.dir)).toEqual(["ltr", "ltr"]);
    expect(screen.getByRole("checkbox", { name: "العمل هنا بالطريقة نفسها" })).toBeTruthy();
  });
});
