// Portrait (ADR NEXT-sp): she stands there, as large as at Home, and four places of her are what this book holds. Her
// hair, which is always on its way, is what she did on her own; the throat is her journal; her eyes are what she knows
// of the person; her mouth is how she speaks with them. Each says one sentence of now. Pressing one brings the view near
// to that place, and there it is whole. Below the line, on the person's side, is what they can tell her.

import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import type { StageProps } from "../../shell/types";
import { Seat } from "../../her/Seat";
import type { Stand } from "../../her/scene";
import { useHer } from "../../her/store";
import { useNow } from "../../home/now";
import { frameOf } from "../../home/poses";
import { Say } from "../../home/Say";
import { t } from "../../locale/t";
import { OVAL } from "../../meeting/stage/camera";
import { useSeated } from "../Switch";
import { Inside, NAME, type Theme, THEMES } from "./inside";
import { beginningOf, came, type Day, lastCame, matters, outcomesOf } from "./model";
import { isNew, SaidLine, Teach, useBookDays, useBookPlace, useEscape, useReturn, useSize, useVisit } from "./parts";
import { dayName, didLine, whatOf } from "./words";

/** Where on her each of them is, in units of her world from the middle of the oval, and on which side its words stand. */
const AT: Record<Theme, { x: number; y: number; side: "left" | "right" }> = {
  did: { x: -11, y: 6.5, side: "left" },
  page: { x: -5.4, y: -10.6, side: "left" },
  you: { x: 5.9, y: 0.6, side: "right" },
  us: { x: 1.8, y: -6.3, side: "right" },
};
/** Near to it she is so many times larger, and this point of her comes to the middle of her side. */
const NEAR: Record<Theme, { by: number; x: number }> = {
  did: { by: 1.45, x: -16 },
  page: { by: 1.9, x: -3.5 },
  you: { by: 1.65, x: 1.4 },
  us: { by: 1.9, x: 0.6 },
};

/** The line lies a little lower than at Home: under it are only the beginnings of what the person can say. */
const LINE = 0.725;
/** Between the bar and the oval, and between the oval and the line, where her sentence stands: px, or in a large window a
 *  share of the oval's half height. A form that stands on the line is TALL times as high as that (home/poses.ts). */
const OVER = 16;
const SAYS = { px: 74, of: 0.355 };
const TALL = 2.355;
/** Where that middle is, a share of the window's width. */
const SIDE = 0.205;
/** Near to her, the line runs so far under the words, over the question box. */
const UNDER = 8;
/** She fades out over so much of the window's height, above the line and above the question box. */
const FADES = 0.12;
/** From here on, a share of the width, what was opened has the window. */
const WHOLE_FROM = 0.42;

interface Lies {
  stand: Stand;
  ly: number;
  oval: { x: number; y: number; ry: number };
  unit: number;
}
function liesFor(open: Theme | null, w: number, h: number): Lies {
  const { bar, dock } = frameOf(h);
  const high = Math.round(h * LINE) - bar - OVER;
  const ry = Math.min((high - SAYS.px) / 2, high / (2 + SAYS.of), w * 0.185) * (open ? NEAR[open].by : 1);
  const unit = ry / OVAL.ry;
  const says = Math.max(SAYS.px, SAYS.of * ry);
  const ly = Math.round(open ? h - dock + UNDER : h * LINE) + 0.5;
  // she stands on the line whether it is far or near
  const oval = { x: open ? w * SIDE - NEAR[open].x * unit : w / 2, y: ly - says - ry, ry };
  const line = ly / h;
  const cutA = line - 0.07;
  return {
    ly,
    oval,
    unit,
    stand: {
      line,
      her: {
        eyeX: oval.x / w,
        eyeY: oval.y / h,
        zoom: Math.min(h, w / 1.12) / unit,
        near: (TALL * ry) / ly,
        ringA: 0,
        ringR: 1,
        rel: 0,
        cutA,
        cutB: cutA - FADES,
        field: 1,
        below: 0.35,
        turn: 0,
      },
    },
  };
}

