import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as plugin from "@tauri-apps/plugin-notification";
import type { AppEvent, DraftJob } from "./contract";
import { jobEndLine, notifyDraftJob, notifyNudge, notifyUsage, resetNotifyForTests } from "./notify";
import { isTauri } from "./windows";

vi.mock("./windows");
vi.mock("@tauri-apps/plugin-notification", () => ({
  isPermissionGranted: vi.fn(),
  requestPermission: vi.fn(),
  sendNotification: vi.fn(),
}));

const job = (over: Partial<DraftJob> = {}): DraftJob => ({
  kind: "write",
  state: "done",
  started: "2026-11-02T10:00:00Z",
  events: 3,
  ...over,
});
const ended = (over: Partial<DraftJob> = {}): AppEvent => ({ type: "draft_job", draft_id: "drf_1", job: job(over) });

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

describe("the draft job notifier", () => {
  it("words each ending plainly", () => {
    expect(jobEndLine(job())).toBe("Your chore is written - come back to check it.");
    expect(jobEndLine(job({ kind: "preview" }))).toBe("Her cards are ready to mark.");
    expect(jobEndLine(job({ kind: "rehearse" }))).toBe("The test run is done.");
    expect(jobEndLine(job({ state: "failed", reason: "the practice inbox did not open" }))).toBe(
      "She stopped: the practice inbox did not open",
    );
    expect(jobEndLine(job({ state: "stopped" }))).toBe("She stopped.");
    expect(jobEndLine(job({ state: "running" }))).toBeNull();
  });

  it("shows one toast for a job that ended while the window is away, asking permission once", async () => {
    await notifyDraftJob(ended());
    await notifyDraftJob(ended({ kind: "preview" }));
    expect(plugin.requestPermission).toHaveBeenCalledTimes(1);
    expect(plugin.sendNotification).toHaveBeenNthCalledWith(1, {
      title: "Athena",
      body: "Your chore is written - come back to check it.",
    });
    expect(plugin.sendNotification).toHaveBeenNthCalledWith(2, { title: "Athena", body: "Her cards are ready to mark." });
  });

  it("stays quiet while the window has focus, and never asks then", async () => {
    focus = true;
    await notifyDraftJob(ended());
    expect(plugin.requestPermission).not.toHaveBeenCalled();
    expect(plugin.sendNotification).not.toHaveBeenCalled();
  });

  it("stays quiet for a job that has only begun, and for other events", async () => {
    await notifyDraftJob(ended({ state: "running" }));
    await notifyDraftJob({ type: "space_changed", space_id: "spc_a1" });
    expect(plugin.requestPermission).not.toHaveBeenCalled();
    expect(plugin.sendNotification).not.toHaveBeenCalled();
  });

  it("does nothing outside the app", async () => {
    vi.mocked(isTauri).mockReturnValue(false);
    await notifyDraftJob(ended({ state: "failed", reason: "no answer" }));
    expect(plugin.isPermissionGranted).not.toHaveBeenCalled();
    expect(plugin.sendNotification).not.toHaveBeenCalled();
  });

  it("does nothing once the person said no, and does not ask again", async () => {
    vi.mocked(plugin.requestPermission).mockResolvedValue("denied");
    await notifyDraftJob(ended());
    await notifyDraftJob(ended());
    expect(plugin.requestPermission).toHaveBeenCalledTimes(1);
    expect(plugin.sendNotification).not.toHaveBeenCalled();
  });

  it("does not ask when permission was already given", async () => {
    vi.mocked(plugin.isPermissionGranted).mockResolvedValue(true);
    await notifyDraftJob(ended({ kind: "rehearse" }));
    expect(plugin.requestPermission).not.toHaveBeenCalled();
    expect(plugin.sendNotification).toHaveBeenCalledWith({ title: "Athena", body: "The test run is done." });
  });
});

describe("a line she says first", () => {
  const nudge = { kind: "nudge" as const, why: "silent" as const, space_id: "spc_a", line: "Relay has been quiet for 9 days. Shall we look at it?", line_code: { code: "partner.nudge.silent" as const, values: { name: "Relay", n: 9 } } };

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

  it("shares one answer with the draft toast", async () => {
    vi.mocked(plugin.requestPermission).mockResolvedValue("denied");
    await notifyDraftJob(ended());
    await notifyUsage(told);
    expect(plugin.requestPermission).toHaveBeenCalledTimes(1);
    expect(plugin.sendNotification).not.toHaveBeenCalled();
  });
});
