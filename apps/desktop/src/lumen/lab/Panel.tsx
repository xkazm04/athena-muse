// The conversation beside the canvas (ADR 0101): what the person last did and what it changed, with "Take it
// back", and under it one question with everything needed to decide it. An answer goes with one click on its
// option. What stands above a question is there before the question is and stays until the person moves on, so
// nothing is pushed around while they read. It wears the decision panel's own rules (needs/decision.css).

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { LAB_WORDS_MAX, type Lab, type LabAsk, type LabDoingWhat, type LabOption, type LabRound } from "../../lib/contract";
import { ConsultButton } from "../consult/ConsultButton";
import { latest, useConsult } from "../consult/store";
import { PickedBy, Proposed, Verdict } from "../consult/Voices";
import type { PictureLoader } from "../needs/Decision";
import { useWholeEnd } from "../needs/wholeEnd";
import { useMain } from "../../main/store";
import { t } from "../locale/t";
import { giveWay, staysWhole, type Opened } from "./gives";
import { asksOf, drawing } from "./model";
import { Offer, type OfferProps } from "./Offer";
import { Picture } from "./Picture";
import { leftNames } from "./offers";
import { useAside, wasRead } from "./mind/settled";
import { answer, askOf, leaveOwn, openTools, putAway, redo, say, stepBack, think, type Told, undo, useLab, write } from "./store";
import { Behind, BEHIND, HerTurn, PageButton, Tell } from "./HerTurn";
import { useAttention } from "./views/attention";
import { BACK } from "./views/names.words";
import { didWords, doingWords, heldWords, lookedWords, namesOf, offWords, putWords, roundWords, shortened, stepName, troubleWords } from "./words";
import { Said } from "./Foot";
import { Wait } from "./Wait";
import "../needs/decision.css";

/** After her words came above a question, or another question in its place, a click this soon was meant for what
 *  stood there before. */
const SETTLES_MS = 400;

/** What the panel shows whole or not at all where it runs past its foot. */
const PARTS = ".lm-lab-turn > *, .lm-lab-turn li, .lm-offer, .lm-lab-now, .lm-lab-swap, .lm-dc-q__head, .lm-lab-why, .lm-dc-opts > *, .lm-lab-off, .lm-lab-ways";
/** Over her turn the line of what the person did is no end to stop at: her words, longer than the room, would be cut away whole. */
const WHOLE = `.lm-lab-told, ${PARTS}`;

export interface LabPanelProps {
  onClose: () => void;
  /** The option pointed at, here or on the page of the pictures; null while none is. */
  over: string | null;
  onOver: (option: string | null, focused?: boolean) => void;
  /** The decisions a part of what she would change means, while it is pointed at. */
  onOffer: OfferProps["onOffer"];
  /** Opens the page where the pictures of a question about looks stand large. */
  onLooks?: () => void;
  /** Opens the page she writes when the person asks for it. */
  onPage?: () => void;
  picture?: PictureLoader;
}

const NOWHERE = () => undefined;

