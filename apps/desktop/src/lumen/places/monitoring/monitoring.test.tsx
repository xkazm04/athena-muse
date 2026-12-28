// Monitoring in the whole window, over a mocked daemon: what each half says of a life, the way deeper and back, and that
// each act does what its route does.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { LedgerPage, Routine, UsageAccount, UsageAcross, UsageSetting } from "../../../lib/contract";
import { resetMain } from "../../../main/store";
import { openShell } from "../../../testing/shell";
import { tidy } from "../../../testing/tidy";
import { resetAround } from "../../around/store";
import { across, gpt, HERE, inHours, key, local, plan, there, week } from "../../around/testing/around";
import { herIn } from "../../her/testing/quiet";
import { aHome, cafe, NOW } from "../../home/testing/homes";
import { setLocale } from "../../locale/t";
import { resetNeeds } from "../../needs/store";
import { resetShell } from "../../shell/state";
import { resetWatch } from "./store";
import { useViews } from "./view";

vi.mock("../../../lib/api");
vi.mock("../../../lib/windows");
vi.mock("../../../lib/daemon", async (real) => (await import("../../../testing/quiet")).quietDaemon(await real()));

const used = { ...HERE, in_use: true, model: "claude-opus-5-5" };
const out = plan({ on: [used], room: "out", until: week().resets_at, windows: [week({ used_pct: 97 })] });
const studio = plan({ id: "plan:claude_code:acc_studio", name: "Studio", on: [HERE], windows: [week({ used_pct: 10, unused_pct: 60 })] });
const LIFE = across([out, studio, key(), gpt(), local({ on: [there("Studio PC", { in_use: true, model: "qwen3" })] })], [there("Attic PC", { online: false })]);
const setting = (k: string, value: UsageSetting["value"], over: Partial<UsageSetting> = {}): UsageSetting => ({ key: k, label: k, kind: "number", value, ...over }) as UsageSetting;
const SETTINGS = [setting("hold_at_pct", 95, { min: 50, max: 100, unit: "percent" }), setting("auto_switch", false), setting("notify_unused_pct", 30), setting("notify_budget_pct", 80, { min: 10, max: 100, unit: "percent" }), setting("budget_usd.anthropic", 20, { unit: "USD" })];
const LEDGER = {
  rows: [{ id: 1, ts: inHours(-2), surface: "chat", space_id: cafe.id, engine: "claude_code", model: "m", cost_estimated: true, latency_ms: 1, ok: true }],
  totals: { calls: 1 },
  months: [{ month: "2026-12", calls: 1, cost_usd: 0, cost_estimated: true, plan_calls: 1, plan_usd: 1.25 }],
} as unknown as LedgerPage;
const routine = (id: string, name: string, can_wait = false) => ({ id, name, can_wait, space_id: cafe.id, state: "on" }) as unknown as Routine;
const ACCOUNTS = [
  { id: "acc_default", label: "Default", active: true },
  { id: "acc_studio", label: "Studio", active: false },
] as UsageAccount[];

async function monitoring(ways: UsageAcross = LIFE) {
  vi.mocked(api.usageAcross).mockResolvedValue(ways);
  await openShell("#monitoring", { spaces: [cafe] });
  await waitFor(() => expect(document.querySelector('[data-page="monitoring"][aria-busy="false"]')).not.toBeNull());
}
const page = () => document.querySelector<HTMLElement>('[data-page="monitoring"]')!;
const door = (name: string) => page().querySelector<HTMLElement>(`[data-door="${name}"]`)!;
const click = (el: Element) => act(async () => void fireEvent.click(el));
const WAY = "way:plan:claude_code:acc_default";

