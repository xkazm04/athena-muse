// The decision panel (COMPOSITION.md 2, 3; ADR NEXT-m, docs/features/needs.md): a centred overlay over a
// need's page where its questions are asked and decided. It holds the conversation: her words first, then
// each question as its own thread, its options in a grid (a picture where the choice is seen, its label,
// a note, the approach it stands for and its cost); the person may say something about one question in
// its thread, and her short reply may change its options. A resolved question folds to one line and can be
// reopened; keeping is the closing question. Made small, it is a pill at the stage's foot. It wears the
// page's character through the panel's tokens. The panel package owns this file.

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import * as api from "../../lib/api";
import type { OptionApproach, PictureRef, ShapeAsk, ShapeOption } from "../../lib/contract";
import { typingIn } from "../../ui/keys";
import { t, type MessageKey } from "../locale/t";
import { figure } from "../use/format";

/** One exchange in a question's thread: the person's words and her reply. */
export interface ThreadLine {
  said: string;
  reply: string;
}

/** The question being talked about now: the person's words and her reply as it streams. */
export interface Saying {
  askId: string;
  said: string;
  reply: string;
  running: boolean;
  /** Why it stopped, in the reader's words; "" when it did not. */
  problem: string;
}

export interface DecisionProps {
  /** The need it decides for. */
  spaceId: string;
  /** Her questions in her order, each its own thread; one with `resolved` is drawn folded. */
  asks: ShapeAsk[];
  /** Keeping, or her reply in one question's thread, is under way: picks and words wait. */
  disabled: boolean;
  /** Her answer is being written: words about a question wait; a pick stops it and asks again (ADR NEXT-f). */
  running?: boolean;
  /** The person picked one option of one question; a keep ask's option carries its `life`. */
  onPick: (ask: ShapeAsk, option: ShapeOption) => void;
  /** The person's own words about one question, in its thread (POST /spaces/{id}/asks/{ask_id}/say). */
  onSay: (ask: ShapeAsk, text: string) => void;
  /** The panel is put aside; the page stays as it is. */
  onClose: () => void;
  /** Her words at the head of the conversation, as the page draws them (streaming, loading, stopped). */
  words: ReactNode;
  /** Under her words: what was assumed, adding what the person has. */
  foot?: ReactNode;
  /** What was said in each question's thread, by the question's words, oldest first. */
  threads?: Readonly<Record<string, readonly ThreadLine[]>>;
  /** A question talked about now. */
  saying?: Saying | null;
  /** The need is a draft project (COMPOSITION.md 1): it began with the questions that set its scope. */
  draft?: boolean;
  /** The keep question's reason in the reader's language (her offer's words or their code). */
  keepWhy?: string;
  /** The keep question was answered "not now" on this page: it folds. */
  keepDeclined?: boolean;
  /** Focus the panel when it opens (it was opened from its pill). */
  autoFocus?: boolean;
}

const APPROACH: Record<OptionApproach, MessageKey> = {
  usual: "decision.approach.usual",
  economic: "decision.approach.economic",
  special: "decision.approach.special",
};
/** The closing question's words in the reader's language, by its id (`needs.offer`): whether to keep the
 *  need as a project, or for a flat whose worth was asked, whether to plan its sale; and its options' by id. */
type KeepWords = { ask: MessageKey; why?: MessageKey; options: Record<string, { label: MessageKey; note?: MessageKey }> };
const KEEP: Record<string, KeepWords> = {
  keep: {
    ask: "decision.keep.ask",
    options: {
      static: { label: "decision.keep.static", note: "decision.keep.static.note" },
      open: { label: "decision.keep.open", note: "decision.keep.open.note" },
      none: { label: "decision.keep.none", note: "decision.keep.none.note" },
    },
  },
  "keep-sell": {
    ask: "decision.keep.sell.ask",
    why: "decision.keep.sell.why",
    options: {
      sell: { label: "decision.keep.sell.sell", note: "decision.keep.sell.sell.note" },
      watch: { label: "decision.keep.sell.watch", note: "decision.keep.sell.watch.note" },
      no: { label: "decision.keep.sell.no" },
    },
  },
};
const keepWords = (ask: ShapeAsk): KeepWords | null => (ask.kind === "keep" ? (KEEP[ask.id] ?? null) : null);

const NO_THREADS: Readonly<Record<string, readonly ThreadLine[]>> = {};

