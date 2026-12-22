// The twins' words and figures in the reader's language. Nothing here computes a figure: every number is
// the daemon's; an unmeasured one is said as not measured, never as 0. Dates and numbers use Western
// digits in every locale (ADR 0087).

import type { Autonomy, ChannelKind, ChannelStatus, MissionState, Place, TwinChannel, TwinState, WaitReason } from "../../lib/contract";
import { getLocale, t, type MessageKey } from "../locale/t";

const tag = (locale: string) => (locale === "ar" ? "ar-u-nu-latn" : locale);

export const num = (n: number) => new Intl.NumberFormat(tag(getLocale()), { maximumFractionDigits: 2 }).format(n);

/** An estimate in US dollars, as the daemon measured it. */
export const usd = (n: number) => new Intl.NumberFormat(tag(getLocale()), { style: "currency", currency: "USD", maximumFractionDigits: n < 1 ? 4 : 2 }).format(n);

/** A figure the daemon may not have measured yet. */
export const measured = (n: number | undefined, as: (n: number) => string = num) => (n === undefined ? t("twins.unmeasured") : as(n));

export function when(iso: string | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat(tag(getLocale()), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(d);
}

export function day(iso: string | undefined): string {
  if (!iso) return "";
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(tag(getLocale()), { day: "numeric", month: "short" }).format(d);
}

const CHANNEL: Record<ChannelKind, MessageKey> = {
  gmail: "twins.ch.gmail",
  outlook: "twins.ch.outlook",
  slack: "twins.ch.slack",
  whatsapp: "twins.ch.whatsapp",
  notion: "twins.ch.notion",
  mail_web: "twins.ch.mail_web",
  bio: "twins.ch.bio",
  comment: "twins.ch.comment",
};
export const channelName = (k: ChannelKind) => t(CHANNEL[k]);

const LEVEL: Record<Autonomy, MessageKey> = { review: "twins.level.review", assist: "twins.level.assist", auto: "twins.level.auto" };
export const levelName = (a: Autonomy) => t(LEVEL[a]);
const LEVEL_SAYS: Record<Autonomy, MessageKey> = { review: "twins.level.review.says", assist: "twins.level.assist.says", auto: "twins.level.auto.says" };
export const levelSays = (a: Autonomy, bar: number) => t(LEVEL_SAYS[a], { bar });

/** A web channel (business mail, bio links, comments) has no level: every message waits. */
export const isWeb = (k: ChannelKind) => k === "mail_web" || k === "bio" || k === "comment";
/** WhatsApp: every draft is the person's to send by hand. */
export const byHand = (k: ChannelKind) => k === "whatsapp";

/** The level a channel works at, said whole: split by kind of message when it is. */
export function channelLevel(c: TwinChannel): string {
  if (isWeb(c.kind)) return t("twins.level.web");
  if (c.split) return t("twins.level.split", { first: levelName(c.split.first_message), reply: levelName(c.split.reply) });
  return levelName(c.autonomy);
}

const STATUS: Record<ChannelStatus, MessageKey> = { connected: "twins.status.connected", needs_sign_in: "twins.status.needs_sign_in", disconnected: "twins.status.disconnected" };
export const statusName = (s: ChannelStatus) => t(STATUS[s]);

const STATE: Record<TwinState, MessageKey> = { setting_up: "twins.state.setting_up", live: "twins.state.live", paused: "twins.state.paused" };
export const stateName = (s: TwinState) => t(STATE[s]);

const MISSION: Record<MissionState, MessageKey> = { open: "twins.mission.open", resolved: "twins.mission.resolved", handed_back: "twins.mission.handed_back" };
export const missionState = (s: MissionState) => t(MISSION[s]);

const REASON: Record<WaitReason, MessageKey> = {
  review: "twins.reason.review",
  assist: "twins.reason.assist",
  first_message: "twins.reason.first_message",
  below_bar: "twins.reason.below_bar",
  risk: "twins.reason.risk",
  paused: "twins.reason.paused",
  web_channel: "twins.reason.web_channel",
  auto_expired: "twins.reason.auto_expired",
  auto_used_up: "twins.reason.auto_used_up",
  your_topic: "twins.reason.your_topic",
  recipient: "twins.reason.recipient",
  off_topic: "twins.reason.off_topic",
  by_hand: "twins.reason.by_hand",
};
/** Why a draft waits, in plain words; a reason this build does not know is said as it came. */
export const reasonName = (r: string | undefined) => (r && r in REASON ? t(REASON[r as WaitReason]) : (r ?? ""));

const PLACE: Record<Place, MessageKey> = {
  who: "twins.place.who",
  channels: "twins.place.channels",
  voice: "twins.place.voice",
  knowledge: "twins.place.knowledge",
  chores: "twins.place.chores",
  never: "twins.place.never",
  autonomy: "twins.place.autonomy",
  memory: "twins.place.memory",
  mission: "twins.place.mission",
};
export const placeName = (p: Place) => t(PLACE[p]);
export const PLACES: readonly Place[] = ["who", "channels", "voice", "knowledge", "chores", "never", "autonomy", "memory", "mission"];

/** How sure a draft was, against the bar it was held to where its level was Auto. */
export const sureness = (confidence: number, bar?: number) => (bar === undefined ? t("twins.sure", { n: confidence }) : t("twins.sure.bar", { n: confidence, bar }));
