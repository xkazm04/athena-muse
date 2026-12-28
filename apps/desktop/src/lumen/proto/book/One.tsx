// Journal (ADR NEXT-sp): her book lies open, and is leafed day by day. On one side is the page she wrote, on the other
// what that day held: what she did on her own, what she learned of the person, what the two of them agreed on. The line of
// days under it shows where pages are. Cut into the edge are the other parts: all she did, all she knows, and how she is
// with the person. It is a book by its proportions and by light: the line of the first meeting stands upright, as its back.

import { type CSSProperties, useCallback, useEffect, useMemo, useState } from "react";
import type { StageProps } from "../../shell/types";
import { useKeyHandler } from "../../shell/api";
import { useNow } from "../../home/now";
import { frameOf } from "../../home/poses";
import { dateFormat } from "../../locale/format";
import { t, useLocale } from "../../locale/t";
import { useMain } from "../../../main/store";
import { beginningOf, came, type Day, dayAfter, daysBetween, dayKey, didOn, emptyDay, howOf, learnedOn, lastCame, leavesOf, type Learned, lineOf, matters, needsEye, noonOf, outcomesOf, wholeFrom } from "./model";
import { Agreed, DidDays, DidRow, Fact, isNew, Known, Manner, PageDeeds, PageDoors, PageWords, Rules, SaidLine, TalkDoor, Teach, useBookDays, useBookPlace, useEscape, useSize, useSteps, Waiting, Ways } from "./parts";
import { byPage, earlierPages, readDidTo, useBook } from "./store";
import { dayName, dayTitle, hourOfDay, mannerOf, stretch } from "./words";

type Chapter = "days" | "did" | "you" | "us";
const CHAPTERS: readonly Chapter[] = ["days", "did", "you", "us"];
/** So many days are on the line at once: about two months. */
const SPAN = 64;
/** So much of a day stands on its leaf, less in a low window; the rest is told in a number, and stands whole in its part
 *  of the book. */
const DID = { most: 4, low: 2, under: 800 };
const LEARNED = 3;
/** The thickness of the leaves on either side, in px: of one leaf, and at most. */
const LEAF = 1.6;
const THICK = 22;

