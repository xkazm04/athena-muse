// What an agent may run in a project besides the checks (ADR 0241): read and changed in How she works, and read where
// another computer of the person offers the project. The list is the person's. What may stand in it the service says, in words.

import { useId, useState, type FormEvent } from "react";
import type { AgentCommand, Roadmap } from "../../lib/contract";
import { t } from "../locale/t";
import type { RoadmapHandle } from "./data";

/** What may follow a command, and when it is run. */
const beside = (one: AgentCommand): string => [t(one.further_arguments ? "openwork.may.further" : "openwork.may.exactly"), one.when].filter(Boolean).join(" · ");

/** One of them: the command as it runs, and under it how far it goes. */
export function MayRunRow({ one }: { one: AgentCommand }) {
  return (
    <span className="ow-may">
      <bdi dir="ltr" className="ow-code">
        {one.command}
      </bdi>
      <small dir="auto">{beside(one)}</small>
    </span>
  );
}

export function MayRun({ plan, handle, closed, off }: { plan: Roadmap; handle: RoadmapHandle; closed: boolean; off: boolean }) {
  const list = plan.may_run ?? [];
  const [command, setCommand] = useState(""), [further, setFurther] = useState(false), [when, setWhen] = useState("");
  const [refused, setRefused] = useState(false);
  const why = useId();
  if (closed && !list.length) return null;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const words = command.trim();
    if (!words || off) return;
    const one: AgentCommand = { command: words, further_arguments: further, ...(when.trim() ? { when: when.trim() } : {}) };
    // it stands in the list once the service has said yes to it
    void handle.save({ may_run: [...list, one] }).then((ok) => {
      setRefused(!ok);
      if (!ok) return;
      setCommand("");
      setFurther(false);
      setWhen("");
    });
  };
  return (
    <fieldset className="ow-field">
      <legend>{t("openwork.may.title")}</legend>
      <p className="ow-meta">{t("openwork.may.what")}</p>
      {list.length ? (
        <ul className="ow-checks">
          {list.map((one) => (
            <li key={one.command}>
              <MayRunRow one={one} />
              {closed ? null : (
                <button type="button" className="ow-x" disabled={off} aria-label={t("openwork.how.checks.remove", { name: one.command })} onClick={() => void handle.save({ may_run: list.filter((x) => x !== one) }, true)}>
                  <span aria-hidden="true">×</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="ow-meta">{t("openwork.may.none")}</p>
      )}
      {closed ? null : (
        <form className="ow-form ow-form--may" onSubmit={submit}>
          <input className="lm-pl-input" dir="ltr" maxLength={200} aria-label={t("openwork.may.add")} placeholder={t("openwork.may.add")} aria-describedby={refused ? why : undefined} value={command} onChange={(e) => setCommand(e.target.value)} />
          <input className="lm-pl-input" dir="auto" maxLength={240} aria-label={t("openwork.may.when")} placeholder={t("openwork.may.when")} value={when} onChange={(e) => setWhen(e.target.value)} />
          <label className="ow-agent">
            <input type="checkbox" checked={further} disabled={off} onChange={(e) => setFurther(e.target.checked)} />
            <span>{t("openwork.may.allow")}</span>
          </label>
          <button type="submit" className="ow-mini" disabled={off || !command.trim()}>
            {t("openwork.roadmap.add")}
          </button>
          {refused && handle.refusal ? (
            <p id={why} className="ow-warn" dir="auto">
              {handle.refusal}
            </p>
          ) : null}
        </form>
      )}
    </fieldset>
  );
}
