// The decision panel (COMPOSITION.md 2, 3; ADR NEXT-m, docs/features/needs.md): where a need's questions are
// asked and decided. It holds the conversation: her words first, then her questions, one at a time, each
// its own thread (its options in a list: a picture where the choice is seen, its label, a note, the approach
// it stands for and its cost). A pick is kept, not sent: the person answers as many as they like, moving
// between them, and sends them together as one turn (ADR NEXT-n). The person may say something about one
// question in its thread, and her short reply may change its options. A resolved question folds to one line
// and can be reopened; keeping is the closing question, acted on at once. Beside a drawn page it stands as a
// column at the page's end, so nothing drawn is hidden; before anything is drawn it stands in the centre;
// with no question and nothing to draw it is only her answer, set as the page's own words. Made small, it
// is a pill in the page's head. It wears the page's character through the panel's tokens. The panel
// package owns this file.

import { createContext, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import * as api from "../../lib/api";
import type { OptionApproach, PictureRef, ShapeAsk, ShapeOption } from "../../lib/contract";
import { typingIn } from "../../ui/keys";
import { t, type MessageKey } from "../locale/t";
import { VoiceSlot } from "../shell/Voice";
import { figure } from "../use/format";
import { useWholeEnd } from "./wholeEnd";
import "./decision.css";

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

/** One answer picked and kept for sending. */
export interface Pick {
  ask: ShapeAsk;
  option: ShapeOption;
}

/** Where the panel stands: beside a drawn page, over a page not drawn yet, or as the page's answer alone. */
export type DecisionPlace = "dock" | "centre" | "answer";

export interface DecisionProps {
  /** The need it decides for. */
  spaceId: string;
  /** Her questions in her order, each its own thread; one with `resolved` is drawn folded. */
  asks: ShapeAsk[];
  /** Keeping, or her reply in one question's thread, is under way: picks and words wait. */
  disabled: boolean;
  /** Her answer is being written: words about a question wait; a send stops it and asks again (ADR NEXT-f). */
  running?: boolean;
  /** The person picked one option of the closing question: it carries its `life`, and is acted on at once. */
  onPick: (ask: ShapeAsk, option: ShapeOption) => void;
  /** The person sends the answers they picked, together, as one turn. */
  onSend: (picks: Pick[]) => void;
  /** The person's own words about one question, in its thread (POST /spaces/{id}/asks/{ask_id}/say). */
  onSay: (ask: ShapeAsk, text: string) => void;
  /** The panel is put aside; the page stays as it is. */
  onClose: () => void;
  /** Her words at the head of the conversation, as the page draws them (streaming, loading, stopped);
   *  none when they are the page's own (a draft she wrote). */
  words: ReactNode;
  /** Their first whole sentences, when her words are longer: shown while a question stands under them. */
  lead?: ReactNode;
  /** Her first sentence alone: above a question whose options would run past the foot, in place of the
   *  lead. */
  brief?: ReactNode;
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
  /** Where it stands (`DecisionPlace`); the centre when not said. */
  place?: DecisionPlace;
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

/** An open question: not resolved, and not the closing one. */
export const isOpenAsk = (a: ShapeAsk): boolean => a.resolved === undefined && a.kind !== "keep";

/** The picks still worth sending: of a question on the panel that is open or reopened, an option it still has. */
export function picksOf(asks: readonly ShapeAsk[], picked: Readonly<Record<string, string>>): Pick[] {
  const out: Pick[] = [];
  for (const ask of asks) {
    if (ask.kind === "keep") continue;
    const option = ask.options.find((o) => o.id === picked[ask.id]);
    if (option && option.id !== ask.resolved) out.push({ ask, option });
  }
  return out;
}

/** The steps the panel walks, in her order: each open question, the one reopened in its place, then the
 *  closing question while it stands unanswered. */
export function stepsOf(asks: readonly ShapeAsk[], reopened: string | null, keepDeclined: boolean): ShapeAsk[] {
  return asks.filter((a) => a.id === reopened || (a.kind === "keep" ? !keepDeclined : isOpenAsk(a)));
}

/** What the body holds that it shows whole or not at all, in its order: it ends on a whole option, so
 *  none stands half under the pager (UI night, critic: the next option sliced under the pager). */
const WHOLE = ".lm-dc__said, .lm-dc__done > *, .lm-dc-q__head, .lm-dc-q__why, .lm-dc-opts > *, .lm-dc-q__thread > *, .lm-dc-q__own, .lm-dc__foot";

/** Her words in the panel grew as they came: it fits its foot to a whole line again. */
export const WordsGrew = createContext<() => void>(() => undefined);

export function Decision(props: DecisionProps): ReactNode {
  const { asks, draft, words, foot, autoFocus, onClose, onSend, disabled, keepDeclined = false, place = "centre" } = props;
  const ref = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const sendRef = useRef<HTMLButtonElement>(null);
  const title = useId();
  const [reopened, setReopened] = useState<string | null>(null);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [at, setAt] = useState<string | null>(null);
  const fit = useWholeEnd(body, [at, reopened, picked, words, asks], WHOLE);
  const grew = useCallback(() => {
    fit();
    if (body.current) body.current.scrollTop = 0;
  }, [fit]);
  // the open question's options get the panel's height first: when they would run past its foot, her
  // words above it stand as their first sentence, whole, "Read all" under it (UI night, critic: the
  // sale's panel showed no option of its open question; the café's only the first). It never opens
  // scrolled: scrolled to the question, her words stood sliced under the header's rule (UI night, z- pass:
  // the dinners', the survey's and the job ad's panels); clamped to two lines, they ended in "…" (zz-)
  const [tight, setTight] = useState(false);
  useLayoutEffect(() => setTight(false), [at, asks, words]);
  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return;
    el.scrollTop = 0;
    const last = el.querySelector<HTMLElement>("section.lm-dc-q .lm-dc-opts > :last-child");
    if (tight || !last || !props.brief) return;
    if (last.getBoundingClientRect().bottom > el.getBoundingClientRect().top + el.clientHeight + 1) setTight(true);
  }, [at, asks, words, tight, props.brief]);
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
    if (place === "answer") return;
    const down = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !typingIn(e.target)) close.current();
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, [place]);
  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== "Escape" || place === "answer") return;
    e.stopPropagation();
    onClose();
  };
  const steps = useMemo(() => stepsOf(asks, reopened, keepDeclined), [asks, reopened, keepDeclined]);
  const picks = useMemo(() => picksOf(asks, picked), [asks, picked]);
  const folded = asks.filter((a) => !steps.includes(a) && (a.kind !== "keep" || keepDeclined));
  // the question in front: the one moved to, else the first not picked yet, else the first
  const current = steps.find((a) => a.id === at) ?? steps.find((a) => a.kind !== "keep" && picked[a.id] === undefined) ?? steps[0];
  const open = asks.filter(isOpenAsk).length;
  const scope = steps.filter((a) => a.kind !== "keep");

  // A pick is kept and the next question not answered yet comes forward; with none left, Send has the focus.
  const choose = (ask: ShapeAsk, option: ShapeOption) => {
    if (ask.kind === "keep") return props.onPick(ask, option);
    const next = { ...picked, [ask.id]: option.id };
    setPicked(next);
    const after = steps.slice(steps.indexOf(ask) + 1).concat(steps.slice(0, steps.indexOf(ask)));
    const ahead = after.find((a) => a.kind !== "keep" && next[a.id] === undefined);
    if (ahead) setAt(ahead.id);
    else requestAnimationFrame(() => sendRef.current?.focus());
  };
  const send = () => {
    if (!picks.length || disabled) return;
    onSend(picks);
    setPicked({});
    setReopened(null);
    setAt(null);
  };

  if (place === "answer") {
    // a plain ask: her answer is the page's own words, with no panel around it and nothing to decide
    return (
      <section ref={ref} className="lm-dc" data-place="answer" aria-label={t("decision.answer")} tabIndex={-1}>
        <span hidden>
          <VoiceSlot />
        </span>
        <div className="lm-dc__words">{words}</div>
      </section>
    );
  }

  return (
    <section ref={ref} className="lm-dc" data-place={place} role="dialog" aria-modal="false" aria-labelledby={title} tabIndex={-1} onKeyDown={onKey}>
      {/* her words stand in this panel: the floating reply rests here, unseen, rather than again in the dock */}
      <span hidden>
        <VoiceSlot />
      </span>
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
      <div ref={body} className="lm-dc__body">
        {words ? (
          <WordsGrew.Provider value={grew}>
            <Words lead={current ? (tight ? props.brief : props.lead) : undefined}>{words}</Words>
          </WordsGrew.Provider>
        ) : null}
        {folded.length ? (
          <ul className="lm-dc__done" aria-label={t("decision.done")}>
            {folded.map((ask) => (
              <Folded key={ask.id} ask={ask} keepDeclined={keepDeclined} onReopen={() => (setReopened(ask.id), setAt(ask.id))} />
            ))}
          </ul>
        ) : null}
        {current ? (
          <Question key={current.id} {...props} ask={current} reopened={reopened === current.id} picked={picked[current.id]} onChoose={choose} onFold={() => (setReopened(null), setAt(null))} />
        ) : null}
        {foot ? <div className="lm-dc__foot">{foot}</div> : null}
      </div>
      {scope.length ? (
        <footer className="lm-dc__send">
          {steps.length > 1 ? (
            <nav className="lm-dc-steps" aria-label={t("decision.questions")}>
              {steps.map((ask, n) => (
                <button
                  key={ask.id}
                  type="button"
                  className="lm-dc-step"
                  aria-current={ask === current ? "step" : undefined}
                  data-picked={picked[ask.id] !== undefined ? "" : undefined}
                  data-keep={ask.kind === "keep" ? "" : undefined}
                  data-done={ask.kind === "keep" && open === 0 ? "" : undefined}
                  title={keepWords(ask) ? t(keepWords(ask)!.ask) : ask.ask}
                  aria-label={ask.kind === "keep" ? t(keepWords(ask)?.ask ?? "decision.step.keep") : t("decision.step", { n: n + 1, ask: ask.ask })}
                  onClick={() => setAt(ask.id)}
                >
                  {/* the closing question is no question counted open: its step says what it is, not a
                      sixth number beside "5 questions open" (UI night, the wedding) */}
                  <span aria-hidden="true">{ask.kind === "keep" ? t("decision.step.keep") : n + 1}</span>
                </button>
              ))}
            </nav>
          ) : null}
          <span className="lm-dc__picked" role="status" data-quiet={steps.length > 1 ? "" : undefined}>
            {picks.length ? t("decision.picked", { n: picks.length, of: scope.length }) : t("decision.pick")}
          </span>
          <button ref={sendRef} type="button" className="lm-btn lm-btn--primary lm-dc__go" disabled={!picks.length || disabled} onClick={send}>
            {picks.length ? t("decision.send", { n: picks.length }) : t("decision.send.none")}
          </button>
        </footer>
      ) : null}
    </section>
  );
}

