// The question card (DESIGN.md "1 Build-up"): one question at a time, with why it is asked, one
// suggestion with its reason, locked options that show their rule, and a preview of each option's effect
// on hover. The engine's four kinds are drawn here (choice, multi, scale, assume); a registered kind draws
// its own material (registry.ts). Three ways out stay at the panel's foot (Ways).

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { BuildUp, KeyProvider, KindPayload, Question, QuestionOption } from "../../lib/contract";
import { t } from "../locale/t";
import { motionStilled } from "../../ui/look";
import { Lock, useKindKeys } from "./parts";
import { consultRef } from "./session";
import { usePictures } from "./files";
import { useKind } from "./registry";
import { ConsultButton } from "../consult/ConsultButton";
import { PickedBy, Proposed, Verdict } from "../consult/Voices";
import { answerTo, optionOf, sameValues, toggled, withRequired } from "./rules";
import { say } from "../shell/words";

export interface CardProps {
  b: BuildUp;
  q: Question;
  /** 1-based, among the questions that apply. */
  index: number;
  total: number;
  /** An answered question opened again to change it. */
  reopened: boolean;
  busy: boolean;
  /** What these values would change; null clears the preview. */
  preview: (values: string[] | null) => void;
  answer: (values: string[], payload?: KindPayload) => void;
  /** The person's own words for this answer. */
  ownWords: (text: string) => void;
  /** The own-words field is open (the foot's button toggles it). */
  noteOpen: boolean;
  setNoteOpen: (on: boolean) => void;
}

/** One option: its key, its words (or the rule that locks it), and Suggested, Needed or a lock. */
function Option({
  o,
  n,
  multi,
  on,
  suggested,
  disabled,
  onPick,
  onHover,
  onLeave,
}: {
  o: QuestionOption;
  n: number;
  multi?: boolean;
  on?: boolean;
  suggested: boolean;
  disabled: boolean;
  onPick: () => void;
  onHover: () => void;
  onLeave: () => void;
}) {
  const locked = !!o.locked;
  const needed = !!multi && !!o.required;
  return (
    <button
      type="button"
      className="jr-opt"
      data-v={o.value}
      data-locked={locked ? "" : undefined}
      data-on={on ? "" : undefined}
      aria-pressed={multi ? !!on : undefined}
      aria-disabled={locked || needed || undefined}
      disabled={disabled}
      title={locked ? o.locked : o.detail || undefined}
      onClick={() => (locked ? void say(o.locked!) : needed ? void say(t("journey.card.needed", { name: o.label })) : onPick())}
      onMouseEnter={locked ? undefined : onHover}
      onFocus={locked ? undefined : onHover}
      onMouseLeave={locked ? undefined : onLeave}
      onBlur={locked ? undefined : onLeave}
    >
      <span className="jr-key" aria-hidden="true">
        {multi ? (on ? "✓" : "") : String(n)}
      </span>
      <span className="jr-ol">
        <b dir="auto">{o.label}</b>
        {locked ? <small dir="auto">{o.locked}</small> : o.detail ? <small dir="auto">{o.detail}</small> : null}
      </span>
      <PickedBy option={o.value} />
      {locked ? <Lock title={o.locked} /> : needed ? <span className="jr-rec">{t("journey.card.neededTag")}</span> : suggested ? <span className="jr-rec">{t("journey.card.suggested")}</span> : null}
    </button>
  );
}

