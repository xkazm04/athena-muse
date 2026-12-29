// How filling a page goes: what is in and how much of it is a draft, then one thing at a time that only the person
// can say - whether something others rely on is so, or a value an answer they signed waits for. Drawn above the
// page while there is something to say (docs/features/filling.md).

import { useEffect, useId, useRef, useState, type FC, type FormEvent, type ReactNode } from "react";
import type { Fill, FillAsk, FillPart, FillSaid, FillSure, OwnSet, OwnValue } from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { numberFormat } from "../locale/format";
import { said as inWords } from "../locale/said";
import { t, wordsDir } from "../locale/t";
import "./fill.css";
import { useTyped } from "./quiet";
import { fieldsOf, valueWords } from "./saying";

export interface FillingProps {
  fill: Fill;
  /** The names of the parts and of the values. */
  own: OwnSet;
  /** A value she asked for, typed. */
  onValue: (ask: FillAsk, value: unknown) => Promise<void>;
  /** They would rather bring a file it stands in. */
  onFile: (ask: FillAsk) => void;
  /** Absent while the line over the page has the Stop for both, as `onGo` is (`startFill`). */
  onStop?: () => void;
  onGo?: () => void;
  /** Their word on what only they can say (`answerFill`). */
  onSure: (sure: FillSure, take: boolean) => Promise<void>;
  /** The file, at the place it says so (`showFile`). */
  onShow: (file: string, at?: string) => void;
}

const count = (n: number) => numberFormat().format(n);

function Part({ part, own }: { part: FillPart; own: OwnSet }) {
  const kind = own.kinds.find((k) => k.key === part.kind);
  const why = part.reason_code ? inWords("", part.reason_code) : t(part.state === "working" || part.state === "waiting" ? "fill.part.working" : "fill.part.empty");
  return (
    <li data-state={part.state}>
      <b dir="auto">{kind ? kind.plural : t("fill.values")}</b>
      {part.lines ? <strong>{count(part.lines)}</strong> : null}
      <span>
        {part.lines
          ? [part.assumed ? t("fill.part.drafts", { n: part.assumed }) : "", part.read ? t("fill.part.read", { n: part.read }) : ""].filter(Boolean).join(" · ")
          : why}
      </span>
    </li>
  );
}

/** What the person said, as they said it, with what she had asked. */
export function Quote({ said }: { said: FillSaid }) {
  return (
    <figure className="lm-fi-quote">
      {said.asked ? (
        <figcaption>
          {t("fill.asked")} <span dir="auto">{said.asked}</span>
        </figcaption>
      ) : (
        <figcaption>{t("fill.said")}</figcaption>
      )}
      <blockquote dir="auto">{said.words}</blockquote>
    </figure>
  );
}

function Card({ title, more, children, onLater }: { title: string; more: number; children: ReactNode; onLater: () => void }) {
  const id = useId();
  return (
    <section className="lm-fi-card" aria-labelledby={id}>
      <h4 id={id}>{title}</h4>
      {children}
      {more ? (
        <footer>
          <span>{t("fill.more", { n: more })}</span>
          <button type="button" className="lm-link" onClick={onLater}>
            {t("fill.later")}
          </button>
        </footer>
      ) : null}
    </section>
  );
}

/** Runs a press once and says why when it was refused. */
function usePress(refused: string) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => void (live.current = false);
  }, []);
  const press = (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setProblem("");
    work()
      .catch((e: unknown) => live.current && setProblem(reasonOf(e, refused)))
      .finally(() => live.current && setBusy(false));
  };
  const why = problem ? (
    <p className="lm-fi-why" role="alert" dir={wordsDir(problem)}>
      {problem}
    </p>
  ) : null;
  return { busy, press, why };
}

function Sure({ sure, own, said, onSure, onShow }: { sure: FillSure; own: OwnSet; said?: FillSaid } & Pick<FillingProps, "onSure" | "onShow">) {
  const { busy, press, why } = usePress(t("fill.refused"));
  const [kind = "", ...key] = sure.record.split(":");
  const field = fieldsOf(own, kind, key.join(":")).find((f) => f.key === sure.field);
  const words = (v: unknown) => (field ? valueWords(field, v, {}, own.region) : String(v));
  const file = sure.origin.startsWith("file:") ? sure.origin.slice(5) : null;
  const differs = sure.why === "differs";
  return (
    <>
      <p className="lm-fi-what">
        {sure.name !== sure.label ? <span dir="auto">{sure.name}</span> : null}
        <b dir="auto">{t("fill.is", { label: sure.label, value: words(sure.says) })}</b>
      </p>
      {file ? (
        <p className="lm-fi-from">
          {differs && sure.now !== undefined ? t("fill.sure.differs", { file: sure.file ?? "", now: words(sure.now) }) : t("fill.sure.file", { file: sure.file ?? "" })}{" "}
          <button type="button" className="lm-link" onClick={() => onShow(file, sure.at)}>
            {t("bring.origin")}
          </button>
        </p>
      ) : said ? (
        <Quote said={said} />
      ) : null}
      <div className="lm-fi-acts">
        <button type="button" className="lm-btn" data-primary="" disabled={busy} onClick={() => press(() => onSure(sure, true))}>
          {differs ? t("fill.sure.take", { value: words(sure.says) }) : t("fill.sure.yes")}
        </button>
        <button type="button" className="lm-btn" disabled={busy} onClick={() => press(() => onSure(sure, false))}>
          {differs && sure.now !== undefined ? t("fill.sure.keep", { value: words(sure.now) }) : t("fill.sure.no")}
        </button>
      </div>
      {why}
    </>
  );
}