export function LabPanel({ onClose, over, onOver, onOffer, onLooks, onPage = NOWHERE, picture }: LabPanelProps): ReactNode {
  const lab = useLab((s) => s.lab);
  const shown = useLab((s) => s.ask);
  const told = useLab((s) => s.told);
  const swapped = useLab((s) => s.swapped);
  const behind = useLab((s) => s.behind);
  const refused = useLab((s) => s.refused);
  const own = useLab((s) => s.own);
  const talks = useLab((s) => s.talks);
  const waiting = useLab((s) => s.turn);
  // words from the other box are on their way: what she said before is answered by them
  const elsewhere = useLab((s) => !!s.saying && !s.saying.tells);
  const turn = talks && !elsewhere ? waiting : null;
  const ref = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const question = useRef<HTMLHeadingElement>(null);
  const ask = lab ? askOf(lab, shown) : null;
  // what the person asked to see whole, until they move on
  const [more, setMore] = useState<{ of: Opened; at: string } | null>(null);
  const at = `${told?.round.id}:${shown}`;
  const opened = more?.at === at ? more.of : undefined;
  const others = useConsult((s) => [latest(s)?.id, ...(latest(s)?.said.map((x) => x.state) ?? []), s.problem].join());
  const onMore = (of: Opened) => setMore(opened === of ? null : { of, at });
  // measured again with everything that changes its height
  const now = useLab((s) => [s.lab?.rev, s.ask, s.told?.round.id, s.found?.id, s.refused, s.swapped, s.behind.length, !!s.saying, s.unsaid?.why, s.own?.open, Math.ceil((s.own?.text.length ?? 0) / 24), s.resting, s.lab?.doing.map((d) => d.id).join(), s.lab?.trouble?.reason, s.lab?.held?.reason, s.lab?.offer?.parts.map((p) => p.id).join(), s.offered?.at, s.turn?.id, !!s.put, Math.ceil(s.tell.length / 24), opened].join("|")) + others;
  // under her turn the question may scroll: nothing above it is made shorter for it, so nothing one reads moves
  useWholeEnd(body, now, turn ? PARTS : WHOLE, turn ? staysWhole : giveWay);

  // after a move made in the panel the keyboard goes on from the question that stands there now, never on one
  // of its answers: a key still held would pick it
  const round = told?.round.id;
  const answering = useLab((s) => s.told?.round.source === "offer" && !!s.offered);
  const was = useRef(round);
  // where the focus last stood: a button that went with the move leaves it nowhere
  const inside = useRef(false);
  useEffect(() => {
    const on = (e: FocusEvent) => (inside.current = !!ref.current?.contains(e.target as Node));
    document.addEventListener("focusin", on);
    return () => document.removeEventListener("focusin", on);
  }, []);
  useLayoutEffect(() => {
    if (was.current === round) return;
    was.current = round;
    if (body.current) body.current.scrollTop = 0;
    const on = document.activeElement;
    // whoever told her something goes on in the same box
    if (on instanceof HTMLTextAreaElement && on.closest(".lm-lab-tell")) return;
    if (inside.current && (!on || on === document.body || ref.current?.contains(on))) {
      // while parts of an offer wait it goes on with the next of them, in the list's own scroll
      const part = answering ? ref.current?.querySelector<HTMLElement>("[data-offer-next]") : null;
      (part ?? question.current ?? ref.current)?.focus({ preventScroll: true });
      part?.scrollIntoView?.({ block: "nearest" });
    }
  }, [round, answering]);
  // another question took the place of the one that had it
  useLayoutEffect(() => {
    if (body.current) body.current.scrollTop = 0;
    if (inside.current && document.activeElement === document.body) (question.current ?? ref.current)?.focus({ preventScroll: true });
  }, [shown]);

  // and so it does when the person leaves their own words for the answers
  const writes = !!ask && !!own?.open && own.ask === ask.id;
  const wrote = useRef(writes);
  useLayoutEffect(() => {
    if (wrote.current && !writes && inside.current && document.activeElement === document.body) question.current?.focus({ preventScroll: true });
    wrote.current = writes;
  }, [writes]);

  // an option that went leaves nothing underlined, and neither does a part that was answered
  const offers = useLab((s) => s.lab?.offer);
  useEffect(() => onOffer(null), [offers, onOffer]);
  useEffect(() => onOver(null), [shown, onOver]);

  if (!lab) return null;
  // the question they were at before one of their own steps brought another to the front
  const waits = behind.map((id) => askOf(lab, id)).find(Boolean);
  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    onClose();
  };
  return (
    <section ref={ref} className="lm-dc lm-lab-panel" data-place="dock" data-asks={ask ? "" : undefined} aria-label={t("lab.panel")} tabIndex={-1} onKeyDown={onKey}>
      <header className="lm-dc__head">
        <h2 className="lm-dc__title">{t("lab.panel")}</h2>
        <PageButton lab={lab} onPage={onPage} />
        <button type="button" className="lm-dc__small" title={t("lab.panel.small.title")} aria-label={t("decision.small")} onClick={onClose}>
          <span aria-hidden="true">–</span>
        </button>
      </header>
      <div ref={body} className="lm-dc__body" data-turn={turn ? "" : undefined} data-opened={opened}>
        <Last lab={lab} opened={opened === "told"} onMore={() => onMore("told")} turn={turn} />
        {turn ? <HerTurn turn={turn} /> : null}
        {turn ? null : <Offer lab={lab} onOffer={onOffer} />}
        <Reading />
        {refused ? (
          <p className="lm-dc__problem lm-lab-now" role="alert" dir="auto">
            {refused}
          </p>
        ) : null}
        {swapped ? <p className="lm-lab-swap">{t(ask ? "lab.swapped" : "lab.swapped.none")}</p> : null}
        {ask && !swapped && waits && waits.id !== ask.id ? <p className="lm-lab-swap">{BACK.waits(shortened(waits.ask))}</p> : null}
        {ask ? <Question key={ask.id} lab={lab} ask={ask} heading={question} opened={opened === "ask"} onMore={() => onMore("ask")} over={over} onOver={onOver} onLooks={onLooks} picture={picture} /> : <Now lab={lab} />}
        {/* it comes after her words, so it stands after them and moves nothing */}
        {turn ? <Offer lab={lab} onOffer={onOffer} /> : null}
      </div>
      {ask && writes ? <OwnWords key={ask.id} ask={ask} /> : turn ? <Tell turn={turn} /> : null}
      {talks ? <Behind lab={lab} asks={!!turn && !!ask} onPage={onPage} /> : null}
    </section>
  );
}