export default function Two(props: StageProps) {
  useBookPlace(props);
  useSeated();
  const now = useNow();
  const { w, h } = useSize();
  const book = useBookDays(now);
  const there = useHer((s) => s.seen === "home");
  const [open, setOpen] = useState<Theme | null>(null);
  const [near, setNear] = useState<Theme | null>(null);
  const from = useRef("");
  useReturn(open !== null, from);
  const lies = useMemo(() => liesFor(open, w, h), [open, w, h]);
  const { bar, dock } = frameOf(h);
  useEscape(open ? () => setOpen(null) : null);
  const { facts } = book;
  const agreed = facts.data?.standing?.length ?? 0;
  const known = (facts.data?.total ?? 0) - agreed;
  const style = { "--lm-home-ly": `${lies.ly}px`, "--lm-bk-top": `${bar}px`, "--lm-bk-foot": `${dock}px` } as CSSProperties;

  return (
    <div className="lm-pp lm-pp-book" data-lm-pp="book" data-v="two" data-there={there || undefined} style={style}>
      <Seat id="home" stand={lies.stand} />
      <i className="lm-pp-book-ground" aria-hidden="true" />
      <h1 className="lm-announce">{t("pp.book.title")}</h1>
      {open ? (
        <Whole key={open} theme={open} w={w} h={h} days={book.days} now={now} onBack={() => setOpen(null)} onOther={setOpen} />
      ) : (
        <>
          <Themes lies={lies} w={w} h={h} bar={bar} book={book} now={now} near={near} onNear={setNear} onOpen={(to) => {
              from.current = `.lm-pp-book-theme[data-theme="${to}"]`;
              setNear(null);
              setOpen(to);
            }} />
          <Say w={w} h={h} text={isNew(book) ? t("pp.book.new") : known > 1 && agreed > 1 ? t("pp.book.two.say", { n: known, always: agreed }) : t("pp.book.two.say.few")} />
          <div className="lm-pp-book-below">
            <Teach lead={t("pp.book.teach.lead")} />
          </div>
        </>
      )}
    </div>
  );
}

// ---------- the four of them ----------

/** What each says now: a sentence, what lies behind it, and what of it needs the person. */
function saysOf(theme: Theme, book: ReturnType<typeof useBookDays>, now: number): { words: string; under: string; needs?: string } {
  const { pages, did, facts, days } = book;
  const reading = (part: { data: unknown; problem: string }) => ({ words: part.problem || t("pp.book.reading"), under: "" });
  if (theme === "did") {
    if (!did.data) return reading(did);
    const last = lastCame(days);
    if (!last) return { words: t("pp.book.two.did.none"), under: "" };
    const all = matters(came(last.did));
    const waiting = outcomesOf(did.data.rows).waiting;
    return { words: didLine(all.length, last.key, now), under: whatOf(all[0]!), needs: waiting ? t("pp.book.did.sum.waiting", { n: waiting }) : undefined };
  }
  if (theme === "page") {
    const page = pages.data?.rows[0];
    if (!pages.data) return reading(pages);
    return page ? { words: beginningOf(page.page), under: t("pp.book.two.page.when", { when: dayName(page.day, now) }) } : { words: t("pp.book.two.page.none"), under: "" };
  }
  if (!facts.data) return reading(facts);
  const always = facts.data.standing ?? [];
  if (theme === "you") {
    const plain = facts.data.rows.filter((f) => !f.always);
    return plain[0] ? { words: plain[0].line, under: t("pp.book.two.you.of", { n: facts.data.total - always.length }) } : { words: t("pp.book.two.you.none"), under: "" };
  }
  const newest = [...always].sort((a, b) => b.created.localeCompare(a.created))[0];
  return newest ? { words: newest.line, under: t("pp.book.two.us.of", { n: always.length }) } : { words: t("pp.book.two.us.none"), under: "" };
}

