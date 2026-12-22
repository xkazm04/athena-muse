// A project's apps by kind (ADR 0025, ADR 0026), in the reader's words, and the pure pieces of the add
// form: the command split into arguments and the exact body an add sends. The wire names its kinds for
// the daemon; the screen names them for a person and never says how an app is spoken to.

import type { App, AppKind, AppNew, AppStatus } from "../../../lib/contract";
import { t, type MessageKey } from "../../locale/t";

export const KIND_ORDER: readonly AppKind[] = ["website", "local_page", "mcp_http", "mcp_stdio"];

export const KIND: Readonly<Record<AppKind, { name: MessageKey; hint: MessageKey }>> = {
  website: { name: "places.apps.kind.website", hint: "places.apps.kind.website.hint" },
  local_page: { name: "places.apps.kind.local_page", hint: "places.apps.kind.local_page.hint" },
  mcp_http: { name: "places.apps.kind.mcp_http", hint: "places.apps.kind.mcp_http.hint" },
  mcp_stdio: { name: "places.apps.kind.mcp_stdio", hint: "places.apps.kind.mcp_stdio.hint" },
};

/** The kinds that run as a program; only these have tools and copies on paired computers. */
export const isProcess = (kind: AppKind): boolean => kind === "mcp_http" || kind === "mcp_stdio";

/** What the last look found. Not looked at yet is never "fine". */
export function statusOf(status: AppStatus): { tone: "good" | "warn" | "bad" | "quiet"; words: string } {
  switch (status) {
    case "ok":
      return { tone: "good", words: t("places.apps.ok") };
    case "unreachable":
      return { tone: "warn", words: t("places.apps.unreachable") };
    case "refused":
      return { tone: "bad", words: t("places.apps.refused") };
    default:
      return { tone: "quiet", words: t("places.apps.unchecked") };
  }
}

/**
 * The tool kind's command: one argument per line; a single line is split at its spaces. Blank lines are
 * dropped, so a trailing newline changes nothing.
 */
export function argvOf(text: string): string[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 1) return lines[0]!.split(/\s+/);
  return lines;
}

/** The add form as typed. */
export interface AppForm {
  address: string;
  key: string;
  command: string;
  label: string;
}

export const EMPTY_APP: AppForm = { address: "", key: "", command: "", label: "" };

/** The POST body for one kind: an address for the web kinds and the app on this computer, an access key
 *  only for that app, argv only for the tool, and a name only for a program. */
export function appBody(kind: AppKind, form: AppForm): AppNew {
  const body: AppNew = { kind };
  if (kind === "mcp_stdio") body.argv = argvOf(form.command);
  else body.address = form.address.trim();
  if (kind === "mcp_http" && form.key) body.token = form.key;
  if (isProcess(kind) && form.label.trim()) body.label = form.label.trim();
  return body;
}

/** Whether the form holds enough to send. */
export function appReady(kind: AppKind, form: AppForm): boolean {
  return kind === "mcp_stdio" ? argvOf(form.command).length > 0 : form.address.trim().length > 0;
}

/** "3 tools", for a program; "" for a page. */
export const toolsOf = (app: Pick<App, "kind" | "tools">): string => (isProcess(app.kind) ? t("places.apps.tools", { n: app.tools.length }) : "");
