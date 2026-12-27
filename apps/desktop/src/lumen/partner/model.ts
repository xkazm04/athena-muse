// The conversation outside any project as the thread draws it (docs/features/partner.md). Pure: what the
// daemon kept and the reply being written in, a list of exchanges out, oldest first, each said once.

import type { Focus, Turn } from "../../lib/contract";
import { exchangesOf } from "../../spread/model";
import { addTalk, isOwn, type Talk, type TalkPart } from "./live";

export interface Said {
  /** Her reply's id, or the question's while it has none: the same while a reply is written and once it is
   *  kept, so what has the focus in it keeps it. */
  key: string;
  /** When it was said; "" for one still on its way. */
  at: string;
  /** The words she answers; null when she spoke first. */
  asked: string | null;
  /** The connected app that asked, when it was not the person. */
  app?: string;
  /** Her reply as the daemon kept it; null while it is written, and for a question with none. */
  reply: Turn | null;
  parts: TalkPart[];
  focus?: Focus;
  /** What it was about is not what the exchange before it was about. */
  moved: boolean;
  /** The reply being written, or one the daemon has not been read for yet. */
  live: Talk | null;
}

export const sameFocus = (a: Focus | undefined, b: Focus | undefined): boolean => a?.kind === b?.kind && a?.space_id === b?.space_id;

/** Words she said before anybody asked: the day's opening, a line during the day, what came of a task. They
 *  answer nothing, so none is read as the reply to the question it happens to stand under. */
export const spokeFirst = (turn: Turn): boolean => turn.role === "athena" && turn.answers === undefined && !!turn.parts?.length && turn.parts.every((p) => isOwn(p) && p.kind !== "begin");

/** The daemon has kept this reply, so it is drawn from there. */
export const isKept = (turns: readonly Turn[], talk: Talk | null): boolean => !!talk?.turnId && turns.some((x) => x.id === talk.turnId);

export function saidOf(turns: readonly Turn[], talk: Talk | null): Said[] {
  const place = new Map(turns.map((turn, i) => [turn.id, i]));
  const own = (turn: Turn): TalkPart[] => (turn.parts ?? []).reduce<TalkPart[]>(addTalk, []);
  const first = turns.filter(spokeFirst).map((turn): [number, Omit<Said, "moved">] => [place.get(turn.id)!, { key: turn.id, at: turn.created, asked: null, reply: turn, parts: own(turn), live: null }]);
  const asked = exchangesOf(turns.filter((turn) => !spokeFirst(turn))).map((x): [number, Omit<Said, "moved">] => {
    const { person, reply } = x;
    const from = (person ?? reply)!;
    return [
      place.get(from.id)!,
      {
        key: reply?.id ?? from.id,
        at: from.created,
        asked: person?.text ?? null,
        ...(person?.app === undefined ? {} : { app: person.app }),
        reply,
        parts: reply?.parts ? own(reply) : x.parts,
        ...(reply?.focus ? { focus: reply.focus } : {}),
        live: null,
      },
    ];
  });
  const kept = [...first, ...asked].sort((a, b) => a[0] - b[0]).map(([, x]) => x);
  if (talk && !isKept(turns, talk)) {
    // the daemon keeps the question before the reply is there: it stands once, over the reply being written
    const last = kept[kept.length - 1];
    if (last && last.reply === null && last.asked?.trim() === talk.asked.trim()) kept.pop();
    kept.push({ key: talk.turnId ?? `talk.${talk.n}`, at: "", asked: talk.asked, reply: null, parts: talk.parts, ...(talk.focus ? { focus: talk.focus } : {}), live: talk });
  }
  let before: Focus | undefined;
  return kept.map((x) => {
    // only an exchange of theirs is about something: a line she said first is about the project it links to
    if (!isExchange(x)) return { ...x, moved: false };
    const moved = !sameFocus(x.focus, before);
    before = x.focus;
    return { ...x, moved };
  });
}

/** The person asked, and she answered or is about to. */
const isExchange = (x: Omit<Said, "moved">): boolean => x.asked !== null && x.app === undefined && (x.reply !== null || x.live !== null);

/** The exchange the talk stands at; null before the first. */
export const lastExchange = (said: readonly Said[]): Said | null => [...said].reverse().find(isExchange) ?? null;
