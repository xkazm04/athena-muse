// What hangs from the line for each kind of question. It unrolls out of the line and goes back into it. Everything on
// it can be reached by keys (keys.ts), and what is only marked or moved is no answer until it is taken.

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { numberFormat } from "../../locale/format";
import { getLocale, t, wordsDir } from "../../locale/t";
import { amountWords, dayWords, placeWords } from "../named";
import type { Talk } from "../play";
import { idsOf, SAME, type Kind, type Option, type Step } from "../steps";
import { dayOf, plusDays, plusMonths, weekdayOf } from "../understand/day";
import type { HangingOf, TalkStore } from "../view";
import { noFocus, useTalk } from "./use";

interface Hung<K extends Kind["as"]> {
  view: TalkStore;
  talk: Talk | null;
  hanging: HangingOf<Step>;
  kind: Extract<Kind, { as: K }>;
  down: boolean;
}

const nth = (i: number) => ({ "--lm-tl-i": i }) as CSSProperties;

/** What a card tells the talk about the hand. By keyboard it counts only while somebody goes by keys. */
const touch = (talk: Talk | null, id: string) => ({
  onPointerEnter: () => talk?.over(id),
  onPointerLeave: () => talk?.over(null),
  onFocus: () => talk?.view.getState().keys && talk.over(id, true),
  onBlur: () => talk?.over(null),
});

function Take({ talk, children, off }: { talk: Talk | null; children: ReactNode; off?: boolean }) {
  return (
    <button type="button" className="lm-tl-take" disabled={off} onMouseDown={noFocus} onClick={() => talk?.take()}>
      {children}
    </button>
  );
}

interface CardProps extends Pick<Hung<"one">, "talk" | "hanging"> {
  option: Pick<Option, "id" | "title" | "sub" | "closed" | "always">;
  i: number;
  mine: boolean;
  was: boolean;
  /** It can be marked: whether it is. */
  marked?: boolean;
}

function Card({ talk, hanging, option: o, i, mine, was, marked }: CardProps) {
  const tag = was ? t("talk.before") : mine ? t("talk.pick") : null;
  return (
    <button
      type="button"
      className="lm-tl-card"
      style={nth(i)}
      data-card={o.id}
      data-took={hanging.took === o.id ? "" : undefined}
      data-near={hanging.near === o.id ? "" : undefined}
      data-mine={mine ? "" : undefined}
      data-closed={o.closed !== undefined ? "" : undefined}
      data-marked={marked ? "" : undefined}
      aria-pressed={marked}
      onClick={() => talk?.press(o.id)}
      {...touch(talk, o.id)}
    >
      <span className="lm-tl-card__top">
        {marked === undefined ? null : <i className="lm-tl-card__mark" aria-hidden="true" />}
        {tag ? <small>{tag}</small> : null}
        <kbd aria-hidden="true">{numberFormat().format(i + 1)}</kbd>
      </span>
      <span className="lm-tl-card__title" dir={wordsDir(o.title)}>
        {o.title}
      </span>
      {o.closed ?? o.sub ? (
        <span className="lm-tl-card__sub" dir={wordsDir(o.closed ?? o.sub)}>
          {o.closed ?? o.sub}
        </span>
      ) : null}
    </button>
  );
}

function One({ view, talk, hanging, kind }: Hung<"one">) {
  const was = useTalk(view, (v) => v.was);
  return (
    <div className="lm-tl-cards" data-n={kind.options.length}>
      {kind.options.map((o, i) => (
        <Card key={o.id} talk={talk} hanging={hanging} option={o} i={i} mine={kind.suggest === o.id} was={was?.as === "one" && was.id === o.id} />
      ))}
    </div>
  );
}

function Several({ view, talk, hanging, kind }: Hung<"several">) {
  const { ids } = useTalk(view, (v) => v.draft);
  return (
    <>
      <div className="lm-tl-cards" data-n={kind.options.length}>
        {kind.options.map((o, i) => (
          <Card key={o.id} talk={talk} hanging={hanging} option={o} i={i} mine={kind.suggest?.includes(o.id) ?? false} was={false} marked={ids.includes(o.id)} />
        ))}
      </div>
      <Take talk={talk} off={ids.length < (kind.least ?? 1)}>
        {t("talk.all")}
      </Take>
    </>
  );
}

function Compare({ view, talk, hanging, kind }: Hung<"compare">) {
  const was = useTalk(view, (v) => v.was);
  const before = was?.as === "compare" ? (was.id ?? SAME) : null;
  return (
    <>
      <div className="lm-tl-cards" data-pair="">
        {kind.options.map((o, i) => (
          <Card key={o.id} talk={talk} hanging={hanging} option={o} i={i} mine={kind.suggest === o.id} was={before === o.id} />
        ))}
      </div>
      {kind.same !== undefined ? (
        <button
          type="button"
          className="lm-tl-take"
          data-quiet=""
          data-card={SAME}
          data-near={hanging.near === SAME ? "" : undefined}
          data-took={hanging.took === SAME ? "" : undefined}
          onClick={() => talk?.press(SAME)}
          {...touch(talk, SAME)}
        >
          {kind.same}
          <kbd aria-hidden="true">{numberFormat().format(idsOf(kind).length)}</kbd>
        </button>
      ) : null}
    </>
  );
}