interface ThemesProps {
  lies: Lies;
  w: number;
  h: number;
  bar: number;
  book: ReturnType<typeof useBookDays>;
  now: number;
  near: Theme | null;
  onNear: (theme: Theme | null) => void;
  onOpen: (theme: Theme) => void;
}
function Themes({ lies: { oval, unit, ly }, w, h, bar, book, now, near, onNear, onOpen }: ThemesProps) {
  const her = useHer((s) => s.her);
  const edge = Math.max(28, w * 0.05);
  const wide = Math.min(w * 0.235, 430);
  // the upper two stand on her brow, the lower two on her chin
  const high = ly - bar;
  const foot: Record<Theme, number> = { did: bar + high * 0.41, you: bar + high * 0.41, page: bar + high * 0.83, us: bar + high * 0.83 };
  const dot = (k: Theme) => [oval.x + AT[k].x * unit, oval.y - AT[k].y * unit] as const;
  return (
    <>
      <svg className="lm-pp-book-wires" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        {THEMES.map((k) => {
          const [x, y] = dot(k);
          const left = AT[k].side === "left";
          const from = left ? edge : w - edge;
          const to = left ? edge + wide + 22 : w - edge - wide - 22;
          return (
            <g key={k} data-yours={k === "you" || k === "us" ? "" : undefined} data-near={near === k || undefined}>
              <path d={`M${from} ${foot[k]}H${to}L${x} ${y}`} />
              <circle cx={x} cy={y} r="13" />
              <circle cx={x} cy={y} r="5" />
            </g>
          );
        })}
      </svg>
      <nav aria-label={t("pp.book.two.themes")}>
        {THEMES.map((k) => {
          const { words, under, needs } = saysOf(k, book, now);
          const on = (is: boolean) => {
            onNear(is ? k : null);
            her?.look(is ? [...dot(k)] : "you");
          };
          return (
            <button
              key={k}
              type="button"
              className="lm-pp-book-theme"
              data-theme={k}
              data-yours={k === "you" || k === "us" ? "" : undefined}
              style={{ bottom: h - foot[k], width: wide, ...(AT[k].side === "left" ? { left: edge } : { right: edge }) }}
              onClick={() => (her?.look("you"), onOpen(k))}
              onPointerEnter={() => on(true)}
              onPointerLeave={() => on(false)}
              onFocus={() => on(true)}
              onBlur={() => on(false)}
            >
              <b>{t(NAME[k])}</b>
              <span dir="auto">{words}</span>
              {under || needs ? (
                <small>
                  <bdi>{under}</bdi>
                  {needs ? <em>{needs}</em> : null}
                </small>
              ) : null}
            </button>
          );
        })}
      </nav>
    </>
  );
}

// ---------- one of them, whole ----------

interface WholeProps {
  theme: Theme;
  w: number;
  h: number;
  days: ReadonlyMap<string, Day>;
  now: number;
  onBack: () => void;
  onOther: (theme: Theme) => void;
}
function Whole({ theme, w, h, days, now, onBack, onOther }: WholeProps) {
  const ref = useVisit();
  const her = useHer((s) => s.her);
  const there = useHer((s) => s.seen === "home");
  // what she is made of is not there where the words are
  useEffect(() => {
    if (!her || !there) return;
    const { dock } = frameOf(h);
    her.words({ left: w * WHOLE_FROM - 24, top: 0, right: w, bottom: h - dock }, true);
    return () => her.words(null);
  }, [her, there, w, h]);
  return (
    <section ref={ref} tabIndex={-1} className="lm-pp-book-whole" aria-label={t(NAME[theme])} style={{ left: w * WHOLE_FROM, right: Math.max(28, w * 0.05) }}>
      <header>
        <nav aria-label={t("pp.book.two.themes")}>
          <button type="button" className="lm-pp-book-do" onClick={onBack}>
            {t("pp.book.back")}
          </button>
          {THEMES.filter((k) => k !== theme).map((k) => (
            <button key={k} type="button" className="lm-pp-book-do" data-hers={k === "did" || k === "page" ? "" : undefined} onClick={() => onOther(k)}>
              {t(NAME[k])}
            </button>
          ))}
        </nav>
        <h2>{t(NAME[theme])}</h2>
      </header>
      <Inside theme={theme} days={days} now={now} />
      <SaidLine />
    </section>
  );
}