beforeEach(() => {
  localStorage.clear();
  document.documentElement.setAttribute("data-motion", "calm");
  Object.assign(window, { innerWidth: 1440, innerHeight: 900 });
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  resetShell();
  resetNeeds();
  resetMain();
  resetAround();
  resetWatch();
  useViews.setState({ stack: [] });
  herIn("home");
  vi.mocked(api.home).mockResolvedValue(aHome());
  vi.mocked(api.needs).mockResolvedValue({ needs: [] });
  vi.mocked(api.spaces).mockResolvedValue([cafe]);
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.conversation).mockResolvedValue([]);
  vi.mocked(api.usage).mockResolvedValue({ plans: [], keys: [], holding: [] });
  vi.mocked(api.usageSettings).mockResolvedValue(SETTINGS);
  vi.mocked(api.usageAccounts).mockResolvedValue(ACCOUNTS);
  vi.mocked(api.globalSpend).mockResolvedValue({} as never);
  vi.mocked(api.ledger).mockResolvedValue(LEDGER);
  vi.mocked(api.everyRoutine).mockResolvedValue([routine("rt_1", "Letters"), routine("twin:x", "A twin")]);
  vi.mocked(api.usageHistory).mockResolvedValue({ source: "", window: "", readings: [] } as never);
  vi.mocked(api.refreshUsage).mockResolvedValue(undefined as never);
});

tidy();

const half = (of: "plan" | "key") => page().querySelector<HTMLElement>(`[data-half="${of}"]`)!;
const lanes = (of: "plan" | "key") => [...half(of).querySelectorAll<HTMLElement>("li > button[data-door]")];
const texts = (of: "plan" | "key") => lanes(of).map((l) => l.querySelector(".lm-monitoring__lanename")!.textContent);

describe("the two halves", () => {
  it("say the one thing that matters, and have subscriptions on one side and keys on the other", async () => {
    await monitoring();
    expect(page().textContent).toContain("Little is left of Claude Max until");
    expect(screen.getByRole("button", { name: "Go on with Claude Max · Studio" })).toBeTruthy();
    expect(texts("plan")).toEqual([expect.stringMatching(/^Claude Max3% leftDeskuntil Tue$/), expect.stringMatching(/^ChatGPT Plus19% leftLaptopruns out Tue, est\.$/), expect.stringMatching(/^Claude Max · Studio90% left/)]);
    expect(texts("key")).toEqual([expect.stringMatching(/^Anthropic\$11\.40 of \$20/)]);
    expect(door("went:plan").textContent).toBe("Worth $1.25 here this month, est.");
    expect(door("went:key").textContent).toMatch(/^\$11\.40 this month/);
    expect(door("unused").textContent).toMatch(/^60% of Claude Max · Studio would be left over/);
    expect(document.querySelectorAll("h1")).toHaveLength(1);
  });

  it("show no model of their own, and say who works without an account", async () => {
    await monitoring();
    expect(page().textContent).toContain("Studio PC works without an account");
    expect(page().textContent).not.toMatch(/qwen/i);
  });

  it("say on which computer an account is that has a namesake, also of this one", async () => {
    await monitoring(across([plan(), key(), key({ id: "dev_laptop/key:anthropic", on: [there()] }, { spent_usd: 3 })]));
    expect(texts("key")).toEqual([expect.stringContaining("Desk"), expect.stringContaining("Laptop")]);
  });

  it("keep what is not asked for until a lane is pointed at, and say it to who listens", async () => {
    await monitoring();
    const tip = door(WAY).querySelector(".lm-monitoring__lanetip")!;
    expect(tip.textContent).toMatch(/^Week: 3% left, starts again /);
    expect(door(WAY).getAttribute("aria-label")).toContain("Week: 3% left");
    expect(door("way:key:anthropic").querySelector(".lm-monitoring__lanetip")!.textContent).toContain("$11.40 of $20 spent this month, est.");
  });

  it("invite who has only one kind, or none", async () => {
    await monitoring(across([plan()]));
    expect(lanes("plan")).toHaveLength(1);
    expect(within(half("key")).getByRole("link", { name: "Add a key" }).getAttribute("href")).toBe("#settings/engine");
    expect(half("key").querySelector("svg")).toBeNull();
  });

  it("say so when there is nothing yet", async () => {
    await monitoring(across([]));
    expect(page().textContent).toContain("I have nothing to think with yet.");
    expect(within(page()).getAllByRole("link").every((a) => a.getAttribute("href") === "#settings/engine")).toBe(true);
  });

  it("let those wait that have no room, and turn to them", async () => {
    const keys = Array.from({ length: 40 }, (_, i) => key({ id: `dev_${i}/key:openai`, on: [there(`Lab ${i}`)] }, { spent_usd: 100 - i }));
    await monitoring(across([plan(), ...keys]));
    const shown = lanes("key").length;
    expect(shown).toBeGreaterThan(8);
    expect(shown).toBeLessThan(40);
    await click(within(half("key")).getByRole("button", { name: `${40 - shown} more` }));
    expect(texts("key")[0]).toContain(`Lab ${shown}`);
    expect(lanes("plan")).toHaveLength(1);
  });
});

