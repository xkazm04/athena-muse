// Settings (ADR 0197): one line to say what should change, and the control itself for an answer. Under it what matters
// now, and everything there is by name. `#settings/<item>` opens the part an item is in.

import { type CSSProperties, memo, type MutableRefObject, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useHer } from "../../her/store";
import { Material } from "../../her/Material";
import { Seat } from "../../her/Seat";
import { t, useLocale } from "../../locale/t";
import type { StageProps } from "../../shell/types";
import { runTurn } from "../../shell/turn";
import { before, dayWords, useSettings } from "./controls";
import { find, indexOf } from "./find";
import { type Change, useLately } from "./lately";
import { Everything } from "./Everything";
import { type Control, needing, unusual } from "./model";
import { Part } from "./Part";
import { type Deep, groupName, Live, OneThing, Rows, topicName, Unread, useChange, useDeep, useSettingsPage, Usual, useWindowSize } from "./parts";
import { standSmall } from "./place";
import "./ask.css";

/** The line, as a share of the window's height: over the page, over it in a low window, and under the name of what was opened. */
const LINE = { page: 0.335, low: 0.295, deep: 0.2 };
/** Her place along the line, away from where the words begin. */
const HER_X = { page: 0.84, deep: 0.88 };
/** So much matters now, and so many answers stand beside the best. */
const NOW_MAX = 3;
const BESIDE_MAX = 3;
/** So many of the same part stand under the answer, live; fewer in a low window. */
const NEAR_MAX = { high: 6, low: 4 };

export function Ask({ step }: StageProps) {
  useSettingsPage();
  const s = useSettings();
  const lately = useLately(s.controls);
  const deep = useDeep(step, s);
  const { w, h, low } = useWindowSize();
  const mirror = useLocale() === "ar";
  const there = useHer((x) => x.seen === "home");
  const question = useRef(""); // kept for the way back from a part; the letters draw the page alone

  const over = deep.at.id ?? deep.at.group;
  const kind = over ? "deep" : "page";
  const place = useMemo(() => standSmall(w, h, kind === "page" && low ? LINE.low : LINE[kind], mirror ? 1 - HER_X[kind] : HER_X[kind]), [w, h, low, kind, mirror]);
  const one = s.controls.find((c) => c.id === deep.at.id);
  // back from a part the page comes by itself; the first time the entrance of the page brings it (motion/arrive.ts)
  const back = useRef(false);
  useEffect(() => {
    if (over) back.current = true;
  }, [over]);

  return (
    <div className="lm-set" data-there={there || undefined} data-deep={over ? "" : undefined} data-low={low || undefined} style={{ "--ly": `${place.ly}px` } as CSSProperties}>
      <Seat id="home" stand={place.stand} />
      <Material />
      <i className="lm-set-line" aria-hidden="true" />
      {one ? (
        <OneThing c={one} deep={deep} items={s.items} />
      ) : deep.at.group ? (
        <Part group={deep.at.group} controls={s.controls} items={s.items} lately={lately} deep={deep} />
      ) : (
        <Page s={s} lately={lately} deep={deep} kept={question} back={back.current} />
      )}
    </div>
  );
}

