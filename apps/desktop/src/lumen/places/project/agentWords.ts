// The outside agents a person lets into a project (spark agent-leases), in the reader's words, and the pure
// pieces of the connect form: which tool names the daemon offers for the project's apps, and the exact body
// a connect sends. The screen never says how an agent is spoken to; the one caption on the config is the
// only exception.

import {
  AGENT_CALLS_MAX,
  AGENT_FILE_MB_MAX,
  AGENT_LABEL_MAX,
  AGENT_MINUTES_DEFAULT,
  APP_TOOL_NAME_MAX,
  type AgentLease,
  type AgentLeaseNew,
  type App,
  type AppTool,
} from "../../../lib/contract";
import { t, type MessageKey } from "../../locale/t";
import { stamp } from "../load";
import { isProcess } from "./appWords";

// --- tool names, as the daemon offers them (src/athena/apps/tools.py) ---

const SEPARATOR = "__";
const REMOTE = "_on_";
const NAME = /^[a-zA-Z0-9_-]{1,64}$/;

/** A device's name as a tool-name part: lowercase [a-z0-9_] ("Studio PC" -> "studio_pc"). Mirrors `device_slug`. */
export function deviceSlug(device: string): string {
  const slug = device
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return slug.replace(/_+/g, "_") || "device";
}

const fits = (name: string): boolean => name.length <= APP_TOOL_NAME_MAX && NAME.test(name);

/** One tool the daemon offers for a project's apps: its full name, the app (and paired computer) it is on. */
export interface OfferedTool {
  name: string;
  tool: AppTool;
  app: string;
  /** The paired computer's name for its copy; absent for this computer's. */
  device?: string;
}

/**
 * Every app tool the daemon offers in this project, in its order: `<slug>__<tool>` for this computer's copy,
 * `<slug>_on_<device>__<tool>` for a paired computer's. A name that does not fit is not offered; a name taken
 * twice is offered once (the first). Mirrors `_entries`.
 */
export function offeredTools(apps: readonly App[]): OfferedTool[] {
  const out = new Map<string, OfferedTool>();
  for (const app of apps) {
    if (!isProcess(app.kind)) continue;
    for (const tool of app.tools) {
      const name = `${app.slug}${SEPARATOR}${tool.name}`;
      if (fits(name) && !out.has(name)) out.set(name, { name, tool, app: app.label });
    }
    for (const remote of app.remotes) {
      const prefix = `${app.slug}${REMOTE}${deviceSlug(remote.device)}`;
      for (const tool of remote.tools) {
        const name = `${prefix}${SEPARATOR}${tool.name}`;
        if (fits(name) && !out.has(name)) out.set(name, { name, tool, app: app.label, device: remote.device });
      }
    }
  }
  return [...out.values()];
}

/** The tools that ask the person first: the only ones that may run without asking, once signed. */
export const askingTools = (apps: readonly App[]): OfferedTool[] => offeredTools(apps).filter((x) => x.tool.access === "gated");

export const whereOf = (x: Pick<OfferedTool, "app" | "device">): string => (x.device ? t("places.agents.where", { app: x.app, device: x.device }) : x.app);

// --- what the agent may use: the collaboration set, in groups a person reads ---

export type Group = "apps" | "files" | "notes" | "report";
export const GROUP_ORDER: readonly Group[] = ["apps", "files", "notes", "report"];

export const GROUP: Readonly<Record<Group, { name: MessageKey; hint: MessageKey }>> = {
  apps: { name: "places.agents.g.apps", hint: "places.agents.g.apps.hint" },
  files: { name: "places.agents.g.files", hint: "places.agents.g.files.hint" },
  notes: { name: "places.agents.g.notes", hint: "places.agents.g.notes.hint" },
  report: { name: "places.agents.g.report", hint: "places.agents.g.report.hint" },
};

/** Fixed tools per group; the apps group adds the project's app tools by name. */
const GROUP_TOOLS: Readonly<Record<Exclude<Group, "apps">, readonly string[]>> = {
  files: ["app_fetch", "file_list"],
  notes: ["note_add", "note_list"],
  report: ["show_report"],
};
/** Always sent: how the agent reads your answer to what it asked. */
const ANSWERS = "card_status";

// --- the connect form ---

/** How long a lease lasts, in minutes. */
export const LENGTHS: readonly number[] = [AGENT_MINUTES_DEFAULT, 60, 240];