/** Shows whole what gave way for the answers, and shortens it again; there only while something did (gives.ts). */
function More({ of, opened, onMore }: { of: Opened; opened: boolean; onMore: () => void }) {
  return (
    <button type="button" className="lm-link" data-more-of={of} aria-expanded={opened} title={t(of === "told" ? "lab.told.more.title" : "lab.ask.more.title")} hidden onClick={onMore}>
      {t(opened ? "lab.told.less" : "lab.told.more")}
    </button>
  );
}

// ---------- what the person last did ----------

/** The round told of: the one just made, or, on opening a lab, the last one that can be taken back. */
function useLast(lab: Lab): { round: LabRound; before?: Lab; back?: LabRound } | null {
  const told = useLab((s) => s.told);
  const last = lab.last;
  if (told && told.round.n >= (last?.n ?? 0)) return { ...told, back: backOf(told, lab) };
  return last ? { round: last } : null;
}

/** The round a step back took away, or a step forward gave back. */
const backOf = (told: Told, lab?: Lab): LabRound | undefined => (told.round.source === "undo" ? told.before.last : told.round.source === "again" ? lab?.last : undefined);

/** What came of something the person had asked her to look up; it goes with their words when those are taken back. */
function Found({ lab, round }: { lab: Lab; round: LabRound }) {
  const what = round.changed.length ? roundWords(lab, round) : "";
  return (
    <>
      <p className="lm-lab-told__did" dir="auto">
        {lookedWords(round)}
      </p>
      <p className="lm-lab-told__reply" dir="auto">
        {round.reply}
      </p>
      {what ? (
        <p className="lm-lab-told__what" dir="auto">
          {what}
        </p>
      ) : null}
    </>
  );
}

