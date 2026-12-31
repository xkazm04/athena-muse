// The bar at home in the whole window, over a mocked daemon: what stands on both sides of the switch, what opens under it,
// and that none of it stands anywhere else.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { FriendsAnswer, UsageAcross } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import type { DevicesView } from "../../lib/fleet";
import { resetMain, useMain } from "../../main/store";
import { deferred } from "../../testing/hands";
import { openShell, type MainState } from "../../testing/shell";
import { tidy } from "../../testing/tidy";
import { herIn } from "../her/testing/quiet";
import { resetHome } from "../home/store";
import { aHome, cafe, NOW } from "../home/testing/homes";
import { setLocale } from "../locale/t";
import { resetNeeds } from "../needs/store";
import { resetDevicesForTests } from "../settings/devices/store";
import { resetShell, usePop } from "../shell/state";
import { resetTrial } from "../trial/store";
import { trialOf, trialWay, USED_UP } from "../trial/testing/trials";
import { resetAround, useAround } from "./store";
import { across, devices, friend, friends, gpt, HERE, inHours, key, local, many, pc, phone, plan, there } from "./testing/around";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

interface Around {
  ways?: UsageAcross;
  devices?: DevicesView;
  friends?: FriendsAnswer;
  hash?: string;
  over?: MainState;
}
const FULL: Around = {
  ways: across([plan({ on: [{ ...HERE, in_use: true, model: "claude-opus-5-5" }, there()] }), key(), gpt(), local()], [there("Attic PC", { online: false })]),
  devices: devices(pc("Laptop"), phone("Phone", { last_seen: inHours(-0.5) })),
  friends: friends(friend("Jana"), friend("Klára", { projects: [] }), friend("Tomáš", { state: "away", heard: inHours(-3) }), friend("Martin", { state: "by_file" })),
};

async function home({ ways = across([]), devices: view = devices(), friends: people = friends(), hash = "#home", over = {} }: Around = {}) {
  vi.mocked(api.usageAcross).mockResolvedValue(ways);
  vi.mocked(api.devices).mockResolvedValue(view);
  vi.mocked(api.friends).mockResolvedValue(people);
  await openShell(hash, { spaces: [cafe], ...over });
  if (hash === "#home") await screen.findByRole("heading", { level: 1 });
}
const text = (el: Element | null | undefined) => el?.textContent;
const named = (el: Element | null | undefined) => el?.getAttribute("aria-label");
const click = (el: Element) => act(async () => void fireEvent.click(el));
const press = (key: string) => act(async () => void fireEvent.keyDown(document.body, { key }));
const bar = () => within(document.querySelector<HTMLElement>("[data-lm-bar]")!);
const group = (name: RegExp) => bar().queryByRole("button", { name });
const WAYS = /^What I can think with/;
const DEVICES = /^Your devices/;
const FRIENDS = /^Friends/;
const open = async (name: RegExp) => {
  await click(group(name)!);
  await waitFor(() => expect(document.querySelector(".lm-wg[aria-busy]")).toBeNull()); // its rows come with the next frames
  return within(screen.getByRole("dialog"));
};
const lines = (of: { getAllByRole: typeof screen.getAllByRole }) => of.getAllByRole("listitem").map((li) => [...li.children].map(text).filter(Boolean));

beforeEach(() => {
  localStorage.clear();
  document.documentElement.setAttribute("data-motion", "calm");
  Object.assign(window, { innerWidth: 1280, innerHeight: 800 });
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  resetShell();
  resetNeeds();
  window.location.hash = "#home";
  resetMain();
  resetHome();
  resetAround();
  resetDevicesForTests();
  herIn("home");
  vi.mocked(api.home).mockResolvedValue(aHome());
  vi.mocked(api.needs).mockResolvedValue({ needs: [] });
  vi.mocked(api.spaces).mockResolvedValue([cafe]);
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.conversation).mockResolvedValue([]);
  vi.mocked(api.askFriends).mockResolvedValue({ ok: true } as never);
  vi.mocked(api.refreshUsage).mockResolvedValue(undefined as never);
});

tidy();

