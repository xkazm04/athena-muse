// What is typed under a page: told, wished or asked, and her answer. It takes the words from the question box
// (`useAskHandler`), as the lab does, and puts the two buttons beside it: at once, or shown first (shell/Way.tsx).
// Her answer stands over the box until the next thing is done: with one Undo, with what she advises ready to press, or
// with what she would change, part by part.

import { useCallback, useEffect, useMemo, useRef, useState, type FC, type ReactNode } from "react";
import * as api from "../../lib/api";
import type { ChangeWay, PageCarried, PageLetter, PageOffer, PagePart, PageProposal, PageSaid, PageView } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { andList, comma } from "../locale/format";
import { refusal, said } from "../locale/said";
import { t, type MessageKey } from "../locale/t";
import { useAskBeside, useAskHandler } from "../shell/api";
import { setDraft } from "../shell/drafts";
import { Icon } from "../shell/parts";
import { WayButtons } from "../shell/Way";
import type { PointedRef } from "../shell/types";
import { useCarrying } from "./carrying";
import { herWords, partWords } from "./hers";

export interface SayProps {
  space: string;
  view: PageView;
  onView: (view: PageView) => void;
  /** What they pointed at before they typed: "kind:key", or the key of a figure or a list. */
  about?: string[];
  /** The page changed with her answer, or with what she carried on. `beside`: what she says of it, to stand by itself. */
  onChanged: (what: PageSaid | PageCarried, beside?: string) => void;
  /** One press on what she advised, by the person's own hand. Rejects with why it was not kept. */
  onTake: (offer: PageOffer, sure: boolean) => Promise<unknown>;
  onUndo: (line: number) => void;
  /** The line of what the person entered last: what stands here has had its time, and the entry is carried on. */
  entered?: number;
  /** What changed stands elsewhere on the page than what is shown: goes there. */
  away?: () => void;
  /** The line that was taken back last. */
  undone?: number;
}

const SAYS: Record<ChangeWay, MessageKey> = { do: "say.way.do.says", ask: "say.way.ask.says" };
/** So long a plain "it is done" stands. */
const STANDS_MS = 20_000;

/** What stands over the box. */
type Now =
  | { what: "reads" }
  | { what: "why"; words: string }
  | { what: "said"; words: string; line?: number; page?: number; offers: PageOffer[]; asks?: PageOffer; letter?: PageLetter };
/** Words that came back into the box already, so that one who emptied it is not given them again. */
const came = new Set<string>();

