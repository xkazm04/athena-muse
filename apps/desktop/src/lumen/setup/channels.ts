// The setup's channel adapter: how the twin step reaches the channels track's routes (ADR 0097, built on
// port/channels and not yet merged here). Outlook and Slack connect through `POST /connectors/{kind}/connect`
// as Gmail and Notion do (this branch already types them, and answers 501 until the merge). WhatsApp has
// no connector (`/connectors/whatsapp` answers 501 for good): the person drops an exported chat into
// `POST /twins/{id}/import`, named here and not in lib/contract.ts. At the Director's merge these shapes
// are the contract's ImportBody, ChatImport and Sample.channel, and importChat moves into lib/api.ts.

import type { Connection, Sample } from "../../lib/contract";
import { DaemonError, request } from "../../lib/daemon";
import { t } from "../locale/t";
import { notBuilt, useSetupData } from "./daemon";

export type Account = "gmail" | "outlook" | "slack" | "whatsapp";

/** The redirect the person's own Microsoft app registration names (ADR 0097). */
export const OUTLOOK_REDIRECT = "http://localhost/callback";
/** The longest export the daemon reads (the channels track's IMPORT_MAX). */
export const IMPORT_MAX = 2_000_000;

export interface ImportBody {
  text: string;
  /** Which of the chat's names is the person's; without it nothing is kept. */
  me?: string;
}

export interface ChatImport {
  names: string[];
  messages: number;
  /** The chat's id, for a mission's thread, once kept. */
  chat?: string;
  /** How many of the person's own messages were kept as samples. */
  samples?: number;
}

export const importChat = (twinId: string, body: ImportBody) => request<ChatImport>("POST", `/twins/${encodeURIComponent(twinId)}/import`, body);

/** Why a channel route cannot be reached in this build: a planned stub's reason (501) or no route (404). */
export function channelAbsent(e: unknown): string | null {
  const why = notBuilt(e);
  if (why) return why;
  return e instanceof DaemonError && e.status === 404 ? t("setup.twin.wa.notHere") : null;
}

/**
 * The channels track answers here: Outlook's or Slack's connect is no longer planned. WhatsApp's import
 * arrives with the same merge, so it is offered only then; before the setup has asked, nothing is.
 */
export function channelsHere(): boolean {
  const { loaded, planned } = useSetupData.getState();
  return loaded && (!planned.slack || !planned.outlook);
}

/** Where a sample was written: the channels track names it; a sample without a name is Gmail's. */
export const sampleAccount = (s: Sample): Account => ((s as Sample & { channel?: Account }).channel ?? "gmail") as Account;

export const connectionOf = (kind: Account): Connection | null => useSetupData.getState().connections?.find((c) => c.kind === kind) ?? null;

/** WhatsApp needs nothing connected; the others need their account connected. */
export const accountReady = (kind: Account): boolean => (kind === "whatsapp" ? channelsHere() : connectionOf(kind)?.status === "connected");
