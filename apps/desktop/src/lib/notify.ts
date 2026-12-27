// One system notification when a draft's background job ends while the person is away from the app
// (onboarding-jobs), or when the daemon has something to tell them about a plan or a budget (ADR 0072).
// While the window has focus a job's end is not shown: the Project's badge and the stage say it. A plan or
// a budget has no such place yet, so its notice shows either way. Permission is
// asked once, lazily, at the first toast, never at start. Outside Tauri (a plain browser tab, the preview
// page, tests) it does nothing.

import { said } from "../lumen/locale/said";
import type { AppEvent, DraftJob } from "./contract";
import { isTauri } from "./windows";

export const NOTIFY_TITLE = "Athena";

/** The toast's words for a job that ended; `null` while it still runs. */
export function jobEndLine(job: DraftJob): string | null {
  if (job.state === "running") return null;
  if (job.state === "failed" || job.state === "stopped") {
    const reason = job.reason?.trim();
    return reason ? `She stopped: ${reason}` : "She stopped.";
  }
  switch (job.kind) {
    case "write":
      return "Your chore is written - come back to check it.";
    case "preview":
      return "Her cards are ready to mark.";
    case "rehearse":
      return "The test run is done.";
  }
}

type Permission = "unasked" | "granted" | "denied";
let permission: Permission = "unasked";
let asking: Promise<boolean> | null = null;

/** For tests: forget the answer, as a fresh app start would. */
export function resetNotifyForTests(): void {
  permission = "unasked";
  asking = null;
}

const focused = () => typeof document !== "undefined" && document.hasFocus();

async function allowed(): Promise<boolean> {
  if (permission !== "unasked") return permission === "granted";
  asking ??= (async () => {
    try {
      const { isPermissionGranted, requestPermission } = await import("@tauri-apps/plugin-notification");
      const granted = (await isPermissionGranted()) || (await requestPermission()) === "granted";
      permission = granted ? "granted" : "denied";
    } catch {
      permission = "denied";
    }
    return permission === "granted";
  })();
  return asking;
}

/** One toast; the one place that decides whether it may show. */
async function toast(body: string): Promise<void> {
  if (!isTauri()) return;
  if (!(await allowed())) return;
  try {
    const { sendNotification } = await import("@tauri-apps/plugin-notification");
    sendNotification({ title: NOTIFY_TITLE, body });
  } catch {
    // A notification that cannot be shown is not worth a word: the window still says it.
  }
}

/** Called for every app event in the main window; shows a toast only for a `draft_job` that ended unseen. */
export async function notifyDraftJob(e: AppEvent): Promise<void> {
  if (e.type !== "draft_job" || !e.job) return;
  const body = jobEndLine(e.job);
  if (body && !focused()) await toast(body);
}

/** The daemon's own words about a plan or a budget; a `usage` event with no notice only says figures changed.
 *  The daemon tells each once and no window shows it yet, so it is shown with focus too. */
export async function notifyUsage(e: AppEvent): Promise<void> {
  if (e.type !== "usage" || !e.notice?.words) return;
  await toast(e.notice.words);
}

/** What a schedule's run found, told while the person is away from the window; with focus the project's own
 *  row says it. */
export async function notifyFinds(e: AppEvent): Promise<void> {
  if (e.type !== "routine" || !e.finds?.words || focused()) return;
  await toast(said(e.finds.words, e.finds.words_code));
}

/** One line she says first during the day (ADR NEXT-pa), told while the person is away from the window; with
 *  focus the thread on Home has it. */
export async function notifyNudge(e: AppEvent): Promise<void> {
  if (e.type !== "partner" || !e.nudge || focused()) return;
  await toast(said(e.nudge.line, e.nudge.line_code));
}