/** Her words in the docked panel while a question stands under them: their first whole sentences, and the
 *  rest on asking, so the question is in view without scrolling and nothing is cut mid-line (UI night: her
 *  words clamped at four lines mid-phrase). Short words show whole. */
function Words({ lead, children }: { lead: ReactNode | undefined; children: ReactNode }) {
  const [whole, setWhole] = useState(false);
  return (
    <div className="lm-dc__said">
      <div className="lm-dc__words">{lead && !whole ? lead : children}</div>
      {lead ? (
        <button type="button" className="lm-link lm-dc__whole" aria-expanded={whole} onClick={() => setWhole(!whole)}>
          {whole ? t("decision.words.less") : t("decision.words.all")}
        </button>
      ) : null}
    </div>
  );
}

/** The panel made small: a pill in the page's head that opens it again. */
export function DecisionPill({ asks, onOpen, autoFocus, draft }: { asks: ShapeAsk[]; onOpen: () => void; autoFocus?: boolean; draft?: boolean }): ReactNode {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);
  const open = asks.filter(isOpenAsk).length;
  return (
    <button ref={ref} type="button" className="lm-dc-pill" data-open={open ? "" : undefined} title={t("decision.pill.title")} onClick={onOpen}>
      <span className="lm-dc-pill__dot" aria-hidden="true" />
      {open ? t("decision.pill.open", { n: open }) : draft ? t("decision.pill.draft") : t("decision.pill")}
    </button>
  );
}