it("keeps what would be left over when the reading is old, and says of when it is", async () => {
  const read_at = inHours(-3);
  await monitoring(across([out, { ...studio, state: "stale", room: "unknown", windows: [week({ used_pct: 10, unused_pct: 60, read_at })] }]));
  expect(door("unused").textContent).toMatch(/^60% of Claude Max · Studio would be left over .*, est\. from what I read .*3 h/);
});

it("opens one whole, and Escape and the button lead back to what was pressed", async () => {
  await monitoring();
  await click(door(WAY));
  expect(document.querySelector(".lm-monitoring__deep h2")!.textContent).toBe("Claude Max");
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Everything" }));
  await act(async () => void fireEvent.keyDown(document.body, { key: "Escape" }));
  await waitFor(() => expect(document.querySelector(".lm-monitoring__deep")).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(door(WAY)));
  await click(door("went:key"));
  await click(screen.getByRole("button", { name: "Everything" }));
  expect(document.querySelector(".lm-monitoring__deep")).toBeNull();
});

it("goes on with the other account when it is asked to", async () => {
  vi.mocked(api.switchUsageAccount).mockResolvedValue(ACCOUNTS.map((a) => ({ ...a, active: !a.active })));
  await monitoring();
  await click(within(page()).getByRole("button", { name: "Go on with Claude Max · Studio" }));
  expect(api.switchUsageAccount).toHaveBeenCalledWith("acc_studio");
  expect(page().textContent).toContain("I go on with Claude Max · Studio from the next call.");
});

it("is said in Arabic", async () => {
  await monitoring();
  await act(async () => setLocale("ar"));
  await waitFor(() => expect(page().textContent!.replace(/[\u200e\u2066-\u2069]/g, "")).toContain("بقي القليل من Claude Max"));
});

it("says that it could not be read, and asks again", async () => {
  vi.mocked(api.usageAcross).mockRejectedValue(new Error("no"));
  await openShell("#monitoring", { spaces: [cafe] });
  expect((await screen.findByRole("alert")).textContent).toContain("I could not read what is left.");
});

it("names what is missing when only a part could be read", async () => {
  vi.mocked(api.ledger).mockRejectedValue(new Error("no"));
  await monitoring();
  await waitFor(() => expect(page().textContent).toContain("I could not read the calls."));
  expect(door("went:plan")).toBeNull();
});

describe("one way whole", () => {
  it("changes where routines are held, and says a refusal beside it", async () => {
    await monitoring();
    await click(door(WAY));
    const row = () => screen.getByRole("group", { name: "Routines that can wait are held from" });
    vi.mocked(api.setUsageSetting).mockResolvedValue(SETTINGS.map((s) => (s.key === "hold_at_pct" ? { ...s, value: 90 } : s)));
    await click(within(row()).getByRole("button", { name: "Less" }));
    expect(api.setUsageSetting).toHaveBeenCalledWith("hold_at_pct", 90);
    expect(row().textContent).toContain("90%");
    vi.mocked(api.setUsageSetting).mockRejectedValue(new Error("no"));
    await click(within(row()).getByRole("button", { name: "Less" }));
    expect(within(row()).getByRole("alert")).toBeTruthy();
    expect(row().textContent).toContain("90%");
  });

  it("sets a budget and takes it away, and has the same picture as a list", async () => {
    vi.mocked(api.setUsageSetting).mockImplementation(async (k, value) => SETTINGS.map((s) => (s.key === k ? { ...s, value: value ?? undefined } : s)));
    await monitoring();
    await click(door("way:key:anthropic"));
    const field = screen.getByRole("textbox", { name: "Budget a month" });
    await act(async () => void fireEvent.change(field, { target: { value: "35" } }));
    await click(screen.getByRole("button", { name: "Keep" }));
    expect(api.setUsageSetting).toHaveBeenLastCalledWith("budget_usd.anthropic", 35);
    await click(screen.getByRole("button", { name: "No limit" }));
    expect(api.setUsageSetting).toHaveBeenLastCalledWith("budget_usd.anthropic", null);
    await click(screen.getByRole("button", { name: "As a list" }));
    expect(screen.getByRole("table").textContent).toContain("$11.40");
  });

  it("says that what another computer counts is counted there", async () => {
    await monitoring(across([out, key({ id: "dev_laptop/key:openai", engine: "openai_api", provider: "openai", on: [there()] })]));
    await click(door("way:dev_laptop/key:openai"));
    expect(page().textContent).toContain("Its calls are counted on Laptop.");
    expect(page().textContent).toContain("This is set on Laptop.");
  });
});

