// A question for a swarm (docs/concepts/swarms, Research), in a project without a folder: the field it is
// asked in, and what stood in the end, each finding with the page it stands on and the words there. The words
// of a claim and of its page are from outside, and are shown as text and nothing else.

import { useId, useState, type FormEvent } from "react";
import * as api from "../../lib/api";
import type { RecordItem, Swarm, Swarms } from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { said } from "../locale/said";
import { t } from "../locale/t";
import { useLoad } from "../use/records";

/** As long as the daemon takes one (`swarm/questions.py`, QUESTION_MAX). */
const QUESTION_MAX = 2000;

/** The field, or why nobody can look anything up now: never a button that cannot work. */
export function Ask({ space, able, asked }: { space: string; able: Swarms; asked: (swarm: Swarm) => void }) {
  const id = useId();
  const [words, setWords] = useState("");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState("");
  if (!able.able)
    return <p className="ow-meta">{able.reason ? t("swarm.question.notAble", { why: said(able.reason, able.reason_code) }) : t("swarm.question.notAble.bare")}</p>;
  const question = words.trim();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!question || busy) return;
    setBusy(true);
    setRefused("");
    api
      .draftSwarm(space, { question })
      .then(
        ({ swarm }) => {
          setWords("");
          asked(swarm);
        },
        (reason: unknown) => setRefused(reasonOf(reason, t("swarm.refused"))),
      )
      .finally(() => setBusy(false));
  };
  return (
    <form className="ow-stack" onSubmit={submit}>
      <label className="ow-field" htmlFor={id}>
        <span>{t("swarm.question.field")}</span>
        <textarea id={id} className="lm-pl-input" dir="auto" rows={2} maxLength={QUESTION_MAX} value={words} aria-describedby={`${id}-about`} onChange={(e) => setWords(e.target.value)} />
      </label>
      <p id={`${id}-about`} className="ow-meta">
        {t("swarm.question.about")}
      </p>
      {refused ? (
        <p className="ow-warn" role="alert" dir="auto">
          {refused}
        </p>
      ) : null}
      <span className="ow-acts">
        <button type="submit" className="ow-mini" disabled={!question || busy}>
          {t(busy ? "swarm.goal.giving" : "swarm.question.ask")}
        </button>
      </span>
    </form>
  );
}

const text = (r: RecordItem, field: string): string => (typeof r.body[field] === "string" ? (r.body[field] as string) : "");

/** The page a finding stands on: its host as the link, and only an address of the web is one. */
function Page({ url }: { url: string }) {
  let at: URL | null = null;
  try {
    at = new URL(url);
  } catch {
    // shown as it is written
  }
  if (!at || !/^https?:$/.test(at.protocol)) return <bdi dir="ltr">{url}</bdi>;
  return (
    <a className="lm-link" href={at.href} target="_blank" rel="noreferrer" title={at.href}>
      <bdi dir="ltr">{at.hostname}</bdi>
    </a>
  );
}

/** What a chapter kept, in its order. One that was taken out since, or lies past what one read brings, is counted. */
export function Findings({ space, ids }: { space: string; ids: readonly string[] }) {
  const [load, retry] = useLoad<RecordItem[]>(`${space}:${ids.join()}`, () => api.spaceRecords(space, "finding"), t("swarm.over.findings.problem"));
  const there = load.state === "ready" ? ids.flatMap((id) => load.data.find((r) => r.id === id) ?? []) : [];
  const gone = ids.length - there.length;
  return (
    <>
      <p className="ow-line">{t("swarm.over.findings", { n: ids.length })}</p>
      {load.state === "reading" ? (
        <p className="ow-meta" role="status">
          {t("swarm.over.findings.reading")}
        </p>
      ) : null}
      {load.state === "problem" ? (
        <p className="ow-warn" role="alert">
          <span dir="auto">{load.reason}</span>{" "}
          <button type="button" className="lm-link" onClick={retry}>
            {t("panel.retry")}
          </button>
        </p>
      ) : null}
      {there.length ? (
        <ul className="ow-list ow-findings">
          {there.map((r) => (
            <li key={r.id}>
              <span dir="auto">{text(r, "claim")}</span>
              <small>
                <q dir="auto">{text(r, "quote")}</q> <Page url={text(r, "source")} />
              </small>
            </li>
          ))}
        </ul>
      ) : null}
      {load.state === "ready" && gone ? <p className="ow-meta">{t("swarm.over.findings.gone", { n: gone })}</p> : null}
    </>
  );
}
