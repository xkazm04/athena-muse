// "Where was I?" (ADR 0189): every project she knows, going on, asleep or finished, each with where it stands and one
// next step. How far she is with reading them, and what one press does with that, stands above.

import { useMemo } from "react";
import { MANY_GOING_DAYS, type ManyGroup, type ManyRound, type SpaceSummary } from "../../lib/contract";
import { isClosed, usedAt, useMain } from "../../main/store";
import { said } from "../locale/said";
import { t } from "../locale/t";
import { ago, stamp } from "../places/load";
import { lifeOf, openProject, Refusal, waitingOf } from "../places/parts";
import { steer, useMany } from "./data";
import { Page } from "./Page";
import { againOf, GROUPS, whenOf } from "./words";

const DAY = 86_400_000;

/** Its group; of one she works in, or that never had a folder, by when it was used. */
export function groupOf(s: SpaceSummary, now = Date.now()): ManyGroup {
  if (s.looked) return s.looked.group;
  if (s.phase === "delivered") return "done";
  return now - Date.parse(usedAt(s)) <= MANY_GOING_DAYS * DAY ? "going" : "asleep";
}
const lastOf = (s: SpaceSummary): string => s.looked?.last ?? usedAt(s);

/** How a project she looks after stands, in one sentence. */
export function standsOf(s: SpaceSummary): string {
  const of = s.looked;
  if (!of) return lifeOf(s);
  if (of.gone) return t("many.where.gone");
  if (of.stands) return of.stands;
  if (of.state === "cannot" && of.reason) return said("", of.reason);
  return t(of.state === "reading" ? "many.where.reading" : "many.where.waiting");
}

export function Where({ round, onList }: { round: ManyRound; onList: () => void }) {
  const spaces = useMain((s) => s.spaces);
  const refusal = useMany((s) => s.refusal);
  const all = useMemo(() => spaces.filter((s) => !isClosed(s)).sort((a, b) => lastOf(b).localeCompare(lastOf(a))), [spaces]);
  return (
    <Page>
      <Progress round={round} />
      <Refusal text={refusal} />
      {round.offer?.map((o) => (
        <div key={o.folder} className="lm-mn-lead" data-offer="">
          <p className="lm-pl-line">{t("many.offer", { name: o.name })}</p>
          <button type="button" className="lm-btn" onClick={() => void steer({ act: "accept", folder: o.folder })}>
            {t("many.offer.yes")}
          </button>
          <button type="button" className="lm-link" onClick={() => void steer({ act: "decline", folder: o.folder })}>
            {t("many.offer.no")}
          </button>
        </div>
      ))}
      {GROUPS.map((g) => {
        const own = all.filter((s) => groupOf(s) === g);
        return (
          <section key={g} className="lm-mn-group" data-group={g} aria-labelledby={`lm-mn-${g}`}>
            <header>
              <h2 id={`lm-mn-${g}`}>
                {t(`many.group.${g}`)} <span>{own.length}</span>
              </h2>
            </header>
            {own.length ? (
              <ul className="lm-mn-rows">
                {own.map((s) => (
                  <Stand key={s.id} project={s} full={g === "going"} />
                ))}
              </ul>
            ) : (
              <p className="lm-pl-meta">{t("many.group.none")}</p>
            )}
            {g === "done" ? (
              <div className="lm-mn-ends">
                <button type="button" className="lm-link" onClick={onList}>
                  {t("many.where.list")}
                </button>
              </div>
            ) : null}
          </section>
        );
      })}
    </Page>
  );
}

/** One of them: pressed, it opens. */
function Stand({ project: s, full }: { project: SpaceSummary; full: boolean }) {
  const next = s.looked?.next;
  const waits = waitingOf(s);
  return (
    <li className="lm-mn-row lm-mn-stand" data-project={s.id}>
      <button type="button" className="lm-mn-name" title={[next && !full ? t("many.where.next", { next }) : "", ageOf(s)].filter(Boolean).join("\n") || undefined} onClick={() => openProject(s)}>
        <span className="lm-mn-title">
          <b dir="auto">{s.name}</b>
          {waits ? <i data-waits="">{waits}</i> : null}
        </span>
        <small className="lm-mn-second" dir="auto">
          {standsOf(s)}
        </small>
        {full && next ? (
          <small className="lm-mn-next" dir="auto">
            {next}
          </small>
        ) : null}
      </button>
      {s.looked?.moved && s.looked.state === "read" ? (
        <button type="button" className="lm-link lm-mn-again" title={t("many.moved")} aria-label={t("many.act.of", { act: t("many.panel.again"), name: s.name })} onClick={() => void steer({ act: "again", space_id: s.id })}>
          {t("many.panel.again")}
        </button>
      ) : null}
      <span className="lm-mn-when">
        {whenOf(lastOf(s))}
        {s.looked && againOf(s.looked) ? <small>{againOf(s.looked)}</small> : null}
        {full && s.looked?.read ? <small>{t("many.age", { when: ago(s.looked.read) })}</small> : null}
      </span>
    </li>
  );
}

/** How far she is, and what can be done about it; nothing once all is read and the day is over. */
function Progress({ round: r }: { round: ManyRound }) {
  const left = r.n - r.done;
  const at = { done: r.done, n: r.n };
  const says =
    r.state === "running"
      ? r.now
        ? t("many.round.now", { ...at, name: r.now })
        : t("many.round.running", at)
      : r.state === "held"
        ? r.until
          ? t("many.round.held.until", { ...at, when: stamp(r.until) })
          : t("many.round.held", at)
        : left
          ? t("many.round.stopped", at)
          : "";
  if (!says && !r.undo) return null;
  return (
    <div className="lm-mn-lead">
      <p className="lm-pl-line" role="status">
        {says || t("many.round.done", { n: r.n })}
        {r.state === "stopped" && r.reason ? ` ${said("", r.reason)}` : ""}
      </p>
      {r.state === "running" || r.state === "held" ? (
        <button type="button" className="lm-btn" onClick={() => void steer({ act: "stop" })}>
          {t("many.round.stop")}
        </button>
      ) : left ? (
        <button type="button" className="lm-btn" onClick={() => void steer({ act: "go" })}>
          {t("many.round.go")}
        </button>
      ) : null}
      {r.undo ? (
        <button type="button" className="lm-link" onClick={() => void steer({ act: "undo" })}>
          {t("many.round.undo", { n: r.undo })}
        </button>
      ) : null}
    </div>
  );
}

/** How old what she says of it is, and that something happened there since. */
export function ageOf(s: SpaceSummary): string {
  const of = s.looked;
  if (!of?.read) return "";
  return t(Date.parse(of.last) > Date.parse(of.read) ? "many.age.since" : "many.age", { when: ago(of.read) });
}
