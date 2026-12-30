// One piece of a swarm: before the signature whole, to reword or take out; afterwards where it stands, with
// each agent's try folded under it. What a reviewer said and what a command printed are outside words and
// are marked as such.

import { useState, type FormEvent } from "react";
import type { Swarm, SwarmPiece, SwarmTry } from "../../lib/contract";
import { comma, lengthOf } from "../locale/format";
import { said } from "../locale/said";
import { isolated, t } from "../locale/t";
import { ago } from "../places/load";
import { FailedCommand } from "./panels";
import { afterNames, attemptWords, tokenWords } from "./swarmplan";
import { going, pieceUse, tokensOf } from "./swarms";

/** Which colour a piece's or a try's word has, among those a goal and a run have. */
const TONE: Partial<Record<SwarmPiece["status"] | SwarmTry["status"], string>> = {
  working: "running",
  judging: "running",
  starting: "running",
  checking: "running",
  joined: "done",
  passed: "done",
  asking: "failed",
  failed: "failed",
  lost: "failed",
};

export function PieceRow({ swarm, piece, edit }: { swarm: Swarm; piece: SwarmPiece; edit?: { busy: boolean; save: (p: SwarmPiece) => Promise<boolean>; remove: () => void } }) {
  const [changing, setChanging] = useState(false);
  const planned = swarm.status === "to_sign" || swarm.status === "drafting";
  // nothing works on a piece once its swarm is over, wherever it stood then
  const left = !going(swarm) && piece.status !== "joined" && piece.status !== "dropped";
  const use = pieceUse(piece);
  const tries = piece.tries.length;
  if (edit && changing) return <PieceForm piece={piece} busy={edit.busy} save={edit.save} close={() => setChanging(false)} />;
  return (
    <li data-status={piece.status}>
      <div className="ow-run__head">
        <span className="ow-goal__t" dir="auto">
          {piece.title}
        </span>
        {planned ? null : (
          <span className="ow-status" data-status={left ? undefined : TONE[piece.status]}>
            {t(left ? "swarm.piece.is.left" : `swarm.piece.is.${piece.status}`)}
          </span>
        )}
      </div>
      <p className="ow-meta">
        {[
          t(`swarm.kind.${piece.kind}`),
          piece.attempts > 1 ? attemptWords(piece) : "",
          tries ? t("swarm.piece.tries", { n: tries }) : "",
          use ? t(use.whole ? "swarm.use.piece" : "swarm.use.piece.atLeast", { tokens: tokenWords(use.tokens) }) : "",
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {piece.reason ? (
        <p className={piece.status === "asking" ? "ow-warn" : "ow-meta"} dir="auto">
          {said(piece.reason, piece.reason_code)}
        </p>
      ) : null}
      {planned ? (
        <About swarm={swarm} piece={piece} />
      ) : (
        <details className="ow-details">
          <summary>{t("swarm.piece.about")}</summary>
          <div className="ow-stack">
            <About swarm={swarm} piece={piece} />
            {tries ? (
              <ol className="ow-tries">
                {piece.tries.map((x, i) => (
                  <TryRow key={x.id} swarm={swarm} one={x} n={i + 1} looksUp={piece.kind === "look_up"} />
                ))}
              </ol>
            ) : (
              <p className="ow-meta">{t("swarm.piece.noTries")}</p>
            )}
          </div>
        </details>
      )}
      {edit ? (
        <span className="ow-acts">
          <button type="button" className="ow-mini" disabled={edit.busy} aria-label={t("swarm.piece.change.label", { name: piece.title })} onClick={() => setChanging(true)}>
            {t("swarm.piece.change")}
          </button>
          <button type="button" className="ow-mini" disabled={edit.busy} aria-label={t("swarm.piece.remove.label", { name: piece.title })} onClick={edit.remove}>
            {t("swarm.piece.remove")}
          </button>
        </span>
      ) : null}
    </li>
  );
}

/** What counts as done, what it may change and what it waits for. */
function About({ swarm, piece }: { swarm: Swarm; piece: SwarmPiece }) {
  const after = afterNames(swarm, piece);
  return (
    <dl className="ow-how">
      <dt>{t("swarm.piece.doneWhen")}</dt>
      <dd dir="auto">{piece.done_when}</dd>
      {piece.area.length ? (
        <>
          <dt>{t("swarm.piece.area")}</dt>
          <dd>
            {piece.area.map((a, i) => (
              <span key={a}>
                {i ? comma() : ""}
                <bdi dir="ltr" className="ow-code">
                  {a}
                </bdi>
              </span>
            ))}
          </dd>
        </>
      ) : null}
      {after.length ? (
        <>
          <dt>{t("swarm.piece.after")}</dt>
          <dd>{after.map(isolated).join(comma())}</dd>
        </>
      ) : null}
    </dl>
  );
}

/** A piece's name and what counts as done, in the person's words. */
function PieceForm({ piece, busy, save, close }: { piece: SwarmPiece; busy: boolean; save: (p: SwarmPiece) => Promise<boolean>; close: () => void }) {
  const [title, setTitle] = useState(piece.title);
  const [done, setDone] = useState(piece.done_when);
  const full = title.trim() && done.trim();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!full || busy) return;
    void save({ ...piece, title: title.trim(), done_when: done.trim() }).then((ok) => ok && close());
  };
  return (
    <li>
      <form
        className="ow-stack"
        onSubmit={submit}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.stopPropagation();
          close();
        }}
      >
        <label className="ow-field">
          <span>{t("swarm.piece.name")}</span>
          <input className="lm-pl-input" dir="auto" value={title} autoFocus onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="ow-field">
          <span>{t("swarm.piece.doneWhen")}</span>
          <textarea className="lm-pl-input" dir="auto" rows={3} value={done} onChange={(e) => setDone(e.target.value)} />
        </label>
        <span className="ow-acts">
          <button type="submit" className="ow-mini" disabled={!full || busy}>
            {t("swarm.piece.save")}
          </button>
          <button type="button" className="ow-mini" onClick={close}>
            {t("swarm.piece.cancel")}
          </button>
        </span>
      </form>
    </li>
  );
}