export const Say: FC<SayProps> = ({ space, view, onView, about = [], onChanged, onTake, onUndo, away, entered, undone }) => {
  const [now, setNow] = useState<Now | null>(null);
  const [busy, setBusy] = useState(false);
  const reads = useRef(false), last = useRef(view);
  last.current = view;
  const mode = view.change_mode ?? "do", waits = view.proposal;

  const setMode = useCallback((to: ChangeWay) => {
    const was = last.current;
    onView({ ...was, change_mode: to }); // the button is pressed at once
    void api.changePageMode(space, to).then(onView, (e: unknown) => (onView(was), setNow({ what: "why", words: refusal(e, t("say.refused")) })));
  }, [space, onView]);
  const beside = useMemo(() => <WayButtons way={mode} onWay={setMode} name="say.way" says={SAYS} told="athena.page.way.told" />, [mode, setMode]);
  useAskBeside(beside);

  /** What waits for a yes comes with an answer, or goes with it. */
  const wait = (proposal: PageProposal | undefined) => {
    const next = { ...last.current };
    delete next.proposal;
    onView(proposal ? { ...next, proposal } : next);
  };
  const carrying = useCarrying(space, view.carry_ms, (what) => {
    if (what.proposal) wait(what.proposal);
    if (!what.change) return;
    const words = what.say ?? t("frame.own.done");
    // while she reads the next words this is no answer to them: it stands beside
    if (reads.current) return onChanged(what, words);
    onChanged(what);
    setNow({ what: "said", words, line: what.change, offers: [] });
  });
  useEffect(() => {
    if (!entered) return;
    setNow((was) => (was?.what === "reads" ? was : null));
    carrying.entered(entered);
  }, [entered, carrying]);
  useEffect(() => {
    if (undone) carrying.undone(undone);
  }, [undone, carrying]);
  useAskHandler(async (words, refs: PointedRef[]) => {
    if (!words) return "back";
    if (reads.current) return "back"; // one at a time: this one waits in the box
    reads.current = true;
    carrying.reading(true);
    setNow({ what: "reads" });
    let gone = false;
    try {
      const told = await api.sayOnPage(space, words, [...new Set([...about, ...refs.flatMap((r) => r.id ?? [])])]);
      if (told.proposal) wait(told.proposal);
      gone = !!(told.change || told.page);
      if (gone) onChanged(told);
      // what the page keeps may be new with these words, down to the currency
      const { own } = told.stands.length && gone ? await api.spacePage(space).catch(() => last.current) : last.current;
      // what waits for a yes stands with its parts, and says itself that nothing changed yet
      const laid = !!told.proposal && !gone;
      setNow(laid && !told.offers.length ? null : { what: "said", words: laid ? "" : herWords(own, told), line: told.change, page: told.page, offers: told.offers, letter: told.letter });
      // the same words go to her conversation; what the page cannot do stands in the box again
      return told.what === "elsewhere" ? false : told.what === "not_done" ? "back" : true;
    } catch (e) {
      setNow({ what: "why", words: refusal(e, t("say.refused")) });
      return "back";
    } finally {
      reads.current = false;
      carrying.reading(false, gone);
    }
  }, t("say.hint"));

  // the page itself is tried first, and shown as soon as it opens; its Undo takes what was told with it too
  const page = now?.what === "said" ? now.page : undefined, there = !!page && (view.version?.n ?? 0) >= page;
  const tries = !!page && !there && view.run?.step !== "failed" && view.run?.step !== "stopped";
  // it waits while something on the page looks half done; the one who asked for it may bring it up at once
  const ready = tries && (view.run?.ready ?? 0) >= page ? view.run?.ready : undefined;
  const show = async (n: number) => {
    try {
      onView(await api.usePageVersion(space, n));
    } catch (e) {
      setNow({ what: "why", words: refusal(e, t("say.refused")) });
    }
  };
  // what she said of the page and the page does not show, once she is through with it
  const absent = there && view.run?.step === "done" ? view.run.absent : undefined, untrue = absent?.length ? t("say.absent", { what: andList(absent) }) : "";
  const line = now?.what !== "said" ? undefined : there ? (view.run?.line ?? now.line) : now.line;
  const { back } = view;
  useEffect(() => {
    if (!back || came.has(back.id)) return;
    came.add(back.id);
    setDraft(space, (cur) => cur || back.words);
    setNow({ what: "why", words: said(back.why, back.why_code) ?? back.why });
  }, [back, space]);
  useEffect(() => {
    if (now?.what !== "said" || now.offers.length || now.asks || tries) return;
    const gone = setTimeout(() => setNow(null), Math.max(STANDS_MS, now.words.length * 90));
    return () => clearTimeout(gone);
  }, [now, tries]);

  const answer = async (take: string[], leave: string[]) => {
    if (!waits || busy) return;
    setBusy(true);
    try {
      const told = await api.answerPageProposal(space, { id: waits.id, take, leave });
      wait(told.proposal);
      if (told.change || told.page) {
        onChanged(told);
        setNow({ what: "said", words: told.change || !told.page ? t("say.taken") : "", line: told.change, page: told.page, offers: [] });
      } else setNow(null);
    } catch (e) {
      setNow({ what: "why", words: refusal(e, t("say.refused")) });
      if (e instanceof DaemonError && e.status === 409) wait(undefined);
    } finally {
      setBusy(false);
    }
  };
  const take = async (offer: PageOffer, sure = false) => {
    if (now?.what !== "said" || busy) return;
    setBusy(true);
    try {
      await onTake(offer, sure);
      setNow({ ...now, offers: now.offers.filter((o) => o !== offer), asks: undefined });
    } catch (e) {
      // what keeps somebody safe is asked about once more
      const careful = e instanceof DaemonError && e.code?.code === "own.act.sure";
      setNow(careful ? { ...now, words: refusal(e, t("say.refused")), asks: offer } : { what: "why", words: refusal(e, t("say.refused")) });
    } finally {
      setBusy(false);
    }
  };

  if (!now && !waits) return null;
  return (
    <section className="lm-onpage" aria-label={t("say.name")}>
      {now ? (
        <div className="lm-say__now">
          <p role="status" dir="auto" data-what={now.what}>
            {now.what === "reads" ? t("say.reads") : [now.words, ready ? t("say.ready") : tries ? t("say.tries") : "", untrue].filter(Boolean).join(" ")}
          </p>
          {ready ? <button type="button" className="lm-btn" onClick={() => void show(ready)}>{t("say.show")}</button> : null}
          {away && line ? <button type="button" className="lm-link" onClick={away}>{t("say.away")}</button> : null}
          {line ? (
            <button type="button" className="lm-link" onClick={() => (setNow(null), onUndo(line))}>{t("frame.own.undo")}</button>
          ) : null}
          {now.what === "reads" ? null : (
            <button type="button" className="lm-x" aria-label={t("frame.close")} onClick={() => setNow(null)}>{Icon.x}</button>
          )}
        </div>
      ) : null}
      {now?.what === "said" && now.letter ? <Letter letter={now.letter} /> : null}
      {now?.what === "said" && now.asks ? (
        <div className="lm-say__offers">
          <button type="button" className="lm-btn" disabled={busy} onClick={() => void take(now.asks!, true)}>{t("say.sure")}</button>
          <button type="button" className="lm-btn" onClick={() => setNow({ ...now, asks: undefined, words: t("say.as_it_was") })}>{t("say.not_sure")}</button>
        </div>
      ) : now?.what === "said" && now.offers.length ? (
        <div className="lm-say__offers" role="group" aria-label={t("say.offers")}>
          {now.offers.map((o, i) => (
            <button key={i} type="button" className="lm-btn" disabled={busy} dir="auto" onClick={() => void take(o)}>{o.label}</button>
          ))}
        </div>
      ) : null}
      {waits ? <Waits proposal={waits} busy={busy} onAnswer={answer} /> : null}
    </section>
  );
};

