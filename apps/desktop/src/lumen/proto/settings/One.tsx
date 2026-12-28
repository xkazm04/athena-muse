// "Ask": one line to say what should change, and the control itself for an answer. Under it what matters now, and the
// whole of Settings as a map in which everything that fits is lit.

import { type CSSProperties, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useHer } from "../../her/store";
import { Seat } from "../../her/Seat";
import { t, useLocale } from "../../locale/t";
import type { StageProps } from "../../shell/types";
import { runTurn } from "../../shell/turn";
import { useSeated } from "../Switch";
import { before, dayWords, useSettings } from "./controls";
import { find, indexOf } from "./find";
import { type Change, useLately } from "./lately";
import { type Control, GROUPS, needing, shelvesOf, unusual } from "./model";
import { type Deep, groupLine, groupName, Live, OneThing, Rows, Shelves, topicName, Unread, useChange, useDeep, useSettingsPage, Usual, useWindowSize, Whole } from "./parts";
import { standSmall } from "./place";
import "./settings.css";

/** The line, as a share of the window's height: over the page, and under the name of what was opened. */
const LINE = { page: 0.335, deep: 0.2 };
/** In a low window what is under the line needs the room more than she does. */
const LOW = { h: 820, page: 0.295 };
/** Her place along the line, away from where the words begin. */
const HER_X = { page: 0.84, deep: 0.88 };
/** So much matters now, and so many answers stand beside the best. */
const NOW_MAX = 3;
const BESIDE_MAX = 3;
/** So many of the same part stand under the answer, live; fewer in a low window. */
const NEAR_MAX = { high: 6, low: 4 };

export default function One({ step }: StageProps) {
  useSeated();
  useSettingsPage();
  const s = useSettings();
  const lately = useLately(s.controls);
  const deep = useDeep(step, s);
  const { w, h } = useWindowSize();
  const mirror = useLocale() === "ar";
  const there = useHer((x) => x.seen === "home");
  const [question, setQuestion] = useState("");

  const over = deep.at.id ?? deep.at.group;
  const kind = over ? "deep" : "page";
  const place = useMemo(() => standSmall(w, h, kind === "page" && h <= LOW.h ? LOW.page : LINE[kind], mirror ? 1 - HER_X[kind] : HER_X[kind]), [w, h, kind, mirror]);
  const one = s.controls.find((c) => c.id === deep.at.id);

  return (
    <div className="lm-pp lm-pps" data-v="ask" data-there={there || undefined} data-deep={over ? "" : undefined} style={{ "--ly": `${place.ly}px` } as CSSProperties}>
      <Seat id="home" stand={place.stand} />
      <i className="lm-pps-line" aria-hidden="true" />
      {one ? (
        <OneThing c={one} deep={deep} />
      ) : deep.at.group ? (
        <Whole id={deep.at.group} title={groupName(deep.at.group)} sub={groupLine(deep.at.group, s.controls)} deep={deep}>
          <Shelves group={deep.at.group} controls={s.controls} lately={lately} onOpen={(c) => deep.open({ id: c.id })} />
        </Whole>
      ) : (
        <Page s={s} lately={lately} deep={deep} question={question} ask={setQuestion} />
      )}
    </div>
  );
}