export default function One(props: StageProps) {
  useBookPlace(props);
  const now = useNow();
  const { h } = useSize();
  const mirror = useLocale() === "ar";
  const book = useBookDays(now);
  const { days, leaves: told, pages } = book;
  const today = dayKey(now);
  const leaves = useMemo(() => leavesOf(told, today), [told, today]);
  // it opens where she wrote last
  const newest = pages.data?.rows[0]?.day ?? today;
  const [first, setFirst] = useState<string | null>(null);
  if (pages.data && (!first || newest > first)) setFirst(newest);
  const [chosen, setChosen] = useState<string | null>(null);
  // a page may be gone while it is open: its day stays, as one without a page
  const open = chosen ?? first ?? today;
  const past = leaves.filter((k) => k < open);
  const next = leaves.filter((k) => k > open);
  const [chapter, setChapter] = useState<Chapter>("days");
  const [fact, setFact] = useState<string | null>(null);
  /** Which way the leaf went last, and how often one went: each time one goes over the back. */
  const [turn, setTurn] = useState({ n: 0, way: 1 });

  // what she did is read as far back as the line of days goes
  const { from } = lineOf(open, today, SPAN);
  const whole = wholeFrom(book.did.data, today, byPage(book.hours.data));
  const loaded = book.did.data !== null;
  useEffect(() => {
    if (loaded && whole > from) void readDidTo(from);
  }, [loaded, whole, from]);

  const show = useCallback(
    (key: string) => {
      if (key === open) return;
      setTurn(({ n }) => ({ n: n + 1, way: key > open ? 1 : -1 }));
      setChosen(key);
    },
    [open],
  );
  const leaf = useCallback(
    (by: 1 | -1) => {
      const to = by > 0 ? next[0] : past[past.length - 1];
      if (to) show(to);
      else if (by < 0 && pages.data?.more) void earlierPages();
    },
    [next, past, show, pages.data],
  );
  const turnTo = (to: Chapter, of: string | null = null) => {
    if (to === chapter && of === fact) return;
    setTurn(({ n }) => ({ n: n + 1, way: CHAPTERS.indexOf(to) >= CHAPTERS.indexOf(chapter) ? 1 : -1 }));
    setFact(of);
    setChapter(to);
  };
  const wheel = useSteps(leaf);
  useKeyHandler((e) => {
    if (chapter !== "days" || (e.key !== "ArrowRight" && e.key !== "ArrowLeft")) return false;
    leaf((e.key === "ArrowRight") !== mirror ? 1 : -1);
    return true;
  });
  useEscape(chapter === "days" ? null : () => turnTo("days"));

  const { bar, dock } = frameOf(h);
  const before = Math.min(THICK, past.length * LEAF + (pages.data?.more ? 6 : 0));
  const after = Math.min(THICK, next.length * LEAF);
  const day = told.get(open) ?? emptyDay(open);
  const style = { "--lm-bk-top": `${bar}px`, "--lm-bk-foot": `${dock}px`, "--lm-bk-before": `${before}px`, "--lm-bk-after": `${after}px` } as CSSProperties;

  return (
    <div className="lm-pp lm-pp-book" data-lm-pp="book" data-v="one" style={style}>
      <h1 className="lm-announce">{t("pp.book.title")}</h1>
      <article className="lm-pp-book-open" data-way={turn.way > 0 ? "on" : "back"} onWheel={chapter === "days" ? wheel : undefined}>
        <div key={`${chapter}:${chapter === "days" ? open : ""}`} className="lm-pp-book-spread" data-turned={turn.n > 0 || undefined}>
          {isNew(book) ? <Empty /> : chapter === "days" ? <Leaf day={day} now={now} today={today} pages={pages} read={whole <= open} onAll={turnTo} /> : chapter === "did" ? <DidPart days={days} now={now} /> : chapter === "you" ? <YouPart days={days} fact={fact} /> : <UsPart fact={fact} />}
        </div>
        <i className="lm-pp-book-back" aria-hidden="true" />
        {turn.n ? <i key={turn.n} className="lm-pp-book-turning" aria-hidden="true" /> : null}
        <Tabs chapter={chapter} book={book} onOpen={turnTo} />
      </article>
      {chapter === "days" ? <Line open={open} today={today} now={now} days={told} back={past.length > 0 || pages.data?.more === true} on={next.length > 0} onOpen={show} onLeaf={leaf} /> : <SaidLine />}
    </div>
  );
}

/** The parts of the book, cut into its edge. Each says how much is in it. */
function Tabs({ chapter, book, onOpen }: { chapter: Chapter; book: ReturnType<typeof useBookDays>; onOpen: (to: Chapter) => void }) {
  const settings = useMain((s) => s.settings);
  const { pages, facts } = book;
  const last = lastCame(book.days);
  const some = (n: number, more: boolean) => (more ? t("pp.book.one.pages.more", { n }) : !n ? t("pp.book.one.pages.none") : t("pp.book.one.pages", { n }));
  const under: Record<Chapter, string> = {
    days: pages.data ? some(pages.data.rows.length, pages.data.more) : "",
    did: last ? dayName(last.key, Date.now()) : "",
    you: facts.data ? t("pp.book.you.n", { n: facts.data.total }) : "",
    us: mannerOf(settings),
  };
  const name = { days: "pp.book.one.days", did: "pp.book.did", you: "pp.book.you.short", us: "pp.book.us" } as const;
  return (
    <nav className="lm-pp-book-tabs" aria-label={t("pp.book.one.tabs")}>
      {CHAPTERS.map((c) => (
        <button key={c} type="button" aria-current={c === chapter || undefined} data-of={c} onClick={() => onOpen(c)}>
          <b>{t(name[c])}</b>
          <small>{under[c]}</small>
        </button>
      ))}
    </nav>
  );
}