const INPUT: Partial<Record<OwnValue["type"], string>> = { number: "number", money: "number", day: "date", month: "month", time: "time" };

function Ask({ ask, own, onValue, onFile }: { ask: FillAsk; own: OwnSet } & Pick<FillingProps, "onValue" | "onFile">) {
  const { busy, press, why } = usePress(t("fill.ask.refused"));
  const [typed, setTyped] = useState("");
  useTyped(!!typed.trim());
  const id = useId();
  const value = own.values.find((v) => v.key === ask.value);
  const type = value?.type ?? "words";
  const numeric = type === "number" || type === "money";
  const send = (e: FormEvent) => {
    e.preventDefault();
    const v = typed.trim();
    if (v) press(() => onValue(ask, numeric ? Number(v) : v));
  };
  const choices = type === "yes_no" ? [true, false] : type === "choice" ? (value?.choices ?? []) : null;
  return (
    <form onSubmit={send}>
      <label className="lm-fi-what" htmlFor={choices ? undefined : id}>
        <b dir="auto">{ask.label}</b>
      </label>
      {choices ? (
        <div className="lm-fi-acts" role="group" aria-label={ask.label}>
          {choices.map((c) => (
            <button key={String(c)} type="button" className="lm-btn" disabled={busy} onClick={() => press(() => onValue(ask, c))}>
              {typeof c === "boolean" ? t(c ? "fill.yes" : "fill.no") : c}
            </button>
          ))}
        </div>
      ) : (
        <div className="lm-fi-acts">
          <span className="lm-fi-field">
            <input id={id} type={INPUT[type] ?? "text"} step={numeric ? "any" : undefined} dir={numeric ? "ltr" : "auto"} value={typed} onChange={(e) => setTyped(e.target.value)} />
            {value?.unit ? <span>{value.unit}</span> : null}
          </span>
          <button type="submit" className="lm-btn" data-primary="" disabled={busy || !typed.trim()}>
            {t("fill.ask.put")}
          </button>
        </div>
      )}
      {ask.by.includes("file") ? (
        <button type="button" className="lm-link" onClick={() => onFile(ask)}>
          {t("fill.ask.file")}
        </button>
      ) : null}
      {why}
    </form>
  );
}

export const Filling: FC<FillingProps> = ({ fill, own, onValue, onFile, onStop, onGo, onSure, onShow }) => {
  const [later, setLater] = useState(0);
  const lines = fill.parts.reduce((n, p) => n + p.lines, 0);
  const drafts = fill.parts.reduce((n, p) => n + p.assumed, 0);
  const running = fill.state === "running";
  const open = [...(fill.sure ?? []).map((sure) => ({ sure })), ...(running ? [] : fill.asks.map((ask) => ({ ask })))];
  const one = open.length ? open[later % open.length] : undefined;
  const next = () => setLater((n) => (n + 1) % open.length);
  const title = running ? t("fill.title.running") : fill.state === "undone" ? t("fill.title.undone") : fill.state === "stopped" ? t("fill.title.stopped") : lines ? t("fill.title.done", { n: lines }) : t("fill.title.none");
  return (
    <section className="lm-fi" aria-label={title} data-state={fill.state}>
      <header>
        <div role="status">
          <h3>{title}</h3>
          <p>{running ? t("fill.lead.running") : fill.state === "undone" ? t("fill.lead.undone") : fill.reason_code ? inWords("", fill.reason_code) : lines ? (drafts ? t("fill.lead.drafts", { n: drafts }) : t("fill.lead.told")) : t("fill.lead.none")}</p>
        </div>
        {running ? onStop && (
          <button type="button" className="lm-btn" onClick={onStop}>
            {t("fill.stop")}
          </button>
        ) : fill.state === "stopped" ? onGo && (
          <button type="button" className="lm-btn" data-primary="" onClick={onGo}>
            {t("fill.go")}
          </button>
        ) : fill.state === "undone" ? (
          <button type="button" className="lm-btn" onClick={onGo}>
            {t("fill.again")}
          </button>
        ) : null}
      </header>
      {one && "sure" in one ? (
        <Card key={`${one.sure.record} ${one.sure.field} ${one.sure.origin}`} title={t(one.sure.why === "differs" ? "fill.differs.title" : "fill.sure.title")} more={open.length - 1} onLater={next}>
          <Sure sure={one.sure} own={own} said={fill.said?.find((s) => s.at === one.sure.at)} onSure={onSure} onShow={onShow} />
        </Card>
      ) : one ? (
        <Card key={one.ask.value} title={t("fill.ask.title")} more={open.length - 1} onLater={next}>
          <Ask ask={one.ask} own={own} onValue={onValue} onFile={onFile} />
        </Card>
      ) : null}
      {fill.state === "undone" ? null : (
        <ul className="lm-fi-parts" aria-label={t("fill.parts")}>
          {fill.parts.map((p) => (
            <Part key={p.kind} part={p} own={own} />
          ))}
        </ul>
      )}
      {fill.simulated ? <p className="lm-fi-note">{t("fill.simulated")}</p> : null}
    </section>
  );
};