function Scale({ view, talk, kind }: Hung<"scale">) {
  const draft = useTalk(view, (v) => v.draft.at);
  const at = draft ?? kind.suggest ?? null;
  const share = (i: number) => `${(100 * i) / (kind.stops - 1)}%`;
  return (
    <div className="lm-tl-sheet" style={nth(0)}>
      <div className="lm-tl-ends" aria-hidden="true">
        <span>{kind.ends[0]}</span>
        <span>{kind.ends[1]}</span>
      </div>
      <div
        className="lm-tl-scale"
        role="slider"
        tabIndex={0}
        aria-label={`${kind.ends[0]}, ${kind.ends[1]}`}
        aria-valuemin={1}
        aria-valuemax={kind.stops}
        aria-valuenow={at === null ? undefined : at + 1}
        aria-valuetext={at === null ? t("talk.which") : placeWords(kind, at)}
      >
        {Array.from({ length: kind.stops }, (_, i) => (
          <button key={i} type="button" tabIndex={-1} aria-hidden="true" style={{ insetInlineStart: share(i) }} data-on={at === i ? "" : undefined} data-mine={kind.suggest === i ? "" : undefined} onMouseDown={noFocus} onClick={() => talk?.press(String(i))} />
        ))}
        {at === null ? null : <i aria-hidden="true" data-mine={draft === null ? "" : undefined} style={{ insetInlineStart: share(at) }} />}
      </div>
      <p className="lm-tl-sheet__says">
        {at === null ? t("talk.which") : placeWords(kind, at)}
        {draft === null && at !== null ? <small>{t("talk.pick")}</small> : null}
      </p>
      <Take talk={talk} off={at === null}>
        {t("talk.right")}
      </Take>
    </div>
  );
}

function Day({ view, talk, kind }: Hung<"day">) {
  const draft = useTalk(view, (v) => v.draft.day);
  const [today] = useState(() => dayOf(new Date()));
  const at = draft ?? kind.suggest ?? null;
  const [month, setMonth] = useState(() => (at ?? kind.from ?? today).slice(0, 7));
  // the month goes with the day, whichever way that was moved
  const [shown, setShown] = useState(at);
  if (shown !== at) {
    setShown(at);
    if (at) setMonth(at.slice(0, 7));
  }
  const first = `${month}-01`;
  const start = plusDays(first, -((weekdayOf(first) + 6) % 7));
  const days = Array.from({ length: 42 }, (_, i) => plusDays(start, i)).filter((_, i, all) => i < 35 || all.slice(35).some((x) => x.startsWith(month)));
  const closed = (d: string) => (kind.from !== undefined && d < kind.from) || (kind.to !== undefined && d > kind.to);
  const turn = (by: 1 | -1, off: boolean) => (
    <button type="button" className="lm-tl-turn" data-by={by} disabled={off} aria-label={t(by > 0 ? "talk.day.next" : "talk.day.prev")} onMouseDown={noFocus} onClick={() => setMonth(plusMonths(first, by).slice(0, 7))}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d="M6 3l5 5-5 5" />
      </svg>
    </button>
  );
  return (
    <div className="lm-tl-sheet lm-tl-day" style={nth(0)}>
      <header>
        {turn(-1, closed(plusDays(first, -1)))}
        <b>{dayWords(first, { month: "long", year: "numeric" })}</b>
        {turn(1, closed(plusMonths(first, 1)))}
      </header>
      <div className="lm-tl-month">
        {days.slice(0, 7).map((d) => (
          <small key={d} aria-hidden="true">
            {dayWords(d, { weekday: getLocale() === "ar" ? "narrow" : "short" })}
          </small>
        ))}
        {days.map((d) => (
          <button
            key={d}
            type="button"
            tabIndex={d === at || (at === null && d === (first > today ? first : today)) ? 0 : -1}
            disabled={closed(d)}
            data-out={d.startsWith(month) ? undefined : ""}
            data-today={d === today ? "" : undefined}
            data-mine={draft === null && d === kind.suggest ? "" : undefined}
            aria-pressed={d === at}
            aria-label={dayWords(d)}
            onMouseDown={noFocus}
            onClick={() => talk?.draft({ day: d })}
          >
            {numberFormat().format(Number(d.slice(8)))}
          </button>
        ))}
      </div>
      <p className="lm-tl-sheet__says" aria-live="polite">
        {at ? dayWords(at) : t("talk.day.none")}
        {at && draft === null ? <small>{t("talk.pick")}</small> : null}
      </p>
      <Take talk={talk} off={at === null}>
        {t("talk.right")}
      </Take>
    </div>
  );
}