function Last({ lab, opened, onMore, turn }: { lab: Lab; opened: boolean; onMore: () => void; /** Her turn, where it stands by itself under this. */ turn: LabRound | null }) {
  const found = useLab((s) => s.found);
  const said = useLast(lab);
  const offered = useLab((s) => s.offered);
  if (!said) return null;
  const { round, before, back } = said;
  // what was left is named: a number alone would send them looking for it
  const left = round.source === "offer" && before ? leftNames(offered, before) : [];
  const did = left.length ? [round.took ? t("lab.told.took", { n: round.took }) : "", t("lab.says.left", { names: namesOf(left) })].filter(Boolean).join(" ") : didWords(lab, round, back, before);
  const undone = round.source === "undo";
  // a question put away, or an idea refused, changes nothing, and that is what was wanted
  const quiet = !round.changed.length && (round.source !== "words" || !!round.reply) && !round.answer && !round.ended?.length;
  const what = quiet ? "" : roundWords(lab, round, before);
  // her sentence stands over the parts it is about
  const reply = round.reply === lab.offer?.reply || round.id === turn?.id ? "" : round.reply;
  return (
    <section className="lm-lab-told" aria-label={t("lab.told")}>
      <div className="lm-lab-told__line">
        <p className="lm-lab-told__did" title={did} dir="auto">
          {did}
        </p>
        <More of="told" opened={opened} onMore={onMore} />
        {undone ? <Redo lab={lab} round={round} /> : <TakeBack lab={lab} />}
      </div>
      {undone ? <TakeBack lab={lab} more /> : null}
      {reply && !found ? (
        <p className="lm-lab-told__reply" dir="auto">
          {reply}
        </p>
      ) : null}
      {what ? (
        <p className="lm-lab-told__what" dir="auto">
          {what}
        </p>
      ) : null}
      {round.overtook?.length ? <p className="lm-lab-told__what">{t("lab.offer.overtook", { names: namesOf(round.overtook) })}</p> : null}
      {round.dropped ? <p className="lm-lab-told__what">{t("lab.dropped", { n: round.dropped })}</p> : null}
      {found ? <Found lab={lab} round={found} /> : null}
    </section>
  );
}

/** "Take it back", while there is something to take back. What was done before this sitting is asked about first. */
function TakeBack({ lab, more }: { lab: Lab; more?: boolean }) {
  const busy = useLab((s) => s.move);
  const older = useLab((s) => s.older);
  const { last } = lab;
  if (!last) return null;
  if (older === last.n)
    return (
      <span className="lm-lab-back__asks" role="alertdialog" aria-label={BACK.older(stepName(lab, last))}>
        <span>{BACK.older(stepName(lab, last))}</span>
        <button type="button" className="lm-link" autoFocus onClick={() => useLab.setState({ older: null })}>
          {t("lab.back.no")}
        </button>
        <button
          type="button"
          className="lm-link"
          aria-disabled={busy ? true : undefined}
          onClick={() => {
            useLab.setState({ older: null });
            void undo();
          }}
        >
          {t("lab.back.yes")}
        </button>
      </span>
    );
  return (
    <button type="button" className="lm-link lm-lab-back" aria-disabled={busy ? true : undefined} title={didWords(lab, last)} onClick={stepBack}>
      {busy?.kind === "undo" ? t("lab.undoing") : more ? BACK.too(stepName(lab, last)) : t("lab.undo")}
    </button>
  );
}

/** Right after a step back, and only until something else comes: what it took away can stand again. */
function Redo({ lab, round }: { lab: Lab; round: LabRound }) {
  const busy = useLab((s) => s.move);
  if (lab.rounds !== round.n) return null;
  return (
    <button type="button" className="lm-link lm-lab-back" aria-disabled={busy ? true : undefined} onClick={() => void redo()}>
      {t("lab.back.again")}
    </button>
  );
}

// ---------- the person's own words, being read or not taken ----------