// ---------- a day ----------

function Leaf({ day, now, today, pages, read, onAll }: { day: Day; now: number; today: string; pages: ReturnType<typeof useBookDays>["pages"]; read: boolean; onAll: (to: Chapter, fact?: string) => void }) {
  const { page, key } = day;
  const agreed = day.learned.filter((l) => l.how === "agreed");
  const learned = day.learned.filter((l) => l.how === "kept" || l.how === "changed");
  const gone = day.learned.filter((l) => l.how === "gone");
  const did = matters(came(day.did));
  const { h, letters } = useSize();
  // each takes more lines, and each line more room, as the letters grow: what she learned keeps its place under them
  const most = Math.max(1, Math.floor((h < DID.under ? DID.low : DID.most) / letters ** 2));
  const part = useBook((s) => s.did);
  return (
    <>
      <section className="lm-pp-book-side" aria-label={dayTitle(key, now)}>
        <header>
          <h2>{dayTitle(key, now)}</h2>
          {page ? <p>{t("pp.book.page.at", { time: hourOfDay(page.at) })}</p> : null}
        </header>
        <div className="lm-pp-book-scroll">
          {page ? (
            <PageWords page={page} />
          ) : pages.data ? (
            <div className="lm-pp-book-words" data-none="">
              <p>{t(key === today ? "pp.book.page.none.today" : "pp.book.page.none")}</p>
              {key === today ? <p className="lm-pp-book-quiet">{t("pp.book.page.none.today.why")}</p> : null}
            </div>
          ) : null}
          <Waiting part={pages} />
        </div>
        <footer>
          {page ? <PageDoors ids={page.projects} /> : null}
          {pages.data ? <PageDeeds key={key} day={key} there={page !== null} /> : null}
        </footer>
      </section>
      <section className="lm-pp-book-side" data-of="day">
        <div className="lm-pp-book-scroll">
          <section className="lm-pp-book-part" data-hers="">
            <h3>{read && did.length ? t("pp.book.did.n", { n: did.length }) : t("pp.book.did")}</h3>
            {did.length ? (
              <ul>
                {did.slice(0, most).map((i) => (
                  <DidRow key={i.id} item={i} now={now} on={key} />
                ))}
              </ul>
            ) : read ? (
              <p className="lm-pp-book-quiet">{t(day.did.length ? "pp.book.did.idle.day" : "pp.book.did.none.day")}</p>
            ) : (
              <Waiting part={{ data: null, problem: part.problem }} />
            )}
            {did.length > most ? <More n={did.length - most} onAll={() => onAll("did")} /> : null}
          </section>
          <section className="lm-pp-book-part" data-yours="">
            <h3>{learned.length ? t("pp.book.you.learned", { n: learned.length }) : t("pp.book.you")}</h3>
            {learned.length ? (
              <ul>
                {learned.slice(0, LEARNED).map((l) => (
                  <Line1 key={l.key} of={l} onOpen={() => onAll("you", l.key)} />
                ))}
              </ul>
            ) : (
              <p className="lm-pp-book-quiet">{t("pp.book.you.learned.none")}</p>
            )}
            {learned.length > LEARNED ? <More n={learned.length - LEARNED} onAll={() => onAll("you")} /> : null}
            {gone.length ? (
              <button type="button" className="lm-pp-book-do" onClick={() => onAll("you")}>
                {t("pp.book.gone.day", { n: gone.length })}
              </button>
            ) : null}
          </section>
          {agreed.length ? (
            <section className="lm-pp-book-part" data-agreed="">
              <h3>{t("pp.book.agreed.n", { n: agreed.length })}</h3>
              <ul>
                {agreed.map((l) => (
                  <Line1 key={l.key} of={l} onOpen={() => onAll("us", l.key)} />
                ))}
              </ul>
            </section>
          ) : null}
          <Later day={day} now={now} onOpen={(l) => onAll(l.how === "agreed" ? "us" : "you", l.key)} />
        </div>
        <footer>
          <Teach lead={t("pp.book.teach.lead")} most={3} />
        </footer>
      </section>
    </>
  );
}