export function Decision(props: DecisionProps): ReactNode {
  const { asks, draft, words, foot, autoFocus, onClose } = props;
  const ref = useRef<HTMLElement>(null);
  const title = useId();
  const [reopened, setReopened] = useState<string | null>(null);
  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);
  // Escape on the page makes it small too, once the keyboard's owner (shell/keys.ts) has stepped back
  // nothing (a sheet, a popover, a layer); Escape in a field outside it only leaves the field.
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const down = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !typingIn(e.target)) close.current();
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, []);
  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    onClose();
  };
  const open = asks.filter((a) => a.resolved === undefined && a.kind !== "keep").length;
  return (
    <section ref={ref} className="lm-dc" role="dialog" aria-modal="false" aria-labelledby={title} tabIndex={-1} onKeyDown={onKey}>
      <header className="lm-dc__head">
        <h2 id={title} className="lm-dc__title">
          {t("decision.title")}
        </h2>
        {draft ? <span className="lm-dc__draft">{t("decision.draft")}</span> : null}
        {open ? <span className="lm-dc__count">{t("decision.open", { n: open })}</span> : null}
        <button type="button" className="lm-dc__small" title={t("decision.small.title")} aria-label={t("decision.small")} onClick={onClose}>
          <span aria-hidden="true">–</span>
        </button>
      </header>
      <div className="lm-dc__body">
        <div className="lm-dc__words">{words}</div>
        {foot ? <div className="lm-dc__foot">{foot}</div> : null}
        {asks.length ? (
          <ol className="lm-dc__qs" aria-label={t("decision.questions")}>
            {asks.map((ask) => (
              <Question key={ask.id} {...props} ask={ask} reopened={reopened === ask.id} onReopen={(on) => setReopened(on ? ask.id : null)} />
            ))}
          </ol>
        ) : null}
      </div>
    </section>
  );
}

/** The panel made small: a pill at the stage's foot that opens it again. */
export function DecisionPill({ asks, onOpen, autoFocus, draft }: { asks: ShapeAsk[]; onOpen: () => void; autoFocus?: boolean; draft?: boolean }): ReactNode {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);
  const open = asks.filter((a) => a.resolved === undefined && a.kind !== "keep").length;
  return (
    <button ref={ref} type="button" className="lm-dc-pill" title={t("decision.pill.title")} onClick={onOpen}>
      <span className="lm-dc-pill__dot" aria-hidden="true" />
      {open ? t("decision.pill.open", { n: open }) : draft ? t("decision.pill.draft") : t("decision.pill")}
    </button>
  );
}

type QuestionProps = DecisionProps & { ask: ShapeAsk; reopened: boolean; onReopen: (on: boolean) => void };

function Question({ ask, reopened, onReopen, disabled, running, onPick, onSay, threads, saying, spaceId, keepWhy, keepDeclined }: QuestionProps) {
  const keep = ask.kind === "keep";
  const words = keepWords(ask);
  const question = words ? t(words.ask) : ask.ask;
  // keeping folds when "not now" was picked on this page; picked otherwise, the page is a project's
  const resolved = keep ? (keepDeclined ? ask.options.find((o) => o.life === "none")?.id : undefined) : ask.resolved;
  const picked = ask.options.find((o) => o.id === resolved);
  if (resolved !== undefined && !reopened) {
    return (
      <li className="lm-dc-q" data-folded="">
        <button type="button" className="lm-dc-q__fold" aria-expanded={false} title={t("decision.reopen")} onClick={() => onReopen(true)}>
          <span className="lm-dc-q__asked" dir="auto">
            {question}
          </span>
          <b className="lm-dc-q__picked" dir="auto">
            {picked ? labelOf(ask, picked) : t("decision.answered")}
          </b>
        </button>
      </li>
    );
  }
  const why = words?.why ? t(words.why) : keep ? keepWhy || ask.why : ask.why;
  const lines = (threads ?? NO_THREADS)[ask.ask] ?? [];
  const now = saying && saying.askId === ask.id ? saying : null;
  return (
    <li className="lm-dc-q" data-kind={ask.kind ?? "scope"}>
      <div className="lm-dc-q__head">
        <h3 className="lm-dc-q__ask" dir="auto">
          {question}
        </h3>
        {resolved !== undefined ? (
          <button type="button" className="lm-link" aria-expanded={true} onClick={() => onReopen(false)}>
            {t("decision.fold")}
          </button>
        ) : null}
      </div>
      {why ? (
        <p className="lm-dc-q__why" dir="auto">
          {why}
        </p>
      ) : null}
      <div className="lm-dc-opts" role="group" aria-label={question}>
        {ask.options.map((option, n) => (
          <Option key={option.id} spaceId={spaceId} ask={ask} option={option} first={n === 0} chosen={resolved === option.id} disabled={disabled} onPick={() => onPick(ask, option)} />
        ))}
      </div>
      {lines.length || now ? (
        <ul className="lm-dc-q__thread" aria-label={t("decision.thread")}>
          {lines.map((line, n) => (
            <Exchange key={n} said={line.said} reply={line.reply} />
          ))}
          {now ? <Exchange said={now.said} reply={now.reply} live={now.running} problem={now.problem} /> : null}
        </ul>
      ) : null}
      {keep ? null : <Say question={question} disabled={disabled || !!running || !!now?.running} onSay={(text) => onSay(ask, text)} />}
    </li>
  );
}