function Reading() {
  const saying = useLab((s) => s.saying);
  const unsaid = useLab((s) => s.unsaid);
  const shown = useLab((s) => s.ask);
  const talks = useLab((s) => s.talks);
  // words for the question on show stand in its own box, and so does what becomes of them
  if ((saying ?? unsaid)?.tells || ((saying ?? unsaid)?.ask && (saying ?? unsaid)?.ask === shown)) return null;
  if (saying)
    return (
      <div className="lm-lab-now" data-live="">
        <p className="lm-lab-now__said" title={saying.text} dir="auto">
          {t("lab.told.words", { said: saying.text })}
        </p>
        <Wait words={t(talks ? "lab.doing.answer" : "lab.doing.words")} since={saying.since} />
        {unsaid ? (
          <p className="lm-dc__problem" role="alert" dir="auto">
            {unsaid.why}
          </p>
        ) : null}
      </div>
    );
  if (!unsaid) return null;
  return (
    <div className="lm-lab-now" role="alert">
      <p className="lm-lab-now__said" title={unsaid.text} dir="auto">
        {t("lab.told.words", { said: unsaid.text })}
      </p>
      <p className="lm-dc__problem" dir="auto">
        {unsaid.why}
      </p>
    </div>
  );
}

/** No question stands ready: what she is on, why nothing comes, or how it goes on. */
export function Now({ lab }: { lab: Lab }) {
  const resting = useLab((s) => s.resting);
  const saying = useLab((s) => s.saying);
  const talks = useLab((s) => s.talks);
  const turn = useLab((s) => s.turn);
  if (talks) return turn ? null : <Due lab={lab} />;
  const doing = lab.doing.find((d) => d.what === "asks") ?? lab.doing.find((d) => d.what !== "words" || !saying);
  // one Stop ends all of it
  if (doing) return <Wait words={doingWords(lab, doing)} since={doing.since} end={!saying} />;
  if (saying) return null;
  if (lab.trouble)
    return (
      <div className="lm-lab-now" role="alert">
        <p className="lm-dc__problem" dir="auto">
          {troubleWords(lab.trouble)}
        </p>
        <Again label={t("decision.retry")} />
      </div>
    );
  if (lab.held)
    return (
      <div className="lm-lab-now">
        <p className="lm-dc__wait" dir="auto">
          {heldWords(lab.held)}
        </p>
        <Limits />
      </div>
    );
  return (
    <div className="lm-lab-now">
      <p className="lm-dc__wait">{t(resting ? "lab.rests" : "lab.idle")}</p>
      <Again label={t("lab.goon")} />
    </div>
  );
}

/** She talks, and the person has answered: she writes, or it is said why she does not. What else she is on stands under it. */
function Due({ lab }: { lab: Lab }) {
  const resting = useLab((s) => s.resting);
  const saying = useLab((s) => s.saying);
  const writes = lab.doing.find((d) => d.what === "asks");
  if (saying) return null;
  if (writes) return <Wait words={doingWords(lab, writes, true)} since={writes.since} />;
  if (lab.trouble && !BEHIND.has(lab.trouble.what))
    return (
      <div className="lm-lab-now" role="alert">
        <p className="lm-dc__problem" dir="auto">
          {troubleWords(lab.trouble)}
        </p>
        <Again label={t("decision.retry")} />
      </div>
    );
  if (lab.held)
    return (
      <div className="lm-lab-now">
        <p className="lm-dc__wait" dir="auto">
          {heldWords(lab.held)}
        </p>
        <Limits />
      </div>
    );
  if (lab.doing.length) return null;
  return (
    <div className="lm-lab-now">
      <p className="lm-dc__wait">{t(resting ? "lab.rests" : "lab.idle.turn")}</p>
      <Again label={t("lab.goon.turn")} />
    </div>
  );
}

function Again({ label, quiet }: { label: string; quiet?: boolean }) {
  return (
    <button type="button" className={quiet ? "lm-link" : "lm-btn"} onClick={() => void think()}>
      {label}
    </button>
  );
}

/** Where a budget or a plan's limit is changed. */
function Limits() {
  return (
    <button type="button" className="lm-link" onClick={() => useMain.getState().navigate({ view: "settings", item: "spend" })}>
      {t("lab.settings")}
    </button>
  );
}

// ---------- one question ----------

interface QuestionProps {
  lab: Lab;
  ask: LabAsk;
  heading: React.RefObject<HTMLHeadingElement>;
  opened: boolean;
  onMore: () => void;
  over: string | null;
  onOver: LabPanelProps["onOver"];
  onLooks?: () => void;
  picture?: PictureLoader;
}