/** What was asked for to be sent: the person copies it. A gap says what is missing, and stays a gap in the copy. */
function Letter({ letter }: { letter: PageLetter }): ReactNode {
  const [copied, setCopied] = useState<MessageKey | null>(null), parts = letter.words.split(/\[\[(.+?)\]\]/), gaps = parts.filter((_, i) => i % 2);
  const copy = () => void navigator.clipboard.writeText(parts.map((x, i) => (i % 2 ? "____" : x)).join("")).then(() => setCopied("say.letter.copied"), () => setCopied("say.letter.not_copied"));
  return (
    <div className="lm-say__letter" role="group" aria-label={t("say.letter", { to: letter.to })}>
      <p dir="auto" tabIndex={0}>{parts.map((x, i) => (i % 2 ? <mark key={i}>____ ({x})</mark> : x))}</p>
      {gaps.length ? <small role="note">{t("say.letter.gaps", { what: andList([...new Set(gaps)]) })}</small> : null}
      <button type="button" className="lm-btn" onClick={copy}>{t(copied ?? "say.letter.copy")}</button>
    </div>
  );
}

const SIGN: Record<PagePart["does"], { word: MessageKey; d: string }> = {
  new: { word: "lab.offer.new", d: "M12 5v14M5 12h14" },
  change: { word: "lab.offer.changed", d: "M5 19l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L9 18l-4 1Z" },
  out: { word: "lab.offer.out", d: "M5 12h14" },
  stand: { word: "say.part.stand", d: "M4 6h16M4 12h16M4 18h10" },
  page: { word: "say.part.page", d: "M4 5h16v14H4ZM4 9h16" },
};

/** What she would change: nothing of it stands on the page until it is taken. */
function Waits({ proposal, busy, onAnswer }: { proposal: PageProposal; busy: boolean; onAnswer: (take: string[], leave: string[]) => Promise<void> }): ReactNode {
  const { parts, say } = proposal, every = parts.map((p) => p.id), own = (p: PagePart) => p.name || t(SIGN[p.does].word);
  return (
    <div className="lm-offer" role="group" aria-label={t("say.waits")}>
      <p className="lm-say__waits" role="status">
        <b>{t("say.waits")}</b> <span dir="auto">{say}</span>
      </p>
      <ul className="lm-offer__parts" role="list" data-many={parts.length > 4 ? "" : undefined}>
        {parts.map((p) => {
          const also = parts.filter((x) => p.needs?.includes(x.id)).map(own).join(comma());
          return (
            <li key={p.id} className="lm-offer__part" data-does={p.does}>
              <span className="lm-offer__sign" title={t(SIGN[p.does].word)}>
                <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={SIGN[p.does].d} /></svg>
                {p.name ? <span className="lm-lab-sr">{t(SIGN[p.does].word) + comma()}</span> : null}
              </span>
              <span className="lm-offer__words">
                <b className="lm-offer__name" dir="auto">{own(p)}</b>
                {p.fields?.map((f, i) => (
                  <span key={i} className="lm-offer__says">
                    <span dir="auto">{f.label}</span>{": "}
                    {f.before !== undefined ? <><del dir="auto">{partWords(f, f.before)}</del>{" "}</> : null}
                    <span dir="auto" data-now={f.before !== undefined ? "" : undefined}>{partWords(f, f.after)}</span>
                    {f.draft ? <small> {t("say.draft")}</small> : null}
                  </span>
                ))}
                {p.lines?.map((l, i) => <span key={i} className="lm-offer__says" dir="auto">{l}</span>)}
                {also ? <span className="lm-offer__with">{t("lab.offer.with", { names: also })}</span> : null}
              </span>
              <span className="lm-offer__do">
                <button type="button" className="lm-offer__take" aria-label={t("lab.offer.take.of", { name: own(p) })} disabled={busy} onClick={() => void onAnswer([p.id], [])}>{t("lab.offer.take")}</button>
                <button type="button" className="lm-offer__leave" aria-label={t("lab.offer.leave.of", { name: own(p) })} disabled={busy} onClick={() => void onAnswer([], [p.id])}>{t("lab.offer.leave")}</button>
              </span>
            </li>
          );
        })}
      </ul>
      {parts.length > 1 ? (
        <div className="lm-offer__all">
          <button type="button" className="lm-link" disabled={busy} onClick={() => void onAnswer(every, [])}>{t("lab.offer.take.all", { n: parts.length })}</button>
          <button type="button" className="lm-link" disabled={busy} onClick={() => void onAnswer([], every)}>{t("lab.offer.leave.all")}</button>
        </div>
      ) : null}
    </div>
  );
}
