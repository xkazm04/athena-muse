// A conversation read as exchanges: what was asked, and the reply that answers it. Pure: it only reads what the daemon kept.

import type { Turn } from "../../lib/contract";
import { settledParts, type LivePart } from "./parts";

/** One exchange: what the person asked, or a connected app did (`person.role` says which), and the
 *  Athena turn that answered it. Either side may be missing: she can speak first (the
 *  setup conversation), and a question may have no answer kept. */
export interface Exchange {
  /** "p1", "p2", ...: the page's key, stable for a conversation as long as no turn is erased. */
  key: string;
  /** 1-based page number. */
  num: number;
  person: Turn | null;
  reply: Turn | null;
  /** The reply's parts through the window's one reducer (empty when there is no reply). */
  parts: LivePart[];
  /** The engine stopped this try: its reason. */
  stopped?: string;
  /** A question with no answer kept at all (older data, or the person pressed Stop). */
  unanswered: boolean;
  /** The same words as the try just before, which stopped. */
  secondTry: boolean;
  /** The card ids this page holds, in order. */
  cards: string[];
}

const failed = (x: Exchange): boolean => x.stopped !== undefined || x.unanswered;

/** The conversation as exchanges, oldest first; `earlier`: the pages before the first of these turns. */
export function exchangesOf(turns: readonly Turn[], earlier = 0): Exchange[] {
  // A reply that names its question pairs with it, however the two were stored: two turns may run at
  // once. One that names none (older rows) answers the question just before it, unless a later reply names it.
  const pairs: { person: Turn | null; reply: Turn | null }[] = [];
  const asked = new Map<string, (typeof pairs)[number]>();
  const named = new Set(turns.flatMap((t) => t.answers ?? []));
  for (const t of turns) {
    const last = pairs[pairs.length - 1];
    const open = t.answers !== undefined ? asked.get(t.answers) : last?.person && !named.has(last.person.id) ? last : undefined;
    if (t.role !== "athena") {
      const pair = { person: t, reply: null };
      pairs.push(pair);
      asked.set(t.id, pair);
    } else if (open && open.reply === null) open.reply = t;
    else pairs.push({ person: null, reply: t });
  }
  const out: Exchange[] = [];
  pairs.forEach(({ person, reply }, i) => {
    const parts = reply ? (reply.parts ? settledParts(reply.parts) : legacyParts(reply)) : [];
    const prev = out[i - 1];
    const x: Exchange = {
      key: `p${earlier + i + 1}`,
      num: earlier + i + 1,
      person,
      reply,
      parts,
      unanswered: person !== null && reply === null,
      secondTry: false,
      cards: parts.flatMap((p) => (p.kind === "card" ? [p.id] : [])),
    };
    if (reply?.stopped !== undefined) x.stopped = reply.stopped;
    x.secondTry = !!prev && failed(prev) && !!person && prev.person?.text.trim() === person.text.trim();
    out.push(x);
  });
  return out;
}

/** A turn stored before parts were kept: its words, then its card. */
function legacyParts(t: Turn): LivePart[] {
  const parts: LivePart[] = [];
  if (t.text.trim()) parts.push({ kind: "text", text: t.text, marks: [0] });
  if (t.card_id) parts.push({ kind: "card", id: t.card_id });
  return parts;
}

/** A reply's words without their markdown. */
export function plainOf(src: string): string {
  return src
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/^#{1,3}\s+/gm, "")
    .replace(/\*\*|`|\*/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}