function Question({ lab, ask, heading, opened, onMore, over, onOver, onLooks, picture }: QuestionProps) {
  const move = useLab((s) => s.move);
  const saying = useLab((s) => s.saying);
  const own = useLab((s) => s.own?.ask === ask.id && s.own.open);
  // only on the canvas, where the question has a place
  const where = useAttention((s) => s.where);
  const picked = move?.kind === "answer" && move.ask === ask.id ? (move.option ?? null) : null;
  const waits = !!move || saying?.ask === ask.id;
  const about = asksOf(lab.space_id, ask.id);
  const answers = useRef<HTMLDivElement>(null);
  useAside(answers);
  const looks = ask.kind === "look" && !lab.tools.pictures.on && !ask.options.some((o) => o.picture);
  return (
    <section className="lm-dc-q" data-kind={ask.kind} aria-label={ask.ask}>
      <div className="lm-dc-q__head">
        <h3 ref={heading} className="lm-dc-q__ask" tabIndex={-1} dir="auto">
          {ask.ask}
        </h3>
        {where ? (
          <button type="button" className="lm-link lm-say-where" onClick={where}>
            {t("lab.says.where")}
          </button>
        ) : null}
      </div>
      <Verdict />
      <div className="lm-lab-why">
        {ask.why ? (
          <p className="lm-dc-q__why" dir="auto">
            {ask.why}
          </p>
        ) : null}
        <More of="ask" opened={opened} onMore={onMore} />
      </div>
      <div ref={answers} className="lm-dc-opts" role="group" aria-label={ask.ask}>
        {ask.options.map((o) => (
          <Option key={o.id} lab={lab} ask={ask} option={o} picked={picked === o.id} waits={waits} over={over === o.id} onOver={onOver} onLooks={onLooks} picture={picture} />
        ))}
      </div>
      {looks ? (
        <p className="lm-lab-off">
          <span dir="auto">{offWords("pictures", lab.tools.pictures)}</span>{" "}
          <button type="button" className="lm-link" onClick={openTools}>
            {t("lab.settings")}
          </button>
        </p>
      ) : null}
      <div className="lm-lab-ways">
        {own ? null : (
          <>
            <button type="button" className="lm-link" disabled={waits} onClick={() => write(ask.id)}>
              {t("decision.say.open")}
            </button>
            <button type="button" className="lm-link" disabled={waits} onClick={() => void putAway(ask)}>
              {t("lab.later")}
            </button>
          </>
        )}
        <ConsultButton surface="lab" about={about} apart />
      </div>
    </section>
  );
}

interface OptionProps {
  lab: Lab;
  ask: LabAsk;
  option: LabOption;
  picked: boolean;
  waits: boolean;
  over: boolean;
  onOver: LabPanelProps["onOver"];
  onLooks?: () => void;
  picture?: PictureLoader;
}