const Page = memo(function Page({ s, lately, deep, kept, back }: { s: ReturnType<typeof useSettings>; lately: readonly Change[]; deep: Deep; kept: MutableRefObject<string>; back: boolean }) {
  const { controls } = s;
  const [question, setQuestion] = useState(kept.current);
  const ask = (q: string) => setQuestion((kept.current = q));
  const field = useRef<HTMLInputElement>(null);
  const answer = useRef<HTMLDivElement>(null);
  const index = useMemo(() => indexOf(controls, (c) => groupName(c.group)), [controls]);
  const words = useDeferredValue(question.trim());
  const hits = useMemo(() => find(words, index).map((x) => x.control), [words, index]);
  // one letter that names nothing is the beginning of a word: what stood there stays until the next
  const asked = hits.length || [...words].length > 1 ? words : "";
  const [picked, pick] = useState<string | null>(null);
  useEffect(() => pick(null), [asked]);
  useEffect(() => field.current?.focus({ preventScroll: true }), []);

  const best = hits.find((c) => c.id === picked) ?? hits[0];
  // what stands in the same part, what fits too before the rest; what fits elsewhere is named beside
  const { low } = useWindowSize();
  const part = best ? controls.filter((c) => c !== best && c.group === best.group && c.topic === best.topic) : [];
  const near = [...hits.filter((c) => part.includes(c)), ...part.filter((c) => !hits.includes(c))].slice(0, low ? NEAR_MAX.low : NEAR_MAX.high);
  const beside = hits.filter((c) => c !== best && !near.includes(c));
  const needs = needing(controls);
  const send = () => void runTurn(t("settings.ask.send", { text: question.trim() }));
  const move = (by: number) => {
    if (hits.length) pick(hits[(hits.indexOf(best!) + by + hits.length) % hits.length]!.id);
  };

  const state = s.reading ? t("settings.readingAll") : deep.unknown ? t("settings.unnamed", { name: deep.unknown }) : needs.length ? t("settings.ask.need", { n: needs.length }) : t("settings.ask.calm", { n: controls.length });
  return (
    <div className="lm-set-ask" data-asking={asked ? "" : undefined} data-back={back || undefined}>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          if (best) answer.current?.querySelector<HTMLElement>("[role=radio][aria-checked=true], button, input, select, textarea")?.focus();
          else if (asked) send();
        }}
      >
        <p aria-live="polite">{asked ? (hits.length ? t("settings.ask.found", { n: hits.length }) : t("settings.ask.nothing")) : state}</p>
        <input
          ref={field}
          type="text"
          autoComplete="off"
          spellCheck={false}
          aria-label={t("settings.ask")}
          placeholder={t("settings.ask")}
          value={question}
          onChange={(e) => ask(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && question) ask("");
            else if (e.key === "ArrowDown") move(1);
            else if (e.key === "ArrowUp") move(-1);
            else return;
            e.preventDefault();
            e.stopPropagation();
          }}
        />
        {question ? (
          <button
            type="button"
            onClick={() => {
              ask("");
              field.current?.focus();
            }}
          >
            {t("settings.ask.clear")}
          </button>
        ) : null}
      </form>

      <div className="lm-set-ask__under">
        {!asked ? (
          <>
            <p className="lm-set-say">
              {(["eg1", "eg2", "eg3"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    ask(t(`settings.ask.${k}`));
                    field.current?.focus();
                  }}
                >
                  {t(`settings.ask.${k}`)}
                </button>
              ))}
            </p>
            <Unread problems={s.problems} />
            <Now controls={controls} lately={lately} deep={deep} />
          </>
        ) : best ? (
          <div className="lm-set-found">
            <div key={best.id} className="lm-set-best" ref={answer} data-ref={best.title}>
              <h2 dir="auto">{best.title}</h2>
              <p>{best.needs?.why ?? best.hint ?? groupName(best.group)}</p>
              <Live c={best} wide />
              <Usual c={best} />
            </div>
            <div className="lm-set-also">
              {beside.length ? (
                <>
                  <h3>{t("settings.ask.also")}</h3>
                  <ul>
                    {beside.slice(0, BESIDE_MAX).map((c) => (
                      <li key={c.id}>
                        <button type="button" onClick={() => pick(c.id)}>
                          <b dir="auto">{c.title}</b>
                          {c.value ? <span dir="auto">{c.value}</span> : null}
                        </button>
                      </li>
                    ))}
                  </ul>
                  {beside.length > BESIDE_MAX ? <p>{t("settings.ask.rest", { n: beside.length - BESIDE_MAX })}</p> : null}
                </>
              ) : null}
              <button type="button" className="lm-set-her" onClick={send}>
                {t("settings.ask.her.instead")}
              </button>
            </div>
            {near.length ? (
              <section key={`${best.group}.${best.topic}`} className="lm-set-near" aria-label={topicName(best.group, best.topic)}>
                <h3>
                  {topicName(best.group, best.topic)}
                  {part.length > near.length ? (
                    <button type="button" onClick={(e) => deep.open({ group: best.group, topic: best.topic }, e.currentTarget)}>
                      {t("settings.ask.near", { n: part.length + 1 })}
                    </button>
                  ) : null}
                </h3>
                <Rows controls={near} onOpen={deep.show} />
              </section>
            ) : null}
          </div>
        ) : (
          <div className="lm-set-none">
            <div className="lm-set-best">
              <h2>{t("settings.ask.her.may")}</h2>
              <p>{t("settings.ask.her.why")}</p>
            </div>
            <button type="button" className="lm-set-do" onClick={send}>
              {t("settings.ask.her")}
            </button>
          </div>
        )}
        <Everything controls={controls} lit={hits.length ? hits : null} deep={deep} />
      </div>
    </div>
  );
});

/** What is missing, what changed lately, what is not as she comes: the first few, each with what can be done. */
const Now = memo(function Now({ controls, lately, deep }: { controls: readonly Control[]; lately: readonly Change[]; deep: Deep }) {
  const changed = lately.flatMap((x) => {
    const c = controls.find((y) => y.id === x.id);
    return c && !c.needs ? [{ c, x }] : [];
  });
  const all = [
    ...needing(controls).map((c) => ({ c, x: undefined as Change | undefined })),
    ...changed,
    ...unusual(controls)
      .filter((c) => !changed.some((y) => y.c === c))
      .map((c) => ({ c, x: undefined })),
  ].slice(0, NOW_MAX);
  if (!all.length) return null;
  return (
    <ul className="lm-set-now">
      {all.map(({ c, x }) => (
        <NowOne key={c.id} c={c} change={x} deep={deep} />
      ))}
    </ul>
  );
});

function NowOne({ c, change, deep }: { c: Control; change?: Change; deep: Deep }) {
  const { run, busy, refused } = useChange();
  const was = change ? before(c, change.from) : null;
  const kind = c.needs ? c.needs.standing : change ? "changed" : "unusual";
  const why = c.needs ? c.needs.why : change ? (was ? t("settings.changed.from", { day: dayWords(change.at), from: was.words }) : t("settings.changed", { day: dayWords(change.at) })) : t("settings.usual", { value: c.usual ?? "" });
  return (
    <li data-kind={kind} data-ref={c.title}>
      <small>{t(`settings.kind.${kind}`)}</small>
      <button type="button" onClick={(e) => deep.open({ id: c.id }, e.currentTarget)}>
        <b dir="auto">{c.title}</b>
        {c.value ? <span dir="auto">{c.value}</span> : null}
      </button>
      <p role={refused ? "alert" : undefined}>
        {refused ?? why}{" "}
        {was || (!c.needs && c.reset) ? (
          <button type="button" disabled={busy} onClick={() => void run(was ? was.undo : c.reset!)}>
            {t("settings.reset")}
          </button>
        ) : null}
      </p>
    </li>
  );
}
