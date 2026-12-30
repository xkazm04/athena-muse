// "Also on your other computers" in a project's own settings (ADR 0206): nobody connected, off with who can take it and why
// one cannot, on with every way a copy can stand, taking over, keeping it here, and the earlier versions. The real page.
import { act, fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { BothState, BothView } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { useMain } from "../../main/store";
import { deferred } from "../../testing/hands";
import { openShell } from "../../testing/shell";
import { tidy } from "../../testing/tidy";
import { setLocale } from "../locale/t";
import { space } from "../places/testing/spaces";
import { useLocalPrefs } from "../prefs";
import { resetShell } from "../shell/state";
import { alone, KEPT, LAPTOP, onBoth, STUDIO } from "./fixtures";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../lib/notify");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const TITLE = "Also on your other computers";
const box = () => screen.getByRole("region", { name: TITLE });
const press = (name: string) => act(async () => void fireEvent.click(within(box()).getByRole("button", { name })));
const open = () => openShell("#projects/spc_a", { spaces: [space()] });
const answers = (view: BothView) => vi.mocked(api.both).mockResolvedValue(view);
const changed = (event: { space_id?: string } = { space_id: "spc_a" }) => act(async () => useMain.getState().handleEvent({ type: "both_changed", ...event }));

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  document.documentElement.setAttribute("data-motion", "calm");
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.spaceRoutines).mockResolvedValue([]);
  vi.mocked(api.spaceSites).mockResolvedValue([]);
  vi.mocked(api.spaceApps).mockResolvedValue([]);
  vi.mocked(api.listAgents).mockResolvedValue([]);
  vi.mocked(api.retention).mockResolvedValue({ space_id: "spc_a", kept: [], stopped: [], elsewhere: "", erase: "" });
  vi.mocked(api.bothOffers).mockResolvedValue({ offers: [] });
});
tidy();

describe("before it is on another computer", () => {
  it("says that it reads, then why it could not, and tries again", async () => {
    const first = deferred<BothView>();
    vi.mocked(api.both).mockReturnValueOnce(first.promise);
    await open();
    expect(box().textContent).toContain("Looking at your other computers");
    await act(async () => first.reject(new DaemonError(500, "engine_unavailable", "Damaged.")));
    expect(within(box()).getByRole("alert").textContent).toContain("Damaged.");
    answers(alone());
    await press("Try again");
    expect(within(box()).getByRole("button", { name: "Put it on Laptop too" })).toBeTruthy();
  });

  it.each([
    ["nobody is connected", () => answers(alone({ others: [] }))],
    ["this Athena works with no other device", () => vi.mocked(api.both).mockRejectedValue(new DaemonError(400, "bad_request", "Off.", { code: "both.off", values: {} }))],
  ])("leads to connecting where %s", async (_, given) => {
    given();
    await open();
    expect(box().textContent).toContain("No other computer of yours is connected.");
    await press("Connect one");
    expect(useMain.getState().route).toEqual({ view: "settings", item: "devices" });
  });

  it("is not there for a daemon that does not know it, and the page stands", async () => {
    vi.mocked(api.both).mockRejectedValue(new DaemonError(404, "bad_request", "Not Found"));
    await open();
    expect(screen.queryByRole("region", { name: TITLE })).toBeNull();
    expect(screen.getByRole("region", { name: "Name and brief" })).toBeTruthy();
  });

  it("offers it to a computer that can, and says in its place why one cannot", async () => {
    answers(alone({ others: [LAPTOP, { ...STUDIO, reason: "Old.", reason_code: { code: "both.older", values: { device: "Studio" } } }] }));
    vi.mocked(api.offerBoth).mockImplementation(async () => {
      const now = onBoth({ devices: [{ ...LAPTOP, state: "offered" }] });
      answers(now);
      return now;
    });
    await open();
    expect(box().textContent).toContain("Athena on Studio is an older version");
    expect(within(box()).queryByRole("button", { name: "Put it on Studio too" })).toBeNull();
    await press("Put it on Laptop too");
    expect(api.offerBoth).toHaveBeenCalledExactlyOnceWith("spc_a", "dev_laptop");
    expect(box().textContent).toContain("Waits for your yes there");
  });

  it("says under the button why it was refused", async () => {
    answers(alone());
    vi.mocked(api.offerBoth).mockRejectedValue(new DaemonError(400, "bad_request", "Gone.", { code: "both.no_device", values: {} }));
    await open();
    await press("Put it on Laptop too");
    expect(within(box()).getByRole("alert").textContent).toBe("That computer is not connected with this one.");
  });

  it("says why the project itself stays here, and offers nothing", async () => {
    answers(alone({ reason: "Shared.", reason_code: { code: "both.shared", values: {} } }));
    await open();
    expect(box().textContent).toContain("shared with other people");
    expect(within(box()).queryByRole("button", { name: /Put it on/ })).toBeNull();
  });

  it("reads again when it is learnt what a computer can do", async () => {
    answers(alone({ others: [{ ...LAPTOP, reason: "Not known.", reason_code: { code: "both.not_known", values: { device: "Laptop" } } }] }));
    await open();
    answers(alone());
    await changed({});
    expect(within(box()).getByRole("button", { name: "Put it on Laptop too" })).toBeTruthy();
  });
});