it("lets a routine wait, and never asks it of a twin", async () => {
  vi.mocked(api.changeRoutine).mockResolvedValue(routine("rt_1", "Letters", true));
  await monitoring();
  await click(door(WAY));
  await click(door("waits"));
  expect(screen.queryByText("A twin")).toBeNull();
  await click(screen.getByRole("switch", { name: /Letters/ }));
  expect(api.changeRoutine).toHaveBeenCalledWith("rt_1", { can_wait: true });
  expect(screen.getByRole("switch", { name: /Letters/ }).getAttribute("aria-checked")).toBe("true");
});

it("says whose the calls were, and of the older ones that they do not say", async () => {
  const calls = [1, 2, 3].map((id) => ({ ...LEDGER.rows[0]!, id, ...(id === 1 ? { account: "acc_default" } : {}) }));
  vi.mocked(api.ledger).mockResolvedValue({ ...LEDGER, rows: calls });
  await monitoring();
  await click(door(WAY));
  expect(page().textContent).toContain("1 call");
  expect(page().textContent).toContain("2 older calls do not say which account they were on.");
});

it("tells every month in its projects and kinds of work, and keeps the three measures apart", async () => {
  const part = (key: string, calls: number, plan_usd: number) => ({ month: "2026-12", key, calls, cost_usd: 0, cost_estimated: true, plan_usd });
  vi.mocked(api.ledger).mockImplementation(async (_n, _space, _months, by) => ({ ...LEDGER, ...(by ? { by: by === "space" ? [part(cafe.id, 3, 1), part("erased", 1, 0.25)] : [part("report", 4, 1.25)] } : {}) }));
  await monitoring();
  await click(door("went:plan"));
  await waitFor(() => expect(page().textContent).toContain("Projects that are gone"));
  expect(api.ledger).toHaveBeenCalledWith(1, undefined, 24, "surface");
  expect(page().textContent).toContain(cafe.name);
  expect(page().textContent).toContain("A report");
  expect(page().textContent).toContain("at list prices est. Nobody bills you this.");
  await click(screen.getByRole("button", { name: "Calls" }));
  expect(page().textContent).toContain("December 2026: 1 call");
  expect(page().textContent).toContain("3 calls");
});

it("counts no call that no account paid for", async () => {
  const own = { ...LEDGER.rows[0]!, id: 2, engine: "local" as const };
  const months = [{ ...LEDGER.months![0]!, calls: 41, free_calls: 40 }];
  vi.mocked(api.ledger).mockImplementation(async (_n, _space, _months, by) => ({ ...LEDGER, rows: [...LEDGER.rows, own], months, ...(by ? { by: [{ ...months[0]!, key: by === "space" ? cafe.id : "turn" }] } : {}) }));
  await monitoring();
  await click(door("way:plan:codex"));
  await click(screen.getByRole("button", { name: "Everything" }));
  await click(door("went:plan"));
  await click(screen.getByRole("button", { name: "Calls" }));
  expect(page().textContent).toContain("December 2026: 1 call");
  expect(page().textContent).not.toMatch(/4[01] calls/);
  expect(page().textContent).toContain("Counted on this computer");
});