/** One answer: what it gives and what it costs, and her reason where it is the one she would take. */
function Option({ lab, ask, option, picked, waits, over, onOver, onLooks, picture }: OptionProps) {
  const advised = ask.advise === option.id;
  const drawn = option.picture && picture;
  // its place is kept while it is drawn; one that could not be drawn has none
  const waiting = !option.picture && drawing(lab, option);
  const point = () => onOver(option.id);
  const leave = () => onOver(null);
  const one = (
    <button
      type="button"
      className="lm-dc-opt lm-lab-opt"
      data-advised={advised ? "" : undefined}
      data-picture={drawn || waiting ? "" : undefined}
      data-over={over ? "" : undefined}
      aria-pressed={picked || undefined}
      aria-disabled={waits ? true : undefined}
      onClick={(e) => choose(e, ask, option)}
      onPointerEnter={point}
      onPointerMove={point}
      onPointerLeave={leave}
      onFocus={() => onOver(option.id, true)}
      onBlur={leave}
    >
      {drawn ? (
        <Picture className="lm-lab-opt__picture" picture={option.picture!} load={picture} said />
      ) : waiting ? (
        <span className="lm-lab-opt__picture" data-waits="">
          {t("lab.picture.wait")}
        </span>
      ) : null}
      <span className="lm-dc-opt__text">
        <PickedBy option={option.id} />
        <span className="lm-dc-opt__label" dir="auto">
          {option.label}
        </span>
        <span className="lm-dc-opt__note" dir="auto">
          {option.says}
        </span>
        {option.opens ? <span className="lm-lab-opt__opens">{t("lab.opens")}</span> : null}
        {advised ? (
          <span className="lm-lab-opt__why">
            <b>{t("lab.advice")}</b>{" "}
            {ask.because ? <span dir="auto">{ask.because}</span> : null}
          </span>
        ) : null}
      </span>
    </button>
  );
  if (!drawn || !onLooks) return one;
  // over its picture lies the way to all of them, large: another act than the answer around it
  return (
    <div className="lm-lab-pictured">
      {one}
      <button type="button" className="lm-lab-see" title={t("lab.looks.open")} aria-label={t("lab.looks.open.of", { name: option.label })} onClick={onLooks} onPointerEnter={point} onPointerLeave={leave} />
    </div>
  );
}

/** Answers with an option, unless the click was not meant for it: the second half of a double click is no answer
 *  to the question that came under it, and neither is a click that was on its way while something moved there, or one
 *  of a hand that has lain still since the question came. */
export function choose(e: MouseEvent, ask: LabAsk, option: LabOption): void {
  const { found, came, since, move, saying } = useLab.getState();
  if (e.detail > 1 || move || saying?.ask === ask.id || (e.detail && (Date.now() - Math.max(found?.came ?? 0, came) < SETTLES_MS || !wasRead(since)))) return;
  void answer(ask, option);
}

/** The person's own answer. It stands under the question, which scrolls where both have no room: the words,
 *  what becomes of them and why they were not taken are in sight however long the question is. */
function OwnWords({ ask }: { ask: LabAsk }) {
  const own = useLab((s) => s.own);
  const move = useLab((s) => s.move);
  const saying = useLab((s) => s.saying);
  const unsaid = useLab((s) => s.unsaid);
  const text = own?.text ?? "";
  const mine = saying?.ask === ask.id;
  const note = useId();
  const over = text.trim().length - LAB_WORDS_MAX;
  const why = over > 0 ? t("lab.write.long", { n: over, most: LAB_WORDS_MAX }) : unsaid?.ask === ask.id ? unsaid.why : "";
  const waits = !!move || mine;
  const send = () => {
    const words = text.trim();
    if (words && !waits && over <= 0) void say(words, [], ask.id);
  };
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => ref.current?.focus({ preventScroll: true }), [unsaid]);
  // as high as what is written in it, up to the sheet's own limit
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.blockSize = "auto";
    el.style.blockSize = `${el.scrollHeight + 2}px`;
  }, [text]);
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      leaveOwn();
    }
  };
  return (
    <form
      className="lm-lab-own"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      {why ? (
        <p className="lm-dc__problem" role="alert" dir="auto">
          {why}
        </p>
      ) : null}
      {own?.from ? <Proposed id={note} from={own.from} /> : null}
      <textarea
        ref={ref}
        aria-describedby={own?.from ? note : undefined}
        className="lm-dc-say__in lm-lab-own__in"
        rows={2}
        dir={text ? "auto" : undefined}
        value={text}
        placeholder={t("lab.own.hint")}
        aria-label={t("lab.own.label", { ask: ask.ask })}
        readOnly={waits}
        onChange={(e) => write(ask.id, e.target.value)}
        onKeyDown={onKey}
      />
      {mine ? (
        <Wait words={t("lab.doing.words")} since={saying.since} />
      ) : (
        <div className="lm-lab-ways">
          <button type="submit" className="lm-btn" disabled={waits || !text.trim()}>
            {t("decision.say.send")}
          </button>
          <button type="button" className="lm-link" disabled={waits} onClick={leaveOwn}>
            {t("lab.own.leave")}
          </button>
        </div>
      )}
    </form>
  );
}