describe("beside the switch", () => {
  it("stand the ways she can think, the devices and the friends, each saying in words how it is", async () => {
    await home(FULL);
    expect(named(group(WAYS))).toBe(
      "What I can think with; Claude Max: Week 62% used, starts again Tuesday, 4 PM; ChatGPT Plus: Week 81% used, out Tue est., starts again Thursday, 9 AM; qwen3-coder-30b: no limit",
    );
    expect(text(group(WAYS))).toContain("62% usedout Tue est.no limit+1");
    expect(named(group(DEVICES))).toBe("Your devices: Laptop: online, Phone: seen 30 min ago");
    await waitFor(() => expect(named(group(FRIENDS))).toBe("Friends: 2 friends are online"));
    expect(text(group(FRIENDS))).toBe("2");
  });

  it("stands nothing where there is nothing to say, and the first evening has one figure", async () => {
    await home({ ways: across([plan()]) });
    expect(text(group(WAYS))).toBe("62% used");
    expect([group(DEVICES), group(FRIENDS)]).toEqual([null, null]);
    act(() => useAround.setState({ ways: across([]) }));
    expect(group(WAYS)).toBeNull();
  });

  it("they stand nowhere else, and nothing is read for them there", async () => {
    await home({ ...FULL, hash: "#settings/engine" });
    expect([group(WAYS), group(DEVICES), group(FRIENDS)]).toEqual([null, null, null]);
    expect([api.usageAcross, api.friends, api.askFriends].map((f) => vi.mocked(f).mock.calls.length)).toEqual([0, 0, 0]);
  });

  it("only those she thinks with stand there, and the others are counted; while there is none, the first she could go", async () => {
    await home({ ways: across([plan({ on: [{ ...HERE, in_use: true }] }), gpt(), key(), local()]) });
    expect(document.querySelectorAll(".lm-ways .lm-way")).toHaveLength(3);
    expect(text(group(WAYS))).toMatch(/\+1$/);
    act(() => useAround.setState({ ways: across([key(), plan()]) }));
    expect(text(group(WAYS))).toMatch(/\+1$/);
  });

  it("many devices are one figure", async () => {
    await home({ devices: devices(...["Laptop", "Studio PC", "Server"].map((n) => pc(n)), pc("Attic PC", { presence: "unreachable" })) });
    expect(text(group(DEVICES)!.querySelector("[data-compact]"))).toContain("4 of 5 on");
  });

  it("nobody is there before the friends were asked, so no number is told", async () => {
    const asked = deferred<never>();
    vi.mocked(api.askFriends).mockReturnValue(asked.promise);
    await home({ friends: friends(friend("Jana", { state: "away" })) });
    expect(named(group(FRIENDS))).toBe("Friends: Asking who is there");
    expect(text(group(FRIENDS))).toBe("");
    await act(async () => asked.resolve(undefined as never));
    expect(named(group(FRIENDS))).toBe("Friends: No friend is online");
    expect(text(group(FRIENDS))).toBe("0");
  });
});