function TryRow({ swarm, one, n, looksUp }: { swarm: Swarm; one: SwarmTry; n: number; looksUp: boolean }) {
  const where = one.device ? t("swarm.try.on", { name: swarm.devices.find((d) => d.id === one.device)?.name ?? t("swarm.try.unpaired") }) : t("swarm.try.here");
  const took = one.ended ? Math.round((Date.parse(one.ended) - Date.parse(one.started)) / 60_000) : undefined;
  const checks = one.checks ?? [];
  const untested = checks.filter((c) => c.tests === false);
  const tested = checks.filter((c) => c.tests !== false);
  const { review } = one;
  return (
    <li data-status={one.status}>
      <div className="ow-run__head">
        <span className="ow-goal__t">{t("swarm.try.n", { n })}</span>
        <span className="ow-status" data-status={TONE[one.status]}>
          {t(`swarm.try.is.${one.status}`)}
        </span>
      </div>
      <p className="ow-meta">
        {[
          t(`openwork.agent.${one.agent}`),
          where,
          took === undefined || Number.isNaN(took) ? t("openwork.runs.started", { when: ago(one.started) }) : t("swarm.try.took", { time: lengthOf(Math.max(0, took)) }),
          one.used ? t("swarm.use.piece", { tokens: tokenWords(tokensOf(one.used)) }) : "",
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {one.joined ? <p className="ow-line">{t("swarm.try.in")}</p> : null}
      {one.reason ? (
        <p className={one.status === "passed" ? "ow-meta" : "ow-warn"} dir="auto">
          {said(one.reason, one.reason_code)}
        </p>
      ) : null}
      {one.checks ? (
        <p className="ow-meta">
          {[
            tested.length ? t("openwork.runs.checks", { ok: tested.filter((c) => c.ok).length, n: tested.length }) : "",
            untested.length ? t("openwork.runs.untested", { commands: untested.map((c) => isolated(c.command)).join(comma()) }) : "",
          ]
            .filter(Boolean)
            .join(" · ") || t("openwork.runs.noChecks")}
        </p>
      ) : null}
      {checks
        .filter((c) => !c.ok && (c.tail || c.already))
        .map((c, i) => (
          <FailedCommand key={`${i}:${c.command}`} check={c} told={false} />
        ))}
      {review ? (
        <>
          <p className={review.verdict === "accept" && !review.open ? "ow-line" : "ow-warn"}>{t(review.open ? "swarm.review.open" : `swarm.review.${review.verdict}`)}</p>
          {review.remarks ? (
            <figure className="ow-remarks">
              <figcaption className="ow-meta">{t(looksUp ? "swarm.review.lookUp" : "swarm.review")}</figcaption>
              <blockquote>
                <p dir="auto">{review.remarks}</p>
              </blockquote>
            </figure>
          ) : null}
        </>
      ) : null}
    </li>
  );
}