export function QuestionCard(props: CardProps) {
  const { b, q, index, total, reopened, busy, preview, answer, noteOpen, setNoteOpen, ownWords } = props;
  const kind = useKind(["choice", "multi", "scale", "assume"].includes(q.kind) ? null : q);
  const drawn = usePictures(b, q); // the project's own pictures its material names
  const current = answerTo(b, q.id);
  const suggest = q.suggest;
  const signed = b.state === "signed";
  const first = suggest[0] ? optionOf(q, suggest[0]) : undefined;
  const builtIn = !kind;
  const [sel, setSel] = useState<string[] | null>(null);
  const [other, setOther] = useState(false);
  // another maker's own answer, put into the person's words for them to change and send
  const [taken, setTaken] = useState<Taken | null>(null);
  const asks = consultRef(b.id, q.id);
  const enter = useRef<HTMLDivElement>(null);
  // A new question starts clean: no selection in progress, "Not quite" closed.
  useEffect(() => {
    setSel(null);
    setOther(false);
    setTaken(null);
    enter.current?.scrollTo?.({ top: 0 });
  }, [q.id]);

  const multiNow = q.kind === "multi" ? withRequired(q, sel ?? current?.values ?? suggest) : [];
  const scaleNow = q.kind === "scale" ? (sel?.[0] ?? current?.values[0] ?? suggest[0] ?? q.options[0]?.value ?? "") : "";
  // Leaving an option shows the selection in progress, else nothing.
  const back = () => {
    if (q.kind === "multi" && sel && !sameValues(sel, current?.values)) preview(withRequired(q, sel));
    else if (q.kind === "scale" && sel && !sameValues(sel, current?.values)) preview(sel);
    else preview(null);
  };

  const pickChoice = (v: string) => answer([v]);
  const pickMulti = (v: string) => {
    const next = toggled(q, multiNow, v);
    setSel(next);
    preview(next);
  };
  const pickScale = (v: string) => {
    setSel([v]);
    preview([v]);
  };

  const options = q.kind === "assume" && !other ? [] : q.options;
  useKindKeys(
    builtIn
      ? (e) => {
          if (busy) return /^[0-9]$/.test(e.key) || e.key === "Enter";
          const n = Number(e.key);
          if (n >= 1 && n <= 9) {
            if (q.kind === "assume" && !other) {
              if (n === 1 && first) answer([first.value]);
              return true;
            }
            const o = options[n - 1];
            if (!o || o.locked) return true;
            if (q.kind === "multi") {
              if (!o.required) pickMulti(o.value);
            } else if (q.kind === "scale") pickScale(o.value);
            else pickChoice(o.value);
            return true;
          }
          if (e.key === "Enter") {
            if (q.kind === "multi") answer(multiNow);
            else if (q.kind === "scale") answer([scaleNow]);
            else if (first) answer([first.value]);
            return true;
          }
          return false;
        }
      : null,
  );

  let body;
  if (kind) {
    const K = kind.Component;
    body = (
      <div className="jr-kbody" data-kind={q.kind}>
        <K
          q={drawn}
          buildup={b}
          plan={b.plan!}
          value={current?.values}
          payload={current?.payload}
          suggest={suggest}
          busy={busy}
          preview={preview}
          answer={answer}
          say={(text) => void say(text)}
          stilled={motionStilled()}
        />
      </div>
    );
  } else if (q.kind === "multi") {
    body = (
      <>
        <div className="jr-opts" data-multi="" role="group" aria-label={q.ask}>
          {q.options.map((o, i) => (
            <Option
              key={o.value}
              o={o}
              n={i + 1}
              multi
              on={multiNow.includes(o.value)}
              suggested={suggest.includes(o.value)}
              disabled={busy}
              onPick={() => pickMulti(o.value)}
              onHover={() => preview(toggled(q, multiNow, o.value))}
              onLeave={back}
            />
          ))}
        </div>
        <div className="jr-gobar">
          <button type="button" className="jr-go" disabled={busy} onClick={() => answer(multiNow)}>
            {t("journey.card.useThese", { n: multiNow.length })}
          </button>
          <span>{t("journey.card.toChoose", { n: q.options.filter((o) => !o.locked).length })}</span>
        </div>
      </>
    );
  } else if (q.kind === "scale") {
    const o = optionOf(q, scaleNow) ?? q.options[0];
    body = (
      <div className="jr-scale">
        <div className="jr-ends">
          <span>{q.ends?.[0] ?? ""}</span>
          <span>{q.ends?.[1] ?? ""}</span>
        </div>
        <div className="jr-stops" role="radiogroup" aria-label={q.ask}>
          {q.options.map((x) => (
            <button
              key={x.value}
              type="button"
              role="radio"
              className="jr-stop"
              aria-checked={x.value === scaleNow}
              aria-disabled={x.locked ? true : undefined}
              data-rec={suggest.includes(x.value) ? "" : undefined}
              title={x.locked ?? x.label}
              disabled={busy}
              onClick={() => (x.locked ? void say(x.locked) : pickScale(x.value))}
              onMouseEnter={x.locked ? undefined : () => preview([x.value])}
              onMouseLeave={x.locked ? undefined : back}
            >
              <i aria-hidden="true" />
              <span>{x.short || x.label}</span>
              <PickedBy option={x.value} />
            </button>
          ))}
        </div>
        {o ? (
          <div className="jr-stopd">
            <b>{o.label}</b>
            {o.detail ? <span>{o.detail}</span> : null}
            {suggest.includes(o.value) ? <span className="jr-rec">{t("journey.card.suggested")}</span> : null}
          </div>
        ) : null}
        <div className="jr-gobar">
          <button type="button" className="jr-go" disabled={busy || !o || !!o.locked} onClick={() => answer([scaleNow])}>
            {t("journey.card.useThis")}
          </button>
        </div>
      </div>
    );
  } else if (q.kind === "assume" && !other) {
    body = (
      <div className="jr-assume">
        <p>{q.statement ?? first?.label}</p>
        <div className="jr-yn">
          <button
            type="button"
            className="jr-go"
            disabled={busy || !first}
            onClick={() => first && answer([first.value])}
            onMouseEnter={() => first && preview([first.value])}
            onMouseLeave={() => preview(null)}
            onFocus={() => first && preview([first.value])}
            onBlur={() => preview(null)}
          >
            {first?.short || first?.label || t("journey.card.yes")}
          </button>
          <button type="button" className="jr-btn" disabled={busy} onClick={() => setOther(true)}>
            {t("journey.card.notQuite")}
          </button>
        </div>
      </div>
    );
  } else {
    body = (
      <div className="jr-opts" data-n={q.options.length}>
        {q.options.map((o, i) => (
          <Option
            key={o.value}
            o={o}
            n={i + 1}
            on={current?.values.includes(o.value)}
            suggested={suggest.includes(o.value)}
            disabled={busy}
            onPick={() => pickChoice(o.value)}
            onHover={() => preview([o.value])}
            onLeave={back}
          />
        ))}
      </div>
    );
  }

  const because = kind?.because === false ? null : q.because ? (
    <p className="jr-because">
      {first && suggest.length === 1 && q.kind !== "multi" ? (
        <>
          {t("journey.card.iSuggest")} <b>{first.short || first.label}</b>
          {". "}
        </>
      ) : null}
      <bdi>{q.because}</bdi>
    </p>
  ) : null;

  return (
    <div ref={enter} className="jr-qcard" data-asks="" data-kind={q.kind} data-wide={kind?.side ? "" : undefined} aria-busy={busy || undefined}>
      <div className="jr-qhead">
        <div className="jr-qn">
          <span>{reopened ? t("journey.card.changing") : t("journey.card.number", { n: index, total })}</span>
          <i aria-hidden="true" />
          <span>{q.short || t(`journey.module.${q.module}`)}</span>
        </div>
        <h3 dir="auto">{q.ask}</h3>
        <p className="jr-why">
          <b>{t("journey.card.why")} · </b>
          <bdi>{q.why}</bdi>
        </p>
      </div>
      {signed ? null : <Verdict />}
      {body}
      {because}
      {noteOpen ? (
        <OwnWords
          key={taken?.text}
          taken={taken}
          q={q}
          busy={busy}
          onSend={ownWords}
          onClose={() => {
            setTaken(null);
            setNoteOpen(false);
          }}
        />
      ) : null}
      {/* after the answers for the keyboard, at the end of the question's line for the eye */}
      {signed ? null : (
        <span className="jr-others">
          <ConsultButton
            surface="interview"
            about={asks}
            onTake={(text, from) => {
              setTaken({ text, from });
              setNoteOpen(true);
            }}
          />
        </span>
      )}
    </div>
  );
}

interface Taken {
  text: string;
  from: KeyProvider;
}

/** "In my own words": a note Athena reads as the answer. What another maker proposed says so until it is changed. */
function OwnWords({ q, taken, busy, onSend, onClose }: { q: Question; taken: Taken | null; busy: boolean; onSend: (text: string) => void; onClose: () => void }) {
  const [text, setText] = useState(taken?.text ?? "");
  const proposed = !!taken && text === taken.text;
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const note = useId();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = text.trim();
    if (!v) return;
    onSend(v);
    setText("");
    onClose();
  };
  return (
    <>
      {proposed ? <Proposed id={note} from={taken.from} /> : null}
      <form className="jr-note" onSubmit={submit}>
        <input
          ref={ref}
          type="text"
          value={text}
          aria-describedby={proposed ? note : undefined}
          maxLength={600}
          placeholder={t("journey.card.ownPlaceholder")}
          aria-label={t("journey.card.ownLabel", { name: q.short || q.ask })}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && onClose()}
        />
        <button type="submit" className="jr-btn" disabled={busy || !text.trim()}>
          {t("journey.card.ownSend")}
        </button>
      </form>
    </>
  );
}
