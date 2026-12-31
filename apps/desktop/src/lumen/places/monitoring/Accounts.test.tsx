// The Claude accounts of this computer on Monitoring: one more by its name and Claude Code's own sign-in, what that waits
// for and how it can end, and one taken out only once it is said again.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { UsageAccount } from "../../../lib/contract";
import { DaemonError } from "../../../lib/daemon";
import { tidy } from "../../../testing/tidy";
import { useWatch } from "./store";
import { begin, click, door, monitoring, WAY } from "./testing/page";

vi.mock("../../../lib/api");
vi.mock("../../../lib/windows");
vi.mock("../../../lib/daemon", async (real) => (await import("../../../testing/quiet")).quietDaemon(await real()));

beforeEach(begin);
tidy();

const OWN: UsageAccount = { id: "acc_default", label: "This computer's Claude", active: true, state: "signed_in", own_folder: false };
const work = (over: Partial<UsageAccount> = {}): UsageAccount => ({ id: "acc_work", label: "Work", active: false, state: "signed_out", own_folder: true, ...over });
const box = () => within(screen.getByRole("heading", { name: "Claude accounts on this computer" }).closest("section")!);
const press = (name: string) => click(box().getByRole("button", { name }));
const says = () => box().getAllByRole("listitem").map((li) => li.querySelector("p")!.textContent);
/** What the daemon has now, as the page reads it after an event. */
const now = (...accounts: UsageAccount[]) => {
  vi.mocked(api.usageAccounts).mockResolvedValue(accounts);
  return act(async () => useWatch.setState({ accounts }));
};

async function open(...accounts: UsageAccount[]) {
  vi.mocked(api.usageAccounts).mockResolvedValue(accounts);
  await monitoring();
  await click(door(WAY));
  await waitFor(() => expect(box()).toBeTruthy());
}
async function add(name: string) {
  await press("Add an account");
  fireEvent.change(box().getByRole("textbox", { name: "Its name" }), { target: { value: name } });
  await press("Go to the sign-in");
}

it("adds one by its name and opens its sign-in; the one in use stays in use", async () => {
  await open(OWN);
  expect(says()).toEqual(["This computer's own in use"]);
  await press("Add an account");
  expect(box().getByRole<HTMLInputElement>("textbox").value).toBe("Claude 2");
  expect(box().getByText("The one in use stays in use.")).toBeTruthy();
  await press("Cancel");
  expect(api.addUsageAccount).not.toHaveBeenCalled();

  vi.mocked(api.addUsageAccount).mockResolvedValue([OWN, work()]);
  vi.mocked(api.signInUsageAccount).mockResolvedValue({ started: true, command: "claude auth login" });
  vi.mocked(api.usageAccounts).mockResolvedValue([OWN, work({ signing_in: true })]);
  await add("Work");
  expect(api.addUsageAccount).toHaveBeenCalledWith({ label: "Work" });
  expect(api.signInUsageAccount).toHaveBeenCalledWith("acc_work");
  expect(says()).toEqual(["This computer's own in use", "Work waiting for you"]);
  expect(box().getByRole("status").textContent).toBe("Sign in to it in the window Claude Code opened.");
  expect(box().queryByRole("button", { name: "Sign in" })).toBeNull();

  await now(OWN, work({ state: "signed_in" }));
  expect(says()[1]).toBe("Work signed in");
  expect(api.switchUsageAccount).not.toHaveBeenCalled(); // only when asked to
  const after = [{ ...OWN, active: false }, work({ state: "signed_in", active: true })];
  vi.mocked(api.switchUsageAccount).mockResolvedValue(after);
  vi.mocked(api.usageAccounts).mockResolvedValue(after);
  await press("Use it");
  expect(api.switchUsageAccount).toHaveBeenCalledWith("acc_work");
  expect(says()).toEqual(["This computer's own signed in", "Work in use"]);
});

it("says that the window was closed before anybody signed in, and opens it again", async () => {
  await open(OWN, work({ signing_in: true }));
  await now(OWN, work());
  expect(box().getByRole("status").textContent).toBe("That window was closed before you were signed in.");
  vi.mocked(api.signInUsageAccount).mockResolvedValue({ started: true, command: "" });
  vi.mocked(api.usageAccounts).mockResolvedValue([OWN, work({ signing_in: true })]);
  await press("Sign in");
  expect(box().getByRole("status").textContent).toBe("Sign in to it in the window Claude Code opened.");
});

it("gives the line to run where no window opens, and looks again when asked to", async () => {
  await open(OWN, work());
  vi.mocked(api.signInUsageAccount).mockResolvedValue({ started: false, command: "CLAUDE_CONFIG_DIR=/x claude auth login" });
  await press("Sign in");
  expect(box().getByRole("status").textContent).toBe("No window opened. Run this to sign in: CLAUDE_CONFIG_DIR=/x claude auth login");
  vi.mocked(api.usageAccounts).mockResolvedValue([OWN, work({ state: "signed_in" })]);
  await press("Look again");
  expect(api.refreshUsage).toHaveBeenCalled();
  expect(says()[1]).toBe("Work signed in");
  expect(box().queryByRole("status")).toBeNull();
});

it("keeps the name and says why when it is refused", async () => {
  await open(OWN);
  vi.mocked(api.addUsageAccount).mockRejectedValue(new DaemonError(400, "bad_request", "there is already an account called Work"));
  await add("Work");
  expect(box().getByRole("alert").textContent).toBe("there is already an account called Work");
  expect(box().getByRole<HTMLInputElement>("textbox").value).toBe("Work");
  expect(api.signInUsageAccount).not.toHaveBeenCalled();
});

it("takes one out only when it is said again, and never the computer's own or the one in use", async () => {
  await open(OWN, work({ state: "signed_in" }));
  expect(box().getAllByRole("button", { name: "Remove" })).toHaveLength(1);
  await press("Remove");
  expect(box().getByText("Remove Work? I sign it out and delete its folder here. The subscription stays yours.")).toBeTruthy();
  await press("Keep it");
  expect(api.removeUsageAccount).not.toHaveBeenCalled();
  await press("Remove");
  vi.mocked(api.removeUsageAccount).mockRejectedValueOnce(new DaemonError(400, "bad_request", "the account's folder is in use")).mockResolvedValue([OWN]);
  await press("Remove it");
  expect(box().getByRole("alert").textContent).toBe("the account's folder is in use");
  vi.mocked(api.usageAccounts).mockResolvedValue([OWN]);
  await press("Remove it");
  expect(says()).toEqual(["This computer's own in use"]);
});