/** What came after the hour of today's page: she tells it tomorrow. */
function Later({ day: { later }, now, onOpen }: { day: Day; now: number; onOpen: (of: Learned) => void }) {
  const did = matters(came(later.did));
  const learned = later.learned.filter((l) => l.how !== "gone");
  if (!did.length && !learned.length) return null;
  return (
    <section className="lm-pp-book-part" data-later="">
      <h3>{t("pp.book.later")}</h3>
      <ul>
        {did.map((i) => (
          <DidRow key={i.id} item={i} now={now} />
        ))}
        {learned.map((l) => (
          <Line1 key={l.key} of={l} onOpen={() => onOpen(l)} />
        ))}
      </ul>
    </section>
  );
}

function More({ n, onAll }: { n: number; onAll: () => void }) {
  return (
    <button type="button" className="lm-pp-book-do" onClick={onAll}>
      {t("pp.book.one.more", { n })}
    </button>
  );
}

/** One thing learned on a day: its words lead to where it is put right. */
function Line1({ of: { fact, how }, onOpen }: { of: Learned; onOpen: () => void }) {
  return (
    <li className="lm-pp-book-fact" data-how={how}>
      <button type="button" className="lm-pp-book-fact__line" onClick={onOpen}>
        <span dir="auto">{fact.line}</span>
      </button>
      {how === "changed" && fact.was ? (
        <p className="lm-pp-book-fact__was">
          {t("pp.book.was")} <del dir="auto">{fact.was.line}</del>
        </p>
      ) : null}
    </li>
  );
}

// ---------- the other parts ----------

const newestFirst = (days: ReadonlyMap<string, Day>) => [...days.values()].filter((d) => d.did.length).sort((a, b) => b.key.localeCompare(a.key));

/** So many of what needs the person stand by themselves, what waits first. */
const EYE = 5;