describe("what she can think with", () => {
  const rows = () => [...document.querySelectorAll<HTMLElement>(".lm-wg__way")];
  const said = (of: Element) => [...of.children].filter((x) => !x.classList.contains("lm-gone")).map(text).filter(Boolean);

  it("opens with what is paid by the month beside what is paid by use, and all limits of the one she goes", async () => {
    await home(FULL);
    const panel = await open(WAYS);
    expect(panel.getAllByRole("heading", { level: 5 }).map(text)).toEqual(["Monthly subscriptions", "Paid API keys"]);
    expect(rows().map(said)).toEqual([
      ["Claude Max62%", "Session21%10:10 PMWeek62%Tuesday, 4 PM", "in use here, also on Laptop"],
      ["ChatGPT Plus81%", "in use on Laptop, also here · starts again Thursday, 9 AM", "At this pace it runs out early: Tuesday, 9 AM (est.)."],
      ["qwen3-coder-30bno limit", "in use on Studio PC"],
      ["Anthropic API key$11.40 of $20 est.", "on this computer · starts again Friday"],
    ]);
    expect(panel.getByText("Attic PC is off. I don't know what it uses.")).toBeTruthy();
    expect(panel.getByText(/Not in use: OpenAI API key, Muse Code, Meta API key/)).toBeTruthy();
    expect(text(panel.getByRole("status"))).toContain("Read 6 min ago");
    await click(panel.getByRole("link", { name: "Engine and keys" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(window.location.hash).toBe("#settings/engine")); // or it arrives in the next test
  });

  it("holds five plans and five keys of one provider and one of each other, in groups, and in the bar only those in use", async () => {
    await home({ ways: across(many()) });
    expect([...document.querySelectorAll(".lm-ways .lm-way:not([data-off])")].map((x) => (x as HTMLElement).dataset.way)).toEqual(["plan:claude_code:0", "plan:codex", "key:anthropic:1"]);
    expect(text(group(WAYS))).toMatch(/\+10$/);
    const panel = await open(WAYS);
    expect(rows()).toHaveLength(13);
    expect([...document.querySelectorAll(".lm-wg__name")].map(text)).toEqual(["Claude plan5", "Anthropic API key5"]);
    // the one she goes has its limits open; another shows them when it is pressed
    const limits = () => rows().filter((r) => r.querySelector(".lm-wg__limits")).map((r) => text(r.querySelector("b")));
    expect(limits()).toEqual(["Studio"]);
    await click(panel.getByRole("button", { name: /Research/ }));
    expect(limits()).toEqual(["Studio", "Research"]);
    await click(panel.getByRole("button", { name: /Studio/ }));
    expect(limits()).toEqual(["Research"]);
  });

  it("is read again when they ask, and says when it could not be", async () => {
    await home(FULL);
    const panel = await open(WAYS);
    const read = deferred<never>();
    vi.mocked(api.refreshUsage).mockReturnValueOnce(read.promise);
    await click(panel.getByRole("button", { name: "Read again" }));
    expect(text(panel.getByRole("status"))).toBe("Reading");
    vi.mocked(api.usageAcross).mockResolvedValue(across([plan({ windows: [{ ...plan().windows[1]!, used_pct: 64, read_at: inHours(0) }] })]));
    await act(async () => read.resolve(undefined as never));
    expect(text(panel.getByRole("status"))).toContain("Read just now");
    expect(text(group(WAYS))).toContain("64% used");
    vi.mocked(api.refreshUsage).mockRejectedValueOnce(new DaemonError(0, "bad_request", "gone"));
    await click(panel.getByRole("button", { name: "Read again" }));
    expect(text(panel.getByRole("status"))).toContain("I could not read it now.");
  });
});

describe("the devices and the friends", () => {
  it("the devices open with how each stands and what she thinks with there", async () => {
    await home(FULL);
    const panel = await open(DEVICES);
    expect(lines(panel)).toEqual([
      ["Desk", "this computer", "thinks with Claude Max"],
      ["Laptop", "online", "thinks with ChatGPT Plus"],
      ["Phone", "seen 30 min ago"],
    ]);
    expect(panel.getByText("2 of 3 on")).toBeTruthy();
    await click(panel.getByRole("link", { name: "Connect a device" }));
    await waitFor(() => expect(useMain.getState().route).toMatchObject({ view: "devices" }));
  });

  it("the friends open with their names, those who are there first, and lead to what is shared with them", async () => {
    await home(FULL);
    const panel = await open(FRIENDS);
    expect(lines(panel)).toEqual([
      ["J", "Jana", "online", "Café on Linden Street"],
      ["K", "Klára", "online"],
      ["T", "Tomáš", "last there 3 h ago", "Café on Linden Street"],
      ["M", "Martin", "by file only", "Café on Linden Street"],
    ]);
    expect(panel.getByText("2 of 4 online")).toBeTruthy();
    await click(panel.getAllByRole("link", { name: "Café on Linden Street" })[0]!);
    await waitFor(() => expect(useMain.getState().route).toMatchObject({ view: "lumen", id: "spc_cafe" }));
  });

  it("the ways' panel is there with the press, and its rows come with the frames after it", async () => {
    await home({ ways: across(Array.from({ length: 9 }, (_, i) => key({ id: `key_${i}` }))) });
    fireEvent.click(group(WAYS)!);
    const rows = () => screen.getByRole("dialog").querySelectorAll(".lm-wg__way").length;
    expect(rows()).toBeGreaterThan(0);
    expect(rows()).toBeLessThan(9);
    await waitFor(() => expect(rows()).toBe(9));
  });

  it("one panel is open at a time; Escape closes it and gives the focus back", async () => {
    await home(FULL);
    group(DEVICES)!.focus();
    await open(DEVICES);
    expect(group(DEVICES)?.getAttribute("aria-expanded")).toBe("true");
    await click(group(FRIENDS)!);
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(named(screen.getByRole("dialog"))).toBe("Friends");
    await press("Escape");
    expect(screen.queryByRole("dialog")).toBeNull();
    group(WAYS)!.focus();
    await open(WAYS);
    await press("Escape");
    expect(document.activeElement).toBe(group(WAYS));
  });
});

it("in Arabic all of it is said too", async () => {
  await home(FULL);
  await act(async () => setLocale("ar"));
  const says = (el: Element | null) => el?.textContent?.replace(/[\u200e\u2066-\u2069]/g, "");
  expect(says(bar().getByRole("button", { name: /^ما أستطيع التفكير به/ }))).toContain("استُخدم 62%");
  await click(bar().getByRole("button", { name: /^الأصدقاء/ }));
  expect(named(screen.getByRole("dialog"))).toBe("الأصدقاء");
});

describe("the free trial", () => {
  beforeEach(() => void resetTrial());

  it("stands in the row as any other way: its mark, what is left, and its line", async () => {
    await home({ ways: across([plan(), trialWay()]) });
    const [max, trial] = [...document.querySelectorAll<HTMLElement>(".lm-way")];
    expect(text(trial)).toBe("$3.20 left");
    expect([...trial!.children].map((el) => el.className)).toEqual([...max!.children].map((el) => el.className));
    const mark = trial!.querySelector(".lm-way__mark ellipse")!;
    // the oval that holds her and the line through it, as in a box of 100: 32.8 by 38, and 4 to 96
    expect([Number(mark.getAttribute("rx")) / 0.24, Number(mark.getAttribute("ry")) / 0.24].map(Math.round)).toEqual([33, 38]);
    expect(trial!.querySelector<HTMLElement>(".lm-gone__used")!.style.getPropertyValue("--lm-at")).toBe(String(1 - 3.2 / 5));
  });

  it("its panel says what was given, what is used and until when, what an answer and a page took, and leads on", async () => {
    vi.mocked(api.trial).mockResolvedValue(trialOf({ question: { n: 4, usd: 0.06 }, page: { n: 1, usd: 1.4 } }));
    await home({ ways: across([trialWay()]) });
    const it = await open(WAYS);
    expect(it.getByText(/\$3\.20 of \$5 left/)).toBeTruthy();
    expect(text(document.querySelector(".lm-wg__used"))).toBe("36%");
    expect(text(document.querySelector(".lm-wg__way > small"))).toContain("ends January 19");
    expect(await it.findByText("So far an answer took about $0.06 and a page about $1.40 (est.).")).toBeTruthy();
    expect(it.getByRole("link", { name: "How to go on" }).getAttribute("href")).toBe("#settings/engine");
    // "starts again" would be a promise: a gift does not
    expect(it.queryByText("starts again")).toBeNull();
  });

  it("is in the person's colour when little is left, and when nothing is the ways on stand in its panel", async () => {
    vi.mocked(api.trial).mockResolvedValue(USED_UP);
    await home({ ways: across([trialWay({ room: "low" }, { left_usd: 0.8 })]) });
    expect(document.querySelector<HTMLElement>(".lm-way")!.dataset.room).toBe("low");
    vi.mocked(api.usageAcross).mockResolvedValue(across([trialWay({ room: "out" }, { state: "used_up", left_usd: 0 })]));
    await act(async () => useMain.getState().handleEvent({ type: "trial" }));
    await waitFor(() => expect(text(document.querySelector(".lm-way"))).toBe("used up"));
    const it = await open(WAYS);
    expect(within(await it.findByRole("group", { name: "Ways to go on" })).getAllByRole("button")).toHaveLength(1);
    await click(it.getByRole("link", { name: /^Something of your own/ }));
    expect(usePop.getState().open).toBeNull();
    await waitFor(() => expect(useMain.getState().route).toMatchObject({ view: "setup", step: "engine" }));
  });

  it("is not named among what is not in use: who has no invitation is not told of one", async () => {
    await home({ ways: across([plan()]) });
    const it = await open(WAYS);
    expect(text(it.getByText(/^Not in use/))).not.toMatch(/trial/i);
    expect(api.trial).not.toHaveBeenCalled();
  });

  it("without a figure of our service's its line is dotted, and it says so", async () => {
    await home({ ways: across([trialWay({ room: "unknown" }, { state: "unreachable" })]) });
    expect(document.querySelector<HTMLElement>(".lm-way .lm-gone")!.dataset.room).toBe("unknown");
    expect((await open(WAYS)).getByText("Our service does not answer right now. This is what it said last.")).toBeTruthy();
  });
});
