// Her turn in the panel (ADR 0190): her words, under them what she needs to know, and at the panel's foot the one box in
// which the person tells all of it. Below that one line says what goes on behind her answer, in a place that is kept
// for it, so nothing they read or write moves when it changes.

import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { LAB_WORDS_MAX, type Lab, type LabDoingWhat, type LabRound } from "../../lib/contract";
import { t } from "../locale/t";
import { sendTold, tellHer, think, useLab, writePage } from "./store";
import { hasPage } from "./sheet";
import { herWords } from "./turn";
import { Wait } from "./Wait";
import { doingWords, heldWords, putWords, troubleWords } from "./words";

export function HerTurn({ turn }: { turn: LabRound }): ReactNode {
  const words = herWords(turn);
  const wants = turn.wants ?? [];
  const head = useId();
  return (
    <section className="lm-lab-turn" aria-label={t("lab.turn.hers")}>
      {words ? (
        <p className="lm-lab-turn__says" dir="auto">
          {words}
        </p>
      ) : null}
      {wants.length ? (
        <>
          <h3 id={head} className="lm-lab-turn__head">
            {t("lab.turn.wants")}
          </h3>
          <ul className="lm-lab-turn__wants" role="list" aria-labelledby={head}>
            {wants.map((want) => (
              <li key={want} dir="auto">
                {want}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}

/** Where the person answers her turn. What stands in it is kept until she has it. */
export function Tell({ turn }: { turn: LabRound }): ReactNode {
  const text = useLab((s) => s.tell);
  const move = useLab((s) => s.move);
  const saying = useLab((s) => s.saying);
  const unsaid = useLab((s) => s.unsaid);
  const over = text.trim().length - LAB_WORDS_MAX;
  const why = over > 0 ? t("lab.write.long", { n: over, most: LAB_WORDS_MAX }) : unsaid?.tells ? unsaid.why : "";
  const mine = !!saying?.tells;
  const ref = useRef<HTMLTextAreaElement>(null);
  // as high as what is written in it, up to the sheet's own limit. While they write it takes room from her words, and
  // what they answer is what she needs to know: that stays in sight, moved only when the box grew
  const tall = useRef(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.blockSize = "auto";
    const now = el.scrollHeight;
    el.style.blockSize = `${now + 2}px`;
    if (text && now > tall.current) el.closest(".lm-lab-panel")?.querySelector(".lm-lab-turn__wants")?.scrollIntoView?.({ block: "nearest" });
    tall.current = text ? now : 0;
  }, [text]);
  const send = () => {
    if (text.trim() && !saying && !move && over <= 0) void sendTold();
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    send();
  };
  return (
    <form
      className="lm-lab-own lm-lab-tell"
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
      <textarea
        ref={ref}
        className="lm-dc-say__in lm-lab-own__in"
        rows={2}
        dir={text ? "auto" : undefined}
        value={text}
        placeholder={t(turn.wants?.length ? "lab.turn.hint" : "lab.own.hint")}
        aria-label={t("lab.turn.label")}
        readOnly={mine}
        onChange={(e) => tellHer(e.target.value)}
        onKeyDown={onKey}
      />
      {mine ? (
        <Wait words={t("lab.doing.answer")} since={saying!.since} />
      ) : (
        <div className="lm-lab-ways">
          <button type="submit" className="lm-btn" disabled={!!move || !!saying || !text.trim()}>
            {t("decision.say.send")}
          </button>
          <span className="lm-lab-tell__keys" aria-hidden="true">
            {t("lab.turn.keys")}
          </span>
        </div>
      )}
    </form>
  );
}

/** The way to the page: to ask for it, or to the one there is. */
export function PageButton({ lab, onPage }: { lab: Lab; onPage: () => void }): ReactNode {
  const talks = useLab((s) => s.talks);
  const writes = useLab((s) => !!s.paging) || lab.doing.some((d) => d.what === "sheet");
  if (!hasPage(lab) || !(talks || lab.sheet || writes)) return null;
  return (
    <button
      type="button"
      className="lm-link lm-lab-paged"
      title={t(lab.sheet ? "lab.page.read.title" : "lab.page.write.title")}
      onClick={() => {
        // opened again it is the page that was kept, and nothing is asked of her
        if (!lab.sheet && !writes) void writePage();
        onPage();
      }}
    >
      {writes ? <i className="lm-lab-wait__dot" aria-hidden="true" /> : null}
      {t(writes ? "lab.page.coming" : lab.sheet ? "lab.page.read" : "lab.page.write")}
    </button>
  );
}

/** What goes on behind her answer and is said there whatever stands above. */
export const BEHIND: ReadonlySet<LabDoingWhat> = new Set(["map", "reach", "sheet", "beside"]);

/** To the question on show: the keyboard goes there too. */
export function toQuestion(): void {
  const ask = document.querySelector<HTMLElement>(".lm-lab-panel .lm-dc-q__ask");
  ask?.focus({ preventScroll: true });
  ask?.scrollIntoView?.({ block: "start" });
}

/** What goes on behind her answer: what did not work, what she is on, or what their words brought to the map. */
export function Behind({ lab, asks, onPage }: { lab: Lab; onPage: () => void; /** A question stands under her words. */ asks: boolean }): ReactNode {
  const put = useLab((s) => s.put);
  const turn = useLab((s) => s.turn);
  // her answer is said where it is waited for, and the page at its own button
  const doing = lab.doing.find((d) => d.what === "map") ?? lab.doing.find((d) => d.what !== "words" && d.what !== "sheet" && (turn || d.what !== "asks"));
  const again = () => {
    if (trouble?.what !== "sheet") return void think();
    void writePage();
    onPage();
  };
  const trouble = lab.trouble && (turn || BEHIND.has(lab.trouble.what)) ? lab.trouble : undefined;
  const says = doing ? "" : turn && lab.held ? heldWords(lab.held) : put ? putWords(lab, put.round, put.before) : "";
  // what has no room in the two lines is one press away: it never pushes at what stands above by itself
  const [whole, setWhole] = useState("");
  const [cut, setCut] = useState(false);
  const words = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const el = words.current;
    setCut(!!el && el.scrollHeight > el.clientHeight + 1);
  }, [says, whole]);
  return (
    <footer className="lm-lab-behind">
      {trouble ? (
        <p className="lm-lab-behind__said" role="alert" data-trouble="" dir="auto">
          {troubleWords(trouble)}
        </p>
      ) : (
        <p ref={words} className="lm-lab-behind__said" role="status" data-whole={says && whole === says ? "" : undefined} dir="auto">
          {doing ? (
            <>
              <i className="lm-lab-wait__dot" aria-hidden="true" />
              {doingWords(lab, doing, lab.last?.source === "offer")}
            </>
          ) : (
            says
          )}
        </p>
      )}
      <span className="lm-lab-behind__ways">
        {trouble ? (
          <button type="button" className="lm-link" onClick={again}>
            {t("decision.retry")}
          </button>
        ) : null}
        {/* it came later than her words and stands under them, where one may not see it */}
        {asks ? (
          <button type="button" className="lm-link" onClick={toQuestion}>
            {t("lab.pill.ask")}
          </button>
        ) : null}
        {!trouble && says && (cut || whole === says) ? (
          <button type="button" className="lm-link" aria-expanded={whole === says} onClick={() => setWhole(whole === says ? "" : says)}>
            {t(whole === says ? "lab.told.less" : "lab.told.more")}
          </button>
        ) : null}
      </span>
    </footer>
  );
}
