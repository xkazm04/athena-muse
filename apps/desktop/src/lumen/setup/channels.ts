// The setup's channel adapter: how the twin step reaches the channels' routes (ADR 0097). Outlook and Slack
// connect through `POST /connectors/{kind}/connect` as Gmail and Notion do, and `GET /connectors` lists
// every one this daemon has. A line is added to the twin by `POST /twins/{id}/channels`, which lists what
// the person sent there for its voice. WhatsApp has no connector: the person drops an exported chat into
// `POST /twins/{id}/import` (the contract's ImportBody and ChatImport).

import * as api from "../../lib/api";
import type { ChatImport, Connection, ConnectorKind, ImportBody, Sample, TwinDetail } from "../../lib/contract";
import { IMPORT_MAX } from "../../lib/contract";
import { t } from "../locale/t";
import { useSetupData } from "./daemon";

export type Account = Exclude<ConnectorKind, "notion">;
export type { ChatImport, ImportBody };
export { IMPORT_MAX };

/** The redirect the person's own Microsoft app registration names (ADR 0097). */
export const OUTLOOK_REDIRECT = "http://localhost/callback";

export const importChat = (twinId: string, body: ImportBody) => api.importChat(twinId, body);

/** Adds a line the twin speaks on and lists what the person sent there; answers the whole twin. */
export const addLine = (twinId: string, kind: Exclude<Account, "whatsapp">): Promise<TwinDetail | undefined> => api.twinChannel(twinId, kind);

/** The accounts this daemon lists (`GET /connectors`); null until the setup has read them. */
const listed = (): Connection[] | null => {
  const { loaded, connections } = useSetupData.getState();
  return loaded ? (connections ?? []) : null;
};

/** The daemon lists a chat or second email line (Slack or Outlook): the channels are here. */
export function channelsHere(): boolean {
  return (listed() ?? []).some((c) => c.kind === "slack" || c.kind === "outlook");
}

/** Why an account cannot be chosen: one this daemon does not list. WhatsApp needs none (it comes by export). */
export function accountClosed(kind: Account): string | null {
  const list = listed();
  if (kind === "whatsapp" || list === null) return null;
  return list.some((c) => c.kind === kind) ? null : t("setup.twin.acct.notListed");
}

/** Where a sample was written; a sample without a channel is Gmail's. */
export const sampleAccount = (s: Sample): Account => (s.channel && s.channel !== "notion" ? s.channel : "gmail");

export const connectionOf = (kind: Account): Connection | null => useSetupData.getState().connections?.find((c) => c.kind === kind) ?? null;

/** WhatsApp needs nothing connected; the others need their account connected. */
export const accountReady = (kind: Account): boolean => (kind === "whatsapp" ? true : connectionOf(kind)?.status === "connected");