describe("once it is on both", () => {
  it.each<[BothState, string]>([
    ["offered", "Waits for your yes there"],
    ["declined", "You said no there"],
    ["in_step", "Both have the same"],
    ["catching_up", "still lacks something"],
    ["away", "Cannot be reached now"],
    ["ended", "Keeps its copy for itself now"],
    ["refused", "Does not let this computer in any more"],
    ["clock", "a day or more apart"],
  ])("words %s", async (state, words) => {
    answers(onBoth({ devices: [{ ...LAPTOP, state, heard: new Date(Date.now() - 3 * 3_600_000).toISOString() }] }));
    await open();
    expect(box().textContent).toContain(words);
    // when both last had the same is told while they may not have it
    expect(box().textContent?.includes("Both last had the same: 3 hours ago")).toBe(state !== "in_step");
  });

  it("offers it anew to one that said no", async () => {
    answers(onBoth({ devices: [{ ...LAPTOP, state: "declined" }], others: [LAPTOP] }));
    await open();
    expect(within(box()).getAllByText("Laptop")).toHaveLength(1);
    expect(within(box()).getByRole("button", { name: "Put it on Laptop too" })).toBeTruthy();
  });

  it("follows what the daemon says of this project, and reads again after missed events", async () => {
    answers(onBoth());
    await open();
    answers(onBoth({ devices: [{ ...LAPTOP, state: "away" }] }));
    await changed({ space_id: "spc_other" });
    expect(box().textContent).not.toContain("Cannot be reached now");
    await changed();
    expect(box().textContent).toContain("Cannot be reached now");
    answers(onBoth());
    await act(async () => useMain.getState().handleEvent({ type: "resync" }));
    expect(box().textContent).toContain("Both have the same");
  });

  it("takes over here, and says what that means while the other one is away, before and after", async () => {
    const away = { devices: [{ ...LAPTOP, state: "away" as const }] };
    answers(onBoth({ ...away, charge: LAPTOP.device, charge_name: "Laptop" }));
    vi.mocked(api.takeCharge).mockImplementation(async () => {
      answers(onBoth(away));
      return onBoth(away);
    });
    await open();
    expect(box().textContent).toContain("Laptop does the nights and routines.");
    expect(box().textContent).toContain("Until Laptop is reached again, it may do the same work too.");
    expect(box().textContent).toContain("Schedules and a live twin stay on the computer they were made on, and work only while it is in charge.");
    await press("Take over here");
    expect(api.takeCharge).not.toHaveBeenCalled();
    expect(within(box()).getByRole("group", { name: "Take over here?" }).textContent).toContain("made on Laptop will wait until it is in charge again.");
    await press("Take over here");
    expect(api.takeCharge).toHaveBeenCalledExactlyOnceWith("spc_a");
    expect(box().textContent).toContain("This computer does the nights and routines.");
    expect(box().textContent).toContain("Until Laptop is reached again");
    expect(within(box()).queryByRole("button", { name: "Take over here" })).toBeNull();
    answers(onBoth());
    await changed();
    expect(box().textContent).not.toContain("Until Laptop is reached again");
  });

  it("says nothing of the same work twice while the other one hears of it", async () => {
    answers(onBoth({ charge: LAPTOP.device, charge_name: "Laptop" }));
    await open();
    expect(within(box()).getByRole("button", { name: "Take over here" })).toBeTruthy();
    expect(box().textContent).not.toContain("same work too");
  });

  it("keeps it only here once that was asked, and the keyboard stays in the box", async () => {
    answers(onBoth());
    vi.mocked(api.stopBoth).mockImplementation(async () => {
      answers(alone());
      return alone();
    });
    await open();
    const first = within(box()).getByRole("button", { name: "Keep it only here" });
    act(() => first.focus());
    await act(async () => void fireEvent.click(first));
    expect(api.stopBoth).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(box().querySelector(".bo-box"));
    const ask = within(box()).getByRole("group", { name: "Keep it only here?" });
    expect(ask.textContent).toContain("Both keep their copy.");
    await act(async () => void fireEvent.click(within(ask).getByRole("button", { name: "Keep it only here" })));
    expect(api.stopBoth).toHaveBeenCalledExactlyOnceWith("spc_a");
    expect(within(box()).getByRole("button", { name: "Put it on Laptop too" })).toBeTruthy();
  });

  it("reads in Arabic, from right to left", async () => {
    answers(onBoth({ charge: LAPTOP.device, charge_name: "Laptop" }));
    await open();
    await act(async () => setLocale("ar"));
    const here = screen.getByRole("region", { name: "على حواسيبك الأخرى أيضًا" });
    expect(here.textContent).toContain("ولا تعمل إلا ما دام هو المسؤول");
    await act(async () => void fireEvent.click(within(here).getByRole("button", { name: "تولَّ ذلك هنا" })));
    expect(within(here).getByRole("group", { name: "هل تتولى ذلك هنا؟" }).textContent).toContain("ستنتظر الجداول");
  });
});