function Amount({ view, talk, kind }: Hung<"amount">) {
  const draft = useTalk(view, (v) => v.draft.amount);
  const n = draft ?? kind.suggest ?? null;
  const sign = (by: 1 | -1) => (
    <button type="button" className="lm-tl-turn" data-sign={by} disabled={n !== null && (by > 0 ? n >= (kind.to ?? Infinity) : n <= (kind.from ?? -Infinity))} aria-label={t(by > 0 ? "talk.amount.more" : "talk.amount.less")} onClick={() => talk?.nudge(by)}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d={by > 0 ? "M3 8h10M8 3v10" : "M3 8h10"} />
      </svg>
    </button>
  );
  return (
    <div className="lm-tl-sheet" style={nth(0)}>
      <div className="lm-tl-amount">
        {sign(-1)}
        <output data-none={n === null ? "" : undefined}>{n === null ? t("talk.amount.none") : amountWords(kind, n)}</output>
        {sign(1)}
      </div>
      <p className="lm-tl-sheet__says">{draft === null && n !== null ? <small>{t("talk.pick")}</small> : null}</p>
      <Take talk={talk} off={n === null}>
        {t("talk.right")}
      </Take>
    </div>
  );
}

function Yes({ view, talk, hanging, kind }: Hung<"yes">) {
  const { yes, reason } = useTalk(view, (v) => v.draft);
  const was = useTalk(view, (v) => v.was);
  const field = useRef<HTMLInputElement>(null);
  const asks = yes !== null;
  useEffect(() => {
    if (asks) field.current?.focus({ preventScroll: true });
  }, [asks]);
  const card = (id: "yes" | "no", i: number) => (
    <Card
      key={id}
      talk={talk}
      hanging={hanging}
      option={{ id, title: (id === "yes" ? kind.yes : kind.no) ?? t(`talk.${id}`) }}
      i={i}
      mine={kind.suggest === id}
      was={was?.as === "yes" && was.yes === (id === "yes")}
      marked={asks ? yes === (id === "yes") : undefined}
    />
  );
  return (
    <>
      <div className="lm-tl-cards" data-pair="">
        {card("yes", 0)}
        {card("no", 1)}
      </div>
      {asks ? (
        <form
          className="lm-tl-reason"
          onSubmit={(e) => {
            e.preventDefault();
            talk?.take();
          }}
        >
          <input ref={field} dir={wordsDir(reason)} value={reason} maxLength={500} aria-label={t("talk.reason.field")} placeholder={t("talk.reason.field")} onChange={(e) => talk?.draft({ reason: e.currentTarget.value })} />
          <button type="submit" className="lm-tl-take">
            {t("talk.reason.go")}
          </button>
        </form>
      ) : null}
    </>
  );
}

function Words({ view, talk, kind, down }: Hung<"words">) {
  const field = useRef<HTMLTextAreaElement>(null);
  const was = useTalk(view, (v) => v.was);
  const [text, setText] = useState(was?.as === "words" ? was.text : "");
  useEffect(() => {
    if (down) field.current?.focus({ preventScroll: true });
  }, [down]);
  const send = () => {
    if (text.trim()) talk?.said(text);
  };
  const key = (e: KeyboardEvent) => {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || e.repeat) return;
    e.preventDefault();
    send();
  };
  return (
    <div className="lm-tl-sheet" style={nth(0)}>
      <textarea ref={field} dir={text ? wordsDir(text) : undefined} rows={3} value={text} maxLength={2000} aria-label={t("talk.field.own")} placeholder={kind.invite ?? t("talk.field.own")} onChange={(e) => setText(e.currentTarget.value)} onKeyDown={key} onInput={() => talk?.typed()} />
      <button type="button" className="lm-tl-take" disabled={!text.trim()} onMouseDown={noFocus} onClick={send}>
        {t("talk.reason.go")}
      </button>
    </div>
  );
}

const DRAWN = { one: One, several: Several, compare: Compare, scale: Scale, day: Day, amount: Amount, yes: Yes, words: Words } as const;

/** One deck, from the moment it is hung up until it is gone. It is drawn rolled up first, so that it unrolls even when
 *  it is to hang there at once. */
function Hanging({ view, talk, hanging }: Pick<Hung<"one">, "view" | "talk" | "hanging">) {
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setDrawn(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const at = drawn ? hanging.at : "up";
  const kind = hanging.deck.answer;
  const Drawn = DRAWN[kind.as] as (props: Hung<Kind["as"]>) => ReactNode;
  return (
    <div className="lm-tl-deck" role="group" aria-label={hanging.deck.ask} data-apart="" data-deck={kind.as} data-hang={at} data-stirred={hanging.stirred ? "" : undefined} data-named={hanging.near !== null ? "" : undefined}>
      <Drawn view={view} talk={talk} hanging={hanging} kind={kind} down={at === "down"} />
    </div>
  );
}

export function Deck({ view, talk }: { view: TalkStore; talk: Talk | null }) {
  const hanging = useTalk(view, (v) => v.hanging);
  return hanging ? <Hanging key={hanging.n} view={view} talk={talk} hanging={hanging} /> : null;
}