/** A resolved question, folded to one line: what was asked and what was picked; it opens again. */
function Folded({ ask, keepDeclined, onReopen }: { ask: ShapeAsk; keepDeclined: boolean; onReopen: () => void }) {
  const words = keepWords(ask);
  const resolved = ask.kind === "keep" ? (keepDeclined ? ask.options.find((o) => o.life === "none")?.id : undefined) : ask.resolved;
  const picked = ask.options.find((o) => o.id === resolved);
  return (
    <li className="lm-dc-q" data-folded="">
      <button type="button" className="lm-dc-q__fold" aria-expanded={false} title={t("decision.reopen")} onClick={onReopen}>
        <span className="lm-dc-q__asked" dir="auto">
          {words ? t(words.ask) : ask.ask}
        </span>
        <b className="lm-dc-q__picked" dir="auto">
          {picked ? labelOf(ask, picked) : t("decision.answered")}
        </b>
      </button>
    </li>
  );
}

type QuestionProps = DecisionProps & { ask: ShapeAsk; reopened: boolean; picked: string | undefined; onChoose: (ask: ShapeAsk, option: ShapeOption) => void; onFold: () => void };

function Question({ ask, reopened, picked, onChoose, onFold, disabled, running, onSay, threads, saying, spaceId, keepWhy }: QuestionProps) {
  const keep = ask.kind === "keep";
  const words = keepWords(ask);
  const question = words ? t(words.ask) : ask.ask;
  const chosen = picked ?? ask.resolved;
  const why = words?.why ? t(words.why) : keep ? keepWhy || ask.why : ask.why;
  const lines = (threads ?? NO_THREADS)[ask.ask] ?? [];
  const now = saying && saying.askId === ask.id ? saying : null;
  const [saySome, setSaySome] = useState(false);
  return (
    <section className="lm-dc-q" data-kind={ask.kind ?? "scope"} aria-label={question}>
      <div className="lm-dc-q__head">
        <h3 className="lm-dc-q__ask" dir="auto">
          {question}
        </h3>
        {reopened ? (
          <button type="button" className="lm-link" aria-expanded={true} onClick={onFold}>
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
          <Option key={option.id} spaceId={spaceId} ask={ask} option={option} first={n === 0} chosen={chosen === option.id} disabled={disabled} onPick={() => onChoose(ask, option)} />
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
      {keep ? null : saySome || now ? (
        <Say question={question} disabled={disabled || !!running || !!now?.running} onSay={(text) => onSay(ask, text)} />
      ) : (
        <button type="button" className="lm-link lm-dc-q__own" onClick={() => setSaySome(true)}>
          {t("decision.say.open")}
        </button>
      )}
    </section>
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
  const load = useCallback<PictureLoader>((picture, signal) => api.spacePicture(spaceId, picture.src.split("/").pop() ?? "", signal), [spaceId]);
  return (
    <button type="button" className="lm-dc-opt" data-approach={option.approach} data-picture={option.picture ? "" : undefined} aria-pressed={chosen} disabled={disabled} onClick={onPick}>
      {option.picture ? <OptionPicture load={load} picture={option.picture} /> : null}
      <i className="lm-dc-opt__mark" aria-hidden="true" />
      <span className="lm-dc-opt__text">
        <span className="lm-dc-opt__label" dir="auto">
          {labelOf(ask, option)}
        </span>
        {note ? (
          <span className="lm-dc-opt__note" dir="auto">
            {note}
          </span>
        ) : null}
      </span>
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

/** Reads a picture's bytes. */
export type PictureLoader = (picture: PictureRef, signal: AbortSignal) => Promise<Blob>;

/** A picture an option shows, drawn from the daemon's bytes, and where it came from. */
export function OptionPicture({ load, picture }: { load: PictureLoader; picture: PictureRef }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!picture.src || typeof URL.createObjectURL !== "function") return;
    const ctl = new AbortController();
    let made: string | null = null;
    load(picture, ctl.signal).then(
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
    // the picture is its address: a new object for the same one is not read again
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, picture.src]);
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
      <input className="lm-dc-say__in" autoFocus value={text} dir="auto" placeholder={t("decision.say.placeholder")} aria-label={t("decision.say.label", { ask: question })} disabled={disabled} onChange={(e) => setText(e.target.value)} />
      <button type="submit" className="lm-btn" disabled={disabled || !text.trim()}>
        {t("decision.say.send")}
      </button>
    </form>
  );
}