export const CALLS_DEFAULT = 10;

export interface ConnectForm {
  label: string;
  minutes: number;
  groups: Record<Group, boolean>;
  /** "Let it run some calls without asking". */
  unattended: boolean;
  /** Full tool names ticked to run without asking. */
  free: string[];
  calls: string;
  freeMinutes: string;
  fileMb: string;
}

export const emptyForm = (): ConnectForm => ({
  label: "",
  minutes: AGENT_MINUTES_DEFAULT,
  groups: { apps: true, files: true, notes: true, report: true },
  unattended: false,
  free: [],
  calls: String(CALLS_DEFAULT),
  freeMinutes: String(AGENT_MINUTES_DEFAULT),
  fileMb: "",
});

const whole = (text: string): number | null => (/^\s*\d+\s*$/.test(text) ? Number(text.trim()) : null);

/** What is still wrong with the form, in words; "" when it can be sent. */
export function problemOf(form: ConnectForm): string {
  if (!form.label.trim()) return t("places.agents.p.name");
  if (form.label.trim().length > AGENT_LABEL_MAX) return t("places.agents.p.long", { n: AGENT_LABEL_MAX });
  if (!GROUP_ORDER.some((g) => form.groups[g])) return t("places.agents.p.groups");
  if (!form.unattended) return "";
  if (!form.free.length) return t("places.agents.p.free");
  const calls = whole(form.calls);
  if (calls === null || calls < 1 || calls > AGENT_CALLS_MAX) return t("places.agents.p.calls", { n: AGENT_CALLS_MAX });
  const minutes = whole(form.freeMinutes);
  if (minutes === null || minutes < 1 || minutes > form.minutes) return t("places.agents.p.minutes", { n: form.minutes });
  if (form.fileMb.trim()) {
    const mb = whole(form.fileMb);
    if (mb === null || mb < 1 || mb > AGENT_FILE_MB_MAX) return t("places.agents.p.mb", { n: AGENT_FILE_MB_MAX });
  }
  return "";
}

/**
 * The exact body a connect sends. Every group ticked sends no `tools`, so the daemon gives its own
 * collaboration set (which keeps up with tools an app gains later); fewer sends their names, and how the
 * agent reads your answers. The calls without asking are sent only when switched on.
 */
export function bodyOf(form: ConnectForm, apps: readonly App[]): AgentLeaseNew {
  const body: AgentLeaseNew = { label: form.label.trim(), minutes: form.minutes };
  if (!GROUP_ORDER.every((g) => form.groups[g])) {
    const tools: string[] = [];
    if (form.groups.apps) tools.push(...offeredTools(apps).map((x) => x.name));
    for (const g of ["files", "notes", "report"] as const) if (form.groups[g]) tools.push(...GROUP_TOOLS[g]);
    tools.push(ANSWERS);
    body.tools = tools;
  }
  if (form.unattended) {
    const offered = new Set(askingTools(apps).map((x) => x.name));
    body.ceiling = {
      tools: form.free.filter((n) => offered.has(n)),
      max_calls: Number(form.calls.trim()),
      minutes: Number(form.freeMinutes.trim()),
    };
    if (form.fileMb.trim()) body.ceiling.file_mb = Number(form.fileMb.trim());
  }
  return body;
}

// --- a connected agent's standing ---

/** All the calls it may run without asking are spent (it still works; each call asks). */
export const usedUp = (lease: AgentLease): boolean => !!lease.ceiling && lease.ceiling.signed && lease.ceiling.used >= lease.ceiling.max_calls;

export function standingOf(lease: AgentLease): { tone: "good" | "warn" | "quiet"; words: string } {
  switch (lease.state) {
    case "waiting":
      return { tone: "warn", words: t("places.agents.waiting") };
    case "connected":
      return { tone: "good", words: t("places.agents.connected", { when: stamp(lease.expires) }) };
    default:
      return { tone: "quiet", words: t("places.agents.ended") };
  }
}

/** "Calls without asking: 3 of 10 used", only once signed. */
export function usedLine(lease: AgentLease): string {
  const c = lease.ceiling;
  if (!c || !c.signed) return "";
  const line = t("places.agents.used", { used: c.used, n: c.max_calls });
  return usedUp(lease) && lease.state !== "ended" ? `${line} ${t("places.agents.usedUp")}` : line;
}
