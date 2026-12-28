// The four themes of her book, each whole, as Portrait and River open them (ADR NEXT-sp).

import { useEffect, useState } from "react";
import { t } from "../../locale/t";
import { dateFormat } from "../../locale/format";
import { beginningOf, type Day, dayKey, noonOf, outcomesOf } from "./model";
import { Agreed, DidDays, Known, Manner, PageDeeds, PageDoors, PageWords, Rules, TalkDoor, Teach, Waiting, Ways } from "./parts";
import { earlierPages, useBook } from "./store";
import { dayName, dayTitle } from "./words";

export type Theme = "did" | "page" | "you" | "us";
export const THEMES: readonly Theme[] = ["did", "page", "you", "us"];
export const NAME = { did: "pp.book.did", page: "pp.book.page", you: "pp.book.you", us: "pp.book.us" } as const;

/** `first`: the fact that is to be put right at once. */
export function Inside({ theme, days, now, first }: { theme: Theme; days: ReadonlyMap<string, Day>; now: number; first?: string | null }) {
  if (theme === "did") return <DidWhole days={days} now={now} />;
  if (theme === "page") return <PagesWhole now={now} />;
  if (theme === "you")
    return (
      <>
        <div className="lm-pp-book-scroll">
          <Known first={first} />
        </div>
        <Teach />
      </>
    );
  return (
    <div className="lm-pp-book-scroll">
      <Manner />
      <Ways />
      <div className="lm-pp-book-pair">
        <section className="lm-pp-book-part" data-agreed="">
          <h3>{t("pp.book.agreed")}</h3>
          <Agreed first={first} />
        </section>
        <div>
          <Rules />
        </div>
      </div>
      <div className="lm-pp-book-deeds">
        <TalkDoor />
      </div>
    </div>
  );
}

function DidWhole({ days, now }: { days: ReadonlyMap<string, Day>; now: number }) {
  const all = [...days.values()].filter((d) => d.did.length).sort((a, b) => b.key.localeCompare(a.key));
  const n = outcomesOf(all.flatMap((d) => d.did));
  const more = [n.waiting ? t("pp.book.did.sum.waiting", { n: n.waiting }) : "", n.unknown ? t("pp.book.did.sum.unknown", { n: n.unknown }) : "", n.failed ? t("pp.book.did.sum.failed", { n: n.failed }) : ""].filter(Boolean);
  const oldest = all[all.length - 1];
  return (
    <>
      {oldest ? <p className="lm-pp-book-big">{[t("pp.book.did.since", { day: dateFormat({ day: "numeric", month: "long" }).format(noonOf(oldest.key)) }), t("pp.book.did.sum", { n: n.ok }), ...more].join(" ")}</p> : null}
      <div className="lm-pp-book-scroll">
        <DidDays days={all} now={now} title={(k) => dayName(k, now)} />
      </div>
    </>
  );
}

function PagesWhole({ now }: { now: number }) {
  const pages = useBook((s) => s.pages);
  const [day, setDay] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const rows = pages.data?.rows ?? [];
  const page = day ? rows.find((p) => p.day === day) : rows[0];
  const today = dayKey(now);
  const [read, setRead] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (read) read.scrollTop = 0;
  }, [read, day]);
  return (
    <div ref={setRead} className="lm-pp-book-scroll">
      <Waiting part={pages} />
      {page ? (
        <article className="lm-pp-book-part">
          <h3>{dayTitle(page.day, now)}</h3>
          <PageWords page={page} />
          <PageDoors ids={page.projects} />
          <PageDeeds key={page.day} day={page.day} there />
        </article>
      ) : null}
      {pages.data && day && !page && day !== today ? (
        <section className="lm-pp-book-part">
          <h3>{dayTitle(day, now)}</h3>
          <p className="lm-pp-book-quiet">{t("pp.book.page.none")}</p>
          <PageDeeds key={day} day={day} there={false} />
        </section>
      ) : null}
      {pages.data && !rows.some((p) => p.day === today) ? (
        <section className="lm-pp-book-part">
          <h3>{t("pp.book.page.none.today")}</h3>
          <p className="lm-pp-book-quiet">{t("pp.book.page.none.today.why")}</p>
          <PageDeeds day={today} there={false} />
        </section>
      ) : null}
      {rows.some((p) => p !== page) ? (
        <section className="lm-pp-book-pages" aria-label={t("pp.book.two.pages")}>
          {rows
            .filter((p) => p !== page)
            .map((p) => (
              <button key={p.day} type="button" onClick={() => setDay(p.day)}>
                <time dateTime={p.day}>{dayName(p.day, now)}</time>
                <span dir="auto">{beginningOf(p.page)}</span>
              </button>
            ))}
        </section>
      ) : null}
      {pages.data?.more ? (
        <div className="lm-pp-book-deeds">
          <button type="button" className="lm-pp-book-do" disabled={busy} onClick={() => (setBusy(true), void earlierPages().finally(() => setBusy(false)))}>
            {t(busy ? "pp.book.reading" : "pp.book.earlier")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
