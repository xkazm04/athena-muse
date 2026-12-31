// One system notification when the daemon has something to tell the person about a plan or a budget
// (ADR 0072), or when a schedule found something while they are away from the app. Permission is
// asked once, lazily, at the first toast, never at start. Outside Tauri (a plain browser tab, the preview
// page, tests) it does nothing.

import { said } from "../lumen/locale/said";
import { t } from "../lumen/locale/t";
import { usageSettings } from "./api";
import type { AppEvent } from "./contract";
import { isTauri } from "./windows";

export const NOTIFY_TITLE = "Athena";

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

/** The daemon's own words about a plan or a budget; a `usage` event with no notice only says figures changed.
 *  With focus the window tells it itself (lumen/notices/events.ts). */
export async function notifyUsage(e: AppEvent): Promise<void> {
  if (e.type !== "usage" || !e.notice?.words || focused()) return;
  await toast(said(e.notice.words, e.notice.words_code));
}

/** What a schedule's run found, told while the person is away from the window; with focus the window
 *  tells it itself. */
export async function notifyFinds(e: AppEvent): Promise<void> {
  if (e.type !== "routine" || !e.finds?.words || focused()) return;
  await toast(said(e.finds.words, e.finds.words_code));
}

/** One line she says first during the day (ADR 0119), told while the person is away from the window; with
 *  focus the thread on Home has it. */
export async function notifyNudge(e: AppEvent): Promise<void> {
  if (e.type !== "partner" || !e.nudge || focused()) return;
  await toast(said(e.nudge.line, e.nudge.line_code));
}

/** A device asks to be let in, told while the person is away from the window; with focus the window's
 *  notice is there. Its name
 *  and nothing else of it leaves the window, and nothing at all where notices are off or the choice cannot be read. */
export const notifyAsks = (name: string): Promise<void> => tellAway(() => t("settings.devices.notice", { name }));

/** Another computer of the person offers a project, told by the same rules: that computer's name, not the project's. */
export const notifyOffer = (name: string): Promise<void> => tellAway(() => t("both.offer.notice", { name }));

async function tellAway(words: () => string): Promise<void> {
  if (!isTauri() || focused()) return;
  const on = await usageSettings().then(
    (all) => all.find((s) => s.key === "notices")?.value !== false,
    () => false,
  );
  if (on) await toast(words());
}

/** The paper of a talk they went away from is written and waits for the signature. `seen`: it is open before them. */
export async function notifyPaper(e: AppEvent, seen: boolean): Promise<void> {
  if (e.type !== "buildup_changed" || !e.waits || (seen && focused())) return;
  await toast(t("interview.ready"));
}
