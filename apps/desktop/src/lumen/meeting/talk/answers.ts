// Which of her lines answers a question that is put to her. They are recorded and true before she has a mind, so nobody
// has to wait for them. The same words want another answer at another place: "what if I don't?" is one thing at the
// paper, and another one where she is given a mind.

import { t } from "../../locale/t";
import type { StepId } from "../kept";
import type { About } from "../understand";
import type { LineId, Meet, Question } from "./meet";
import { lineKey } from "./speak";

type Lines = Partial<Record<About, LineId>>;

/** Everywhere else a subject has a line of its own name, or none: then it is a question for her mind. */
const ANYWHERE: Lines = { sign: "a.trust", then: "a.what", sent: "a.safe", without: "a.long", others: "e.others", local: "e.local.h", server: "e.server", paste: "w.paste.h", candid: "c.once.h" };
const HERE: Partial<Record<StepId, Lines>> = {
  ears: { without: "y.ear" },
  engine: { without: "e.need" },
  sign: { sign: "s.how", how: "s.how", once: "a.once", without: "a.unsigned", sent: "a.sent" },
  hear: { listen: "h.here.h" },
  twin: { without: "w.no.h", see: "w.mail.h" },
};
/** Some of it is over once she thinks: that her first message is still to be seen, that she needs a mind. */
const AWAKE: Lines = { without: "a.long.on", sign: "a.trust.on", trust: "a.trust.on", long: "a.long.on" };
/** Said about messages of theirs that she asks for: what becomes of these, and not of what she writes. */
const OF_LETTERS: ReadonlySet<LineId | undefined> = new Set<LineId | undefined>(["y.ws", "y.wm"]);

const exists = (id: LineId): boolean => t(lineKey(id)) !== lineKey(id);

/** What she has ready for a question about her, this page or what she is asking right now. Null: she has to think. */
export function answerTo(m: Meet, about: About | null, q: Question | null): LineId | null {
  if (!about) return null;
  if (about === "why") return q?.why ?? null;
  const paper = q?.kind === "sign";
  // "sign" is a step with other questions, too: what went wrong, and her first thought
  const here = q && (q.step !== "sign" || paper) ? HERE[q.step] : undefined;
  // what the question itself says, once more
  if ((about === "how" && !paper) || (about === "then" && paper) || (about === "paste" && q?.line === "w.paste.q")) return q?.line ?? null;
  if (about === "once" && !paper) return null;
  if (about === "listen" && q?.step !== "hear" && m.ears.on) return "a.listen.v";
  if (about === "safe" && OF_LETTERS.has(q?.why)) return q!.why!;
  if ((about === "safe" || about === "theirs") && m.her.picks.engine === "local") return "e.local.h";
  if (about === "without" && paper && m.kept.awake) return "s.no";
  const id = here?.[about] ?? (m.kept.awake ? AWAKE[about] : undefined) ?? ANYWHERE[about] ?? (`a.${about}` as LineId);
  return exists(id) ? id : null;
}
