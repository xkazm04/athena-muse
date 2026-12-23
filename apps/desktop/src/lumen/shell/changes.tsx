// What a card that writes over something would change, as the trusted frame says it: a record card's
// fields and a proposed brief, each with what there was and what is proposed, in words. The card keeps
// the fields it would change and what each was when filed (`named`); after a signature refused because
// one changed since, `named` holds what is there now (`moved`).

import type { ReactNode } from "react";
import type { Card, RecordItem, RecordKind, SpaceSummary } from "../../lib/contract";
import { t, type MessageKey } from "../locale/t";
import { fieldValue, fieldWord, kindWord } from "../use/format";

export interface Change {
  fields: [string, ReactNode][];
  checks: { text: string; warn?: boolean }[];
}

/** A card's own bookkeeping, never listed as a field of it. */
export const MACHINERY: ReadonlySet<string> = new Set(["interrupted", "pending", "resend", "peer_id", "named", "kept", "moved", "was", "idempotency_key", "bound", "drafted"]);

const KINDS: ReadonlySet<string> = new Set<RecordKind>(["creator", "track", "thread", "agreement", "file", "render", "release", "stat", "request", "commitment", "finding", "event", "rsvp", "note", "item"]);

/** The fields a record's cards show that the Use stage has no word for. */
const MORE_WORDS: Record<string, MessageKey> = {
  bio_links: "sheet.field.bio_links",
  emails: "sheet.field.emails",
  job_ids: "sheet.field.job_ids",
  reasons: "sheet.field.reasons",
  output_file_id: "sheet.field.output_file_id",
  track_url: "sheet.field.track_url",
  creator_channel_url: "sheet.field.creator_channel_url",
  cost: "sheet.field.cost",
  currency: "sheet.field.currency",
  detail: "sheet.field.detail",
  group: "sheet.field.group",
};

const word = (field: string) => (MORE_WORDS[field] ? t(MORE_WORDS[field]!) : fieldWord(field));

/** One value in words; an address or a key is signed, so it is shown whole. */
function said(kind: RecordKind, body: Record<string, unknown>, field: string): string {
  const v = body[field];
  if (typeof v === "string" && v && (field === "url" || field.endsWith("_url") || field.endsWith("_key"))) return v;
  return fieldValue({ kind, body } as unknown as RecordItem, field);
}

const object = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

function Beside({ was, wasLabel, proposedLabel, proposed }: { was: ReactNode; wasLabel: string; proposedLabel: string; proposed: ReactNode }) {
  return (
    <dl className="lm-meta lm-meta--in">
      <div>
        <dt>{wasLabel}</dt>
        <dd dir="auto">{was}</dd>
      </div>
      <div>
        <dt>{proposedLabel}</dt>
        <dd dir="auto">{proposed}</dd>
      </div>
    </dl>
  );
}

function record(card: Card): Change | null {
  const { kind: k, body, named, kept, moved } = card.args as Record<string, unknown>;
  if (typeof k !== "string" || !KINDS.has(k) || !object(body)) return null;
  const kind = k as RecordKind;
  const changed = object(named) ? Object.keys(named) : [];
  // Over a record that was there, each field is what it was beside what is proposed.
  const over = object(named) && (kept === true || moved === true);
  const fields: [string, ReactNode][] = [[t("use.record.kind"), kindWord(kind, 1)]];
  for (const f of changed.length ? changed : Object.keys(body))
    fields.push([
      word(f),
      over ? (
        <Beside
          key={f}
          wasLabel={t(moved === true ? "sheet.change.now" : "sheet.change.was")}
          was={said(kind, named as Record<string, unknown>, f)}
          proposedLabel={t("sheet.change.proposed")}
          proposed={said(kind, body, f)}
        />
      ) : (
        said(kind, body, f)
      ),
    ]);
  return { fields, checks: moved === true ? [{ text: t("sheet.check.moved"), warn: true }] : [] };
}

function brief(card: Card, spaces: SpaceSummary[]): Change | null {
  const { brief: proposed, was, moved } = card.args as Record<string, unknown>;
  if (typeof proposed !== "string") return null;
  const space = spaces.find((s) => s.id === card.space_id);
  const now = space ? space.brief : typeof was === "string" ? was : "";
  const since = moved === true || (typeof was === "string" && was !== now);
  return {
    fields: [
      [t("sheet.change.briefNow"), now || t("use.blank")],
      [t("sheet.change.briefNew"), proposed],
    ],
    checks: since ? [{ text: t("sheet.check.moved"), warn: true }] : [],
  };
}

/** When a waiting card's action may already have happened (a run cut off, a send nobody heard back from):
 *  the time of that try, "" when the card does not say. null when it has not been tried. */
export function triedAt(card: Card): string | null {
  const { interrupted, pending, resend } = card.args as Record<string, unknown>;
  if (!object(interrupted) && !object(pending) && resend !== true) return null;
  const at = (v: unknown) => (object(v) && typeof v.at === "string" ? v.at : "");
  return at(interrupted) || at(pending);
}

/** What a record card or a brief card would change, in words; null for any other card. */
export function describeChange(card: Card, spaces: SpaceSummary[]): Change | null {
  if (card.action === "record_put") return record(card);
  if (card.action === "propose_brief") return brief(card, spaces);
  return null;
}