// ---------- the panel made small ----------

/** What waits behind the pill, in a few words. */
export function LabPill({ onOpen }: { onOpen: () => void }) {
  const lab = useLab((s) => s.lab);
  const shown = useLab((s) => s.ask);
  const unsaid = useLab((s) => s.unsaid);
  const saying = useLab((s) => s.saying);
  const talks = useLab((s) => s.talks);
  const turn = useLab((s) => (s.talks ? s.turn : null));
  if (!lab) return null;
  const ask = askOf(lab, shown);
  const words = unsaid ? "lab.pill.unsaid" : saying ? (talks ? "lab.pill.writing" : "lab.pill.reading") : lab.offer ? "lab.pill.offer" : ask ? "lab.pill.ask" : turn?.wants?.length ? "lab.pill.turn" : lab.trouble ? "lab.pill.trouble" : lab.doing.length ? "lab.pill.doing" : "lab.pill";
  return (
    <button type="button" className="lm-dc-pill" data-open={ask || unsaid || lab.offer || turn?.wants?.length ? "" : undefined} title={ask && !unsaid && !lab.offer ? ask.ask : t("lab.pill.title")} onClick={onOpen}>
      <span className="lm-dc-pill__dot" aria-hidden="true" />
      {t(words)}
    </button>
  );
}

/** The start of the line under the canvas. With the panel small it tells the round just made, with the same
 *  way back; else what she is on, why she prepares nothing, or what did not work, when the panel does not. */
export function LabNote({ panel, drawn }: { panel: boolean; drawn: boolean }): ReactNode {
  const lab = useLab((s) => s.lab);
  const told = useLab((s) => s.told);
  const found = useLab((s) => s.found);
  const refused = useLab((s) => s.refused);
  const ask = useLab((s) => s.ask !== null);
  const older = useLab((s) => s.older);
  const talks = useLab((s) => s.talks);
  const put = useLab((s) => s.put);
  // a beginning, and a panel without a question, say all of it themselves
  if (!lab || !drawn || (panel && !ask)) return null;
  if (!panel && refused)
    return (
      <span className="lm-lab-note" role="alert">
        <Said text={refused} />
      </span>
    );
  const behind = (what: LabDoingWhat) => talks && BEHIND.has(what);
  // what their words bring to the map is said here while the panel is small
  const maps = talks && !panel ? lab.doing.find((d) => d.what === "map") : undefined;
  if (!panel && told && !(lab.trouble && behind(lab.trouble.what)))
    return (
      <span className="lm-lab-note">
        <Said text={maps ? doingWords(lab, maps) : (put && putWords(lab, put.round, put.before)) || (found?.reply ?? didWords(lab, told.round, backOf(told, lab), told.before))} />
        {told.round.source === "undo" ? <Redo lab={lab} round={told.round} /> : null}
        <TakeBack lab={lab} more={told.round.source === "undo"} />
      </span>
    );
  // asked by the key, with nothing done yet: the step it means is named here
  if (!panel && older !== null && lab.last)
    return (
      <span className="lm-lab-note">
        <TakeBack lab={lab} />
      </span>
    );
  // the panel tells whose words she is reading
  const doing = lab.doing.find((d) => !(panel && (d.what === "words" || behind(d.what))));
  if (doing) return <Said text={doingWords(lab, doing, talks && !ask)} />;
  if (lab.held)
    return (
      <span className="lm-lab-note">
        <Said text={heldWords(lab.held)} />
        <Limits />
      </span>
    );
  if (lab.trouble && !(panel && behind(lab.trouble.what)))
    return (
      <span className="lm-lab-note">
        <Said text={troubleWords(lab.trouble)} />
        <Again label={t("decision.retry")} quiet />
      </span>
    );
  return null;
}