function Page({ s, lately, deep, question, ask }: { s: ReturnType<typeof useSettings>; lately: readonly Change[]; deep: Deep; question: string; ask: (q: string) => void }) {
  const { controls } = s;
  const field = useRef<HTMLInputElement>(null);
  const answer = useRef<HTMLDivElement>(null);
  const index = useMemo(() => indexOf(controls, (c) => groupName(c.group)), [controls]);
  const asked = useDeferredValue(question.trim());
  const hits = useMemo(() => find(asked, index).map((x) => x.control), [asked, index]);
  const [picked, pick] = useState<string | null>(null);
  useEffect(() => pick(null), [asked]);
  useEffect(() => field.current?.focus({ preventScroll: true }), []);

  const best = hits.find((c) => c.id === picked) ?? hits[0];
  // what stands in the same part, what fits too before the rest; what fits elsewhere is named beside
  const { h } = useWindowSize();
  const part = best ? controls.filter((c) => c !== best && c.group === best.group && c.topic === best.topic) : [];
  const near = [...hits.filter((c) => part.includes(c)), ...part.filter((c) => !hits.includes(c))].slice(0, h <= LOW.h ? NEAR_MAX.low : NEAR_MAX.high);
  const beside = hits.filter((c) => c !== best && !near.includes(c));
  const needs = needing(controls);
  const send = () => void runTurn(t("pp.settings.ask.send", { text: question.trim() }));
  const move = (by: number) => {
    if (hits.length) pick(hits[(hits.indexOf(best!) + by + hits.length) % hits.length]!.id);
  };

  const state = s.reading ? t("pp.settings.reading") : deep.unknown ? t("pp.settings.none", { name: deep.unknown }) : needs.length ? t("pp.settings.ask.need", { n: needs.length }) : t("pp.settings.ask.calm", { n: controls.length });
  return (
    <div className="lm-pps-ask" data-asking={asked ? "" : undefined}>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          if (best) answer.current?.querySelector<HTMLElement>("[role=radio][aria-checked=true], button, input, select, textarea")?.focus();
          else if (question.trim()) send();
        }}
      >
        <p aria-live="polite">{asked ? (hits.length ? t("pp.settings.ask.found", { n: hits.length }) : t("pp.settings.ask.nothing")) : state}</p>
        <input
          ref={field}
          type="text"
          autoComplete="off"
          spellCheck={false}
          aria-label={t("pp.settings.ask")}
          placeholder={t("pp.settings.ask")}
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
            {t("pp.settings.ask.clear")}
          </button>
        ) : null}
      </form>

      <div className="lm-pps-ask__under">
        {!asked ? (
          <>
            <p className="lm-pps-say">
              {t("pp.settings.ask.lead")}
              {(["eg1", "eg2", "eg3"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    ask(t(`pp.settings.ask.${k}`));
                    field.current?.focus();
                  }}
                >
                  {t(`pp.settings.ask.${k}`)}
                </button>
              ))}
            </p>
            <Unread problems={s.problems} />
            <Now controls={controls} lately={lately} deep={deep} />
          </>
        ) : best ? (
          <div className="lm-pps-found">
            <div key={best.id} className="lm-pps-best" ref={answer}>
              <h2 dir="auto">{best.title}</h2>
              <p>{best.needs?.why ?? best.hint ?? groupName(best.group)}</p>
              <Live c={best} wide />
              <Usual c={best} />
            </div>
            <div className="lm-pps-also">
              {beside.length ? (
                <>
                  <h3>{t("pp.settings.ask.also")}</h3>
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
                  {beside.length > BESIDE_MAX ? <p>{t("pp.settings.ask.rest", { n: beside.length - BESIDE_MAX })}</p> : null}
                </>
              ) : null}
              <button type="button" className="lm-pps-her" onClick={send}>
                {t("pp.settings.ask.her.instead")}
              </button>
            </div>
            {near.length ? (
              <section key={`${best.group}.${best.topic}`} className="lm-pps-near" aria-label={topicName(best.group, best.topic)}>
                <h3>
                  {topicName(best.group, best.topic)}
                  {part.length > near.length ? (
                    <button type="button" onClick={(e) => deep.open({ group: best.group, topic: best.topic }, e.currentTarget)}>
                      {t("pp.settings.ask.near", { n: part.length + 1 })}
                    </button>
                  ) : null}
                </h3>
                <Rows controls={near} onOpen={(c) => deep.open({ id: c.id })} />
              </section>
            ) : null}
          </div>
        ) : (
          <div className="lm-pps-none">
            <div className="lm-pps-best">
              <h2>{t("pp.settings.ask.her.may")}</h2>
              <p>{t("pp.settings.ask.her.why")}</p>
            </div>
            <button type="button" className="lm-pps-do" onClick={send}>
              {t("pp.settings.ask.her")}
            </button>
          </div>
        )}
        <Everything controls={controls} lit={hits.length ? hits : null} deep={deep} />
      </div>
    </div>
  );
}

/** What is missing, what changed lately, what is not as she comes: the first few, each with what can be done. */
function Now({ controls, lately, deep }: { controls: readonly Control[]; lately: readonly Change[]; deep: Deep }) {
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
    <ul className="lm-pps-now">
      {all.map(({ c, x }) => (
        <NowOne key={c.id} c={c} change={x} deep={deep} />
      ))}
    </ul>
  );
}

function NowOne({ c, change, deep }: { c: Control; change?: Change; deep: Deep }) {
  const { run, busy, refused } = useChange();
  const was = change ? before(c, change.from) : null;
  const kind = c.needs ? c.needs.standing : change ? "changed" : "unusual";
  const why = c.needs ? c.needs.why : change ? (was ? t("pp.settings.changed.from", { day: dayWords(change.at), from: was.words }) : t("pp.settings.changed", { day: dayWords(change.at) })) : t("pp.settings.usual", { value: c.usual ?? "" });
  return (
    <li data-kind={kind}>
      <small>{t(`pp.settings.kind.${kind}`)}</small>
      <button type="button" onClick={(e) => deep.open({ id: c.id }, e.currentTarget)}>
        <b dir="auto">{c.title}</b>
        {c.value ? <span dir="auto">{c.value}</span> : null}
      </button>
      <p role={refused ? "alert" : undefined}>
        {refused ?? why}{" "}
        {was || (!c.needs && c.reset) ? (
          <button type="button" disabled={busy} onClick={() => void run(was ? was.undo : c.reset!)}>
            {t("pp.settings.reset")}
          </button>
        ) : null}
      </p>
    </li>
  );
}

/** All of it: the groups, what stands together in them, and a tick for every setting. Beside an answer only the groups
 * stay, and how much of what fits is in each. */
function Everything({ controls, lit, deep }: { controls: readonly Control[]; lit: readonly Control[] | null; deep: Deep }) {
  return (
    <nav className="lm-pps-map" aria-label={t("pp.settings.map")} data-lit={lit ? "" : undefined}>
      {GROUPS.map((g) => {
        const shelves = shelvesOf(g, controls);
        const fits = lit?.filter((c) => c.group === g).length;
        return (
          <section key={g} data-group={g} data-fits={fits || undefined}>
            <button type="button" onClick={(e) => deep.open({ group: g }, e.currentTarget)}>
              <b>{groupName(g)}</b>
              <span>{fits === undefined ? (groupLine(g, controls) ?? t("pp.settings.kind.unknown")) : fits ? t("pp.settings.rooms.in", { n: fits }) : null}</span>
            </button>
            <ul hidden={lit !== null}>
              {shelves.map((s) => (
                <li key={s.topic} data-own={s.controls.some((c) => c.needs || c.usual !== undefined) || undefined}>
                  <button type="button" onClick={(e) => deep.open({ group: g, topic: s.topic }, e.currentTarget)}>
                    <span>{topicName(g, s.topic)}</span>
                    <i aria-hidden="true">
                      {s.controls.map((c) => (
                        <u key={c.id} data-s={c.needs ? "needs" : c.usual !== undefined ? "own" : undefined} />
                      ))}
                    </i>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </nav>
  );
}
