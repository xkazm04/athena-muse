// The one sentence that starts a build-up (a new project, a project's next round, a playbook's next run):
// nothing is sent before the person's own words, and a start that fails says why and can be tried again.

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import * as api from "../../lib/api";
import { BUILDUP_SENTENCE_MAX } from "../../lib/contract";
import { reasonOf, useMain } from "../../main/store";
import { t } from "../locale/t";
import { readBuildUp, startBuildUp } from "./session";

export interface SentenceFormProps {
  /** What is asked for, as the field's label. */
  hello: string;
  /** The project the sentence grows. */
  grows?: string;
  /** The playbook the sentence's run repeats. */
  reuses?: string;
  /** The build-up started, before the window moves to it. */
  onStarted?: (id: string) => void;
}

export function SentenceForm({ hello, grows, reuses, onStarted }: SentenceFormProps) {
  const field = useId();
  const navigate = useMain((s) => s.navigate);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ reason: string; planned: boolean } | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.form?.scrollIntoView?.({ block: "nearest" }); // in a panel its button may be past the foot
  }, []);
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    const sentence = text.trim();
    if (!sentence || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const b = await startBuildUp(sentence, grows, reuses);
      onStarted?.(b.id);
      navigate({ view: "buildup", id: b.id });
      void readBuildUp();
    } catch (err) {
      if (api.isNotBuilt(err)) setProblem({ reason: err.reason, planned: true });
      else setProblem({ reason: reasonOf(err, t("journey.unreachable")), planned: false });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="jr-start">
      <form className="jr-startf" onSubmit={(e) => void submit(e)} aria-label={t("journey.start.label")}>
        <label className="jr-hello" htmlFor={field}>
          {hello}
        </label>
        <div className="jr-box">
          <textarea
            id={field}
            ref={ref}
            rows={2}
            value={text}
            maxLength={BUILDUP_SENTENCE_MAX}
            placeholder={grows || reuses ? undefined : t("journey.start.placeholder")}
            disabled={busy}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void submit();
              }
            }}
          />
        </div>
        <p className="jr-hint">{t("journey.start.hint")}</p>
        <div className="jr-yn">
          <button type="submit" className="jr-go" disabled={busy || !text.trim()}>
            {busy ? t("journey.start.starting") : t("journey.start.go")}
          </button>
        </div>
        {problem ? problem.planned ? <Planned reason={problem.reason} /> : <Problem reason={problem.reason} retry={() => void submit()} /> : null}
      </form>
    </div>
  );
}

export function Planned({ reason }: { reason: string }) {
  return (
    <div className="jr-planned" role="status">
      <span className="jr-tag">{t("journey.planned")}</span>
      <p>{reason}</p>
    </div>
  );
}

export function Problem({ reason, retry, settings }: { reason: string; retry?: () => void; settings?: boolean }) {
  const navigate = useMain((s) => s.navigate);
  return (
    <div className="jr-problem" role="alert">
      <p>{reason}</p>
      <div className="jr-yn">
        {retry ? (
          <button type="button" className="jr-btn" onClick={retry}>
            {t("journey.retry")}
          </button>
        ) : null}
        {settings ? (
          <button type="button" className="jr-btn" onClick={() => navigate({ view: "settings", item: "engine" })}>
            {t("journey.openSettings")}
          </button>
        ) : null}
      </div>
    </div>
  );
}