/** An option's words: a keep option's are said in the reader's language. */
function labelOf(ask: ShapeAsk, option: ShapeOption): string {
  const words = keepWords(ask)?.options[option.id];
  return words ? t(words.label) : option.label;
}

function Option({ spaceId, ask, option, first, chosen, disabled, onPick }: { spaceId: string; ask: ShapeAsk; option: ShapeOption; first: boolean; chosen: boolean; disabled: boolean; onPick: () => void }) {
  const words = keepWords(ask)?.options[option.id];
  const note = words ? (words.note ? t(words.note) : undefined) : option.note;
  // her suggestion is the offer's life, first of the plain closing question
  const suggested = ask.kind === "keep" && ask.id === "keep" && first;
  const cost = option.cost !== undefined && option.currency ? figure(option.cost, option.currency) : "";
  return (
    <button type="button" className="lm-dc-opt" data-approach={option.approach} data-picture={option.picture ? "" : undefined} aria-pressed={chosen} disabled={disabled} onClick={onPick}>
      {option.picture ? <Picture spaceId={spaceId} picture={option.picture} /> : null}
      <span className="lm-dc-opt__label" dir="auto">
        {labelOf(ask, option)}
      </span>
      {note ? (
        <span className="lm-dc-opt__note" dir="auto">
          {note}
        </span>
      ) : null}
      {option.approach || cost || suggested ? (
        <span className="lm-dc-opt__meta">
          {option.approach ? <span className="lm-dc-opt__tag">{t(APPROACH[option.approach])}</span> : null}
          {suggested ? <span className="lm-dc-opt__tag">{t("decision.keep.suggested")}</span> : null}
          {cost ? (
            <span className="lm-dc-opt__cost" title={t("decision.cost.title")}>
              {t("decision.cost", { cost })}
            </span>
          ) : null}
        </span>
      ) : null}
    </button>
  );
}

/** A picture an option shows, drawn from the daemon's bytes, and where it came from. */
function Picture({ spaceId, picture }: { spaceId: string; picture: PictureRef }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const id = picture.src.split("/").pop() ?? "";
    if (!id || typeof URL.createObjectURL !== "function") return;
    const ctl = new AbortController();
    let made: string | null = null;
    api.spacePicture(spaceId, id, ctl.signal).then(
      (blob) => {
        made = URL.createObjectURL(blob);
        setUrl(made);
      },
      () => {
        if (!ctl.signal.aborted) setFailed(true);
      },
    );
    return () => {
      ctl.abort();
      if (made) URL.revokeObjectURL(made);
    };
  }, [spaceId, picture.src]);
  const from = picture.origin === "generated" ? t("decision.picture.generated") : hostOf(picture.site);
  return (
    <span className="lm-dc-pic" data-state={url ? "ready" : failed ? "error" : "loading"}>
      {url ? <img src={url} alt={picture.alt} /> : <span className="lm-dc-pic__wait">{failed ? t("decision.picture.failed") : t("decision.picture.loading")}</span>}
      <span className="lm-dc-pic__from">{from}</span>
    </span>
  );
}

function hostOf(site: string | undefined): string {
  if (!site) return "";
  try {
    return new URL(site).host;
  } catch {
    return site;
  }
}

function Exchange({ said, reply, live, problem }: { said: string; reply: string; live?: boolean; problem?: string }) {
  return (
    <>
      <li className="lm-dc-q__line" data-who="you" dir="auto">
        {said}
      </li>
      <li className="lm-dc-q__line" data-who="her" dir="auto" aria-live={live ? "polite" : undefined} aria-busy={live && !reply ? true : undefined}>
        {problem ? <span className="lm-dc-q__problem" role="alert">{problem}</span> : reply || (live ? t("decision.say.wait") : "")}
      </li>
    </>
  );
}

function Say({ question, disabled, onSay }: { question: string; disabled: boolean; onSay: (text: string) => void }) {
  const [text, setText] = useState("");
  const send = () => {
    const words = text.trim();
    if (!words || disabled) return;
    onSay(words);
    setText("");
  };
  return (
    <form
      className="lm-dc-say"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <input className="lm-dc-say__in" value={text} dir="auto" placeholder={t("decision.say.placeholder")} aria-label={t("decision.say.label", { ask: question })} disabled={disabled} onChange={(e) => setText(e.target.value)} />
      <button type="submit" className="lm-btn" disabled={disabled || !text.trim()}>
        {t("decision.say.send")}
      </button>
    </form>
  );
}
