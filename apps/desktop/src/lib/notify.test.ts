import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as plugin from "@tauri-apps/plugin-notification";
import { usageSettings } from "./api";
import { setLocale } from "../lumen/locale/t";
import type { AppEvent, UsageSetting } from "./contract";
import { notifyAsks, notifyNudge, notifyOffer, notifyPaper, notifyUsage, resetNotifyForTests } from "./notify";
import { isTauri } from "./windows";

vi.mock("./windows");
vi.mock("./api");
vi.mock("@tauri-apps/plugin-notification", () => ({
  isPermissionGranted: vi.fn(),
  requestPermission: vi.fn(),
  sendNotification: vi.fn(),
}));

const nudge = { kind: "nudge" as const, why: "silent" as const, space_id: "spc_a", line: "Relay has been quiet for 9 days. Shall we look at it?", line_code: { code: "partner.nudge.silent" as const, values: { name: "Relay", n: 9 } } };
const away: AppEvent = { type: "partner", nudge };

let focus = false;
beforeEach(() => {
  resetNotifyForTests();
  focus = false;
  vi.spyOn(document, "hasFocus").mockImplementation(() => focus);
  vi.mocked(isTauri).mockReturnValue(true);
  vi.mocked(plugin.isPermissionGranted).mockResolvedValue(false);
  vi.mocked(plugin.requestPermission).mockResolvedValue("granted");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

describe("asking whether she may notify", () => {
  it("asks once, and tells each time", async () => {
    await notifyNudge(away);
    await notifyNudge(away);
    expect(plugin.requestPermission).toHaveBeenCalledTimes(1);
    expect(plugin.sendNotification).toHaveBeenCalledTimes(2);
  });

  it("does nothing outside the app", async () => {
    vi.mocked(isTauri).mockReturnValue(false);
    await notifyNudge(away);
    expect(plugin.requestPermission).not.toHaveBeenCalled();
    expect(plugin.sendNotification).not.toHaveBeenCalled();
  });

  it("does nothing once the person said no, and does not ask again", async () => {
    vi.mocked(plugin.requestPermission).mockResolvedValue("denied");
    await notifyNudge(away);
    await notifyNudge(away);
    expect(plugin.requestPermission).toHaveBeenCalledTimes(1);
    expect(plugin.sendNotification).not.toHaveBeenCalled();
  });

  it("does not ask when permission was already given", async () => {
    vi.mocked(plugin.isPermissionGranted).mockResolvedValue(true);
    await notifyNudge(away);
    expect(plugin.requestPermission).not.toHaveBeenCalled();
    expect(plugin.sendNotification).toHaveBeenCalledWith({ title: "Athena", body: nudge.line });
  });
});

describe("a line she says first", () => {
  it("is told while the window is away", async () => {
    await notifyNudge({ type: "partner", nudge });
    expect(plugin.sendNotification).toHaveBeenCalledExactlyOnceWith({ title: "Athena", body: nudge.line });
  });

  it("is not told while the window has focus: the thread on Home has it", async () => {
    focus = true;
    await notifyNudge({ type: "partner", nudge });
    expect(plugin.requestPermission).not.toHaveBeenCalled();
    expect(plugin.sendNotification).not.toHaveBeenCalled();
  });

  it("is nothing when the conversation changed without one, and for another event", async () => {
    await notifyNudge({ type: "partner" });
    await notifyNudge({ type: "space_changed", space_id: "spc_a" });
    expect(plugin.sendNotification).not.toHaveBeenCalled();
  });
});

describe("a device that asks to be let in", () => {
  const notices = (value: boolean) => vi.mocked(usageSettings).mockResolvedValue([{ key: "notices", value } as UsageSetting]);

  it("is told while the window is away, by its name and nothing else", async () => {
    notices(true);
    await notifyAsks("Laptop");
    expect(plugin.sendNotification).toHaveBeenCalledExactlyOnceWith({ title: "Athena", body: "Laptop wants to connect." });
  });

  it("tells of an offered project by that computer's name, under the same rules", async () => {
    notices(true);
    await notifyOffer("Laptop");
    expect(plugin.sendNotification).toHaveBeenCalledExactlyOnceWith({ title: "Athena", body: "Laptop wants to have a project here too." });
    focus = true;
    await notifyOffer("Laptop");
    focus = false;
    notices(false);
    await notifyOffer("Laptop");
    expect(plugin.sendNotification).toHaveBeenCalledTimes(1);
  });

  it("is not told with focus: the card is there", async () => {
    notices(true);
    focus = true;
    await notifyAsks("Laptop");
    expect(plugin.sendNotification).not.toHaveBeenCalled();
  });

  it("is not told where notices are off, nor when that cannot be read", async () => {
    notices(false);
    await notifyAsks("Laptop");
    vi.mocked(usageSettings).mockRejectedValue(new Error("gone"));
    await notifyAsks("Laptop");
    expect(plugin.requestPermission).not.toHaveBeenCalled();
    expect(plugin.sendNotification).not.toHaveBeenCalled();
  });
});

describe("a paper that waits for the signature", () => {
  const ready: AppEvent = { type: "buildup_changed", buildup_id: "bld_a", waits: true };

  it("is told to whoever went away from it, on another page too", async () => {
    await notifyPaper(ready, true);
    focus = true;
    await notifyPaper(ready, false);
    expect(plugin.sendNotification).toHaveBeenCalledTimes(2);
  });

  it("is not told to whoever looks at it, nor before it is written", async () => {
    focus = true;
    await notifyPaper(ready, true);
    await notifyPaper({ type: "buildup_changed", buildup_id: "bld_a" }, false);
    expect(plugin.sendNotification).not.toHaveBeenCalled();
  });
});

describe("the usage notifier", () => {
  const words = "Your Claude week is 96% used. Routines that can wait are held until Sunday 16:00 UTC.";
  const told: AppEvent = { type: "usage", notice: { kind: "plan_low", source: "plan:codex", words } };

  it("shows the daemon's own words while the window is away", async () => {
    await notifyUsage(told);
    expect(plugin.sendNotification).toHaveBeenCalledTimes(1);
    expect(plugin.sendNotification).toHaveBeenCalledWith({ title: "Athena", body: words });
  });

  it("stays quiet when only the figures changed, and for another event", async () => {
    await notifyUsage({ type: "usage" });
    await notifyUsage({ ...told, type: "settings" });
    expect(plugin.requestPermission).not.toHaveBeenCalled();
    expect(plugin.sendNotification).not.toHaveBeenCalled();
  });

  it("shows with focus too, since it is told once and no window shows it", async () => {
    focus = true;
    await notifyUsage(told);
    expect(plugin.sendNotification).toHaveBeenCalledTimes(1);
  });

  it("does nothing outside the app", async () => {
    vi.mocked(isTauri).mockReturnValue(false);
    await notifyUsage(told);
    expect(plugin.requestPermission).not.toHaveBeenCalled();
    expect(plugin.sendNotification).not.toHaveBeenCalled();
  });

  it("is told in the person's language where its words have a code", async () => {
    setLocale("ar");
    await notifyUsage({ type: "usage", notice: { kind: "trial_low", source: "trial", words: "$0.80 is left of your free trial.", words_code: { code: "trial.told.low", values: { usd: 0.8 } } } });
    const [[{ body }]] = vi.mocked(plugin.sendNotification).mock.calls as unknown as [[{ body: string }]];
    expect(body).toContain("تجربتك المجانية");
    expect(body).toContain("$0.80");
    setLocale("en");
  });

  it("shares one answer with a line she says first", async () => {
    vi.mocked(plugin.requestPermission).mockResolvedValue("denied");
    await notifyNudge(away);
    await notifyUsage(told);
    expect(plugin.requestPermission).toHaveBeenCalledTimes(1);
    expect(plugin.sendNotification).not.toHaveBeenCalled();
  });
});
