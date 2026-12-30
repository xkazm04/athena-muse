// One exchange of a day, whole (ADR 0024): what was asked, each step she took, her answer, what it took and what it cost
// (est.), and what she keeps of it, which can be put right or forgotten.

import { useState } from "react";
import type { LivePart } from "../../../athena/store";
import * as api from "../../../lib/api";
import type { MemoryRow } from "../../../lib/contract";
import { useMain } from "../../../main/store";
import type { Exchange } from "../../../spread/model";
import { Prose } from "../../../ui/Prose";
import { said } from "../../locale/said";
import { t } from "../../locale/t";
import { byPerson } from "../../shell/turn";
import { usd } from "../load";
import { stamped } from "./words";
import { Remembered } from "../Remembered";
import { stepOf } from "../steps";
import { PutRight } from "./facts";
import { act, openPlace, usePlaces } from "./kit";

/** Her answer's words: the text parts, in order. */
const answerOf = (parts: readonly LivePart[]): string =>
  parts
    .flatMap((p) => (p.kind === "text" ? [p.text] : []))
    .join("\n\n")
    .trim();

/** Why a reply ended early; the person's own Stop is said as it was when they pressed it. */
function stoppedLine(x: Exchange): string {
  const why = said(x.stopped ?? "", x.reply?.stopped_code);
  return x.reply && byPerson(x.reply) ? why : t("athena.talk.stopped", { why });
}

/** `kept`: what she keeps of it. */
export function Talk({ x, kept }: { x: Exchange; kept: MemoryRow | undefined }) {
  const waiting = useMain((s) => s.waiting);
  const resolved = useMain((s) => s.resolved);
  const project = usePlaces().find((p) => p.id === (x.person ?? x.reply)?.space_id);
  const [right, setRight] = useState(false);
  const label = (id: string) => [...waiting, ...resolved].find((c) => c.id === id)?.label;
  const answer = answerOf(x.parts);
  const steps = x.parts.filter((p) => p.kind !== "text");
  const reply = x.reply;
  const when = (reply ?? x.person)?.created;
  const facts = [
    when ? stamped(when) : "",
    reply?.duration_ms !== undefined ? t("athena.talk.took", { s: Math.round(reply.duration_ms / 100) / 10 }) : "",
    reply?.cost_usd !== undefined ? t("athena.talk.cost", { cost: usd(reply.cost_usd) }) : "",
    reply?.app ? t("athena.talk.app", { app: reply.app }) : "",
  ].filter(Boolean);
  return (
    <article className="lm-ath-talk">
      {x.person ? (
        <p className="lm-ath-talk__asked" dir="auto" aria-label={t("athena.talk.asked")}>
          {x.person.text}
        </p>
      ) : null}
      {steps.length ? (
        <ol className="lm-ath-talk__steps" aria-label={t("athena.talk.did")}>
          {steps.map((p, i) => (
            <li key={i}>{p.kind === "tool" && p.memory ? <Remembered memory={p.memory} /> : stepOf(p, label)}</li>
          ))}
        </ol>
      ) : null}
      {answer ? <Prose text={answer} className="lm-ath-talk__answer" /> : null}
      {x.stopped !== undefined ? <p className="lm-ath-quiet">{stoppedLine(x)}</p> : null}
      {x.unanswered ? <p className="lm-ath-quiet">{t("athena.talk.unanswered")}</p> : null}
      <p className="lm-ath-quiet">{facts.join(" · ")}</p>
      <div className="lm-ath-deeds">
        {project ? (
          <button type="button" className="lm-ath-do" data-hers="" onClick={() => openPlace(project)}>
            <bdi>{project.name}</bdi>
          </button>
        ) : null}
        {kept ? (
          <>
            <button type="button" className="lm-ath-do" aria-expanded={right} onClick={() => setRight((r) => !r)}>
              {t("athena.talk.kept")}
            </button>
            <button
              type="button"
              className="lm-ath-do"
              data-away=""
              title={t("athena.gone.stays")}
              onClick={() => void act(() => api.deleteMemory(kept.space_id, kept.id), t("athena.said.gone"), { label: t("athena.gone.back"), run: () => api.restoreMemory(kept.space_id, kept.id) })}
            >
              {t("athena.gone.do")}
            </button>
          </>
        ) : null}
      </div>
      {kept && right ? <PutRight fact={kept} onDone={() => setRight(false)} /> : null}
    </article>
  );
}
