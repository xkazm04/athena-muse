// How the trusted frame shows a twin's draft (`twin_send`, `twin_send_web`): to whom, where, how sure it
// was against its bar, why the one send rule held it, and its risk list. A WhatsApp draft is the person's
// to send: signing sends nothing, so the frame offers its words to copy and says so (ADR 0097).

import { triedAt } from "../../lib/cards";
import type { Card, ChannelKind } from "../../lib/contract";
import { t } from "../locale/t";
import type { CardView } from "../shell/types";
import { byHand, channelName, reasonName, sureness } from "./format";

const str = (v: unknown) => (typeof v === "string" ? v : "");

export function describeTwinCard(card: Card): CardView | null {
  const a = card.args;
  const web = card.action === "twin_send_web";
  const channel = (str(a.channel) || (web ? "mail_web" : "gmail")) as ChannelKind;
  const fields: [string, string][] = [];
  const to = str(a.to) || str(a.where);
  if (to) fields.push([t("twins.card.to"), to]);
  fields.push([t("twins.card.channel"), channelName(channel)]);
  if (str(a.subject)) fields.push([t("twins.card.subject"), str(a.subject)]);
  if (typeof a.confidence === "number") fields.push([t("twins.card.sure"), sureness(a.confidence, typeof a.bar === "number" ? a.bar : undefined)]);
  if (str(a.reason)) fields.push([t("twins.card.why"), reasonName(str(a.reason))]);
  if (str(a.answers)) fields.push([t("twins.card.answers"), str(a.answers)]);
  const risks = Array.isArray(a.risks) ? a.risks.filter((r): r is string => typeof r === "string") : [];
  const checks: CardView["checks"] = risks.map((r) => ({ text: t("twins.card.risk", { risk: r }), warn: true }));
  if (a.resend === true) checks.push({ text: t("twins.card.resend"), warn: true });
  // the words stand in the sheet's text box; the twin's and the mission's ids go to the exact details
  const shown = ["to", ...(str(a.to) ? [] : ["where"]), "channel", "subject", "confidence", "bar", "reason", "answers", "risks", "text", "body"];
  if (byHand(channel)) {
    checks.unshift({ text: t("twins.card.byHand"), warn: true });
    return { fields, shown, checks, action: t("twins.card.byHand.action"), copy: { label: t("twins.copy"), done: t("twins.copied") } };
  }
  checks.unshift({ text: t("twins.card.rule") });
  // A send that may already have gone (no answer, or a run cut off) is held as a second one.
  return { fields, shown, checks, action: t(triedAt(card) !== null ? "twins.card.action.again" : "twins.card.action") };
}