describe("the earlier versions", () => {
  const list = async () => {
    await press("2 earlier versions");
    return screen.queryByRole("list", { name: "Earlier versions" });
  };

  it("has no line while nothing was kept", async () => {
    answers(onBoth());
    await open();
    expect(within(box()).queryByRole("button", { name: /earlier version/ })).toBeNull();
  });

  it("lists what it was, its words, where and when, to copy", async () => {
    answers(onBoth({ kept: 2 }));
    vi.mocked(api.bothKept).mockResolvedValue({ kept: [KEPT, { ...KEPT, id: "kept_2", what: "something_new", title: "", text: "Other words" }] });
    const write = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: write } });
    await open();
    const rows = within((await list())!).getAllByRole("listitem");
    expect(rows[0]!.textContent).toContain("Goal · Written on Laptop · ");
    expect(rows[0]!.textContent).toContain("It survives a reload.");
    expect(rows[1]!.textContent).toContain("Something in the project");
    expect(rows[1]!.querySelector("b")).toBeNull(); // the project's own name and brief have no title
    await act(async () => void fireEvent.click(within(rows[0]!).getByRole("button", { name: "Copy" })));
    expect(write).toHaveBeenCalledExactlyOnceWith("Keep the basket\nIt survives a reload.");
    vi.unstubAllGlobals();
  });

  it("says that it reads, that nothing is kept, and why it could not be read", async () => {
    answers(onBoth({ kept: 2 }));
    const first = deferred<never>();
    vi.mocked(api.bothKept).mockReturnValueOnce(first.promise);
    await open();
    expect(await list()).toBeNull();
    expect(box().textContent).toContain("Reading the earlier versions");
    await act(async () => first.reject(new DaemonError(500, "engine_unavailable", "Damaged.")));
    expect(within(box()).getByRole("alert").textContent).toContain("Damaged.");
    vi.mocked(api.bothKept).mockResolvedValue({ kept: [] });
    await press("Try again");
    expect(box().textContent).toContain("No earlier version is kept.");
  });
});