function DidPart({ days, now }: { days: ReadonlyMap<string, Day>; now: number }) {
  const all = newestFirst(days);
  const did = all.flatMap((d) => d.did);
  const n = outcomesOf(did);
  const eye = matters(did).filter(needsEye).slice(0, EYE);
  const oldest = all[all.length - 1];
  return (
    <>
      <section className="lm-pp-book-side">
        <header>
          <h2>{t("pp.book.did")}</h2>
          {oldest ? <p>{stretch(oldest.key, dayKey(now))}</p> : null}
        </header>
        <div className="lm-pp-book-scroll">
          {did.length ? <p className="lm-pp-book-big">{t("pp.book.did.sum", { n: n.ok })}</p> : null}
          {eye.length ? (
            <section className="lm-pp-book-part" data-yours="">
              <h3>{t("pp.book.one.eye")}</h3>
              <ul>
                {eye.map((i) => (
                  <DidRow key={i.id} item={i} now={now} dated />
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </section>
      <section className="lm-pp-book-side">
        <div className="lm-pp-book-scroll">
          <DidDays days={all} now={now} title={(k) => dayName(k, now)} />
        </div>
      </section>
    </>
  );
}

/** So many of the newest stand by themselves. */
const LATELY = 3;

function YouPart({ days, fact }: { days: ReadonlyMap<string, Day>; fact: string | null }) {
  const [open, setOpen] = useState<string | null>(null);
  const lately = [...days.values()]
    .flatMap((d) => d.learned)
    .filter((l) => l.how === "kept" || l.how === "changed")
    .sort((a, b) => b.at - a.at)
    .slice(0, LATELY);
  return (
    <>
      <section className="lm-pp-book-side">
        <header>
          <h2>{t("pp.book.you")}</h2>
          <p>{t("pp.book.you.lead")}</p>
        </header>
        <div className="lm-pp-book-scroll">
          {lately.length ? (
            <section className="lm-pp-book-part" data-yours="" data-large="">
              <h3>{t("pp.book.one.lately")}</h3>
              <ul>
                {lately.map((l) => (
                  <Fact key={l.key} fact={l.fact} open={open === l.key} onOpen={(on) => setOpen(on ? l.key : null)} />
                ))}
              </ul>
            </section>
          ) : null}
        </div>
        <footer>
          <Teach lead={t("pp.book.teach.lead")} />
        </footer>
      </section>
      <section className="lm-pp-book-side">
        <div className="lm-pp-book-scroll">
          <Known first={fact} but={fact ? undefined : lately.map((l) => l.key)} />
        </div>
      </section>
    </>
  );
}

function UsPart({ fact }: { fact: string | null }) {
  return (
    <>
      <section className="lm-pp-book-side">
        <header>
          <h2>{t("pp.book.us.lead")}</h2>
        </header>
        <div className="lm-pp-book-scroll">
          <Manner />
          <Ways />
        </div>
        <footer>
          <TalkDoor />
        </footer>
      </section>
      <section className="lm-pp-book-side">
        <div className="lm-pp-book-scroll">
          <section className="lm-pp-book-part" data-agreed="">
            <h3>{t("pp.book.agreed")}</h3>
            <Agreed first={fact} />
          </section>
          <Rules />
        </div>
      </section>
    </>
  );
}

function Empty() {
  return (
    <>
      <section className="lm-pp-book-side">
        <div className="lm-pp-book-words">
          <p>{t("pp.book.new")}</p>
          <p>{t("pp.book.new.why")}</p>
        </div>
      </section>
      <section className="lm-pp-book-side">
        <Teach lead={t("pp.book.teach.lead")} />
      </section>
    </>
  );
}

// ---------- the line of days ----------

function Line({ open, today, now, days, back, on, onOpen, onLeaf }: { open: string; today: string; now: number; days: ReadonlyMap<string, Day>; back: boolean; on: boolean; onOpen: (key: string) => void; onLeaf: (by: 1 | -1) => void }) {
  const { from, to } = lineOf(open, today, SPAN);
  const all = Array.from({ length: SPAN }, (_, i) => dayAfter(from, i));
  const month = dateFormat({ month: "long" });
  return (
    <div className="lm-pp-book-line">
      <button type="button" className="lm-pp-book-do" disabled={!back} onClick={() => onLeaf(-1)}>
        {t("pp.book.page.prev")}
      </button>
      <ol aria-label={t("pp.book.page.line")}>
        {all.map((key, i) => {
          const day = days.get(key);
          const page = day?.page;
          const first = new Date(noonOf(key)).getDate() === 1;
          const place = { insetInlineStart: `${(i / (SPAN - 1)) * 100}%` };
          const busy = Math.min(1, didOn(day).length / 5);
          const agreed = learnedOn(day).some((l) => "always" in l.fact && howOf(l.fact) === "agreed");
          return (
            <li key={key} style={{ ...place, "--lm-bk-busy": busy } as CSSProperties} data-page={page ? "" : undefined} data-agreed={agreed || undefined} data-open={key === open || undefined}>
              {page || key === today ? (
                <button type="button" aria-current={key === open || undefined} aria-label={dayTitle(key, now)} title={page ? `${dayName(key, now)}: ${beginningOf(page.page)}` : dayName(key, now)} onClick={() => onOpen(key)}>
                  <i />
                </button>
              ) : (
                <i />
              )}
              {key === today ? <span>{t("pp.book.today")}</span> : first && daysBetween(key, to) > 5 ? <span>{month.format(noonOf(key))}</span> : null}
            </li>
          );
        })}
      </ol>
      <button type="button" className="lm-pp-book-do" disabled={!on} onClick={() => onLeaf(1)}>
        {t("pp.book.page.next")}
      </button>
    </div>
  );
}
