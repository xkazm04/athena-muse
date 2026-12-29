// Looking back on a day (ADR NEXT-sp): her page of it, large, is the explanation. Under it is what was done, one line for
// each project, and each line opens its things with why, what came of it and how it is taken back; what the two of them
// said and decided there stands with it. The river of days is a quiet strip beneath, and drawn wide the overview.

import { useCallback, useEffect, useMemo, useRef, type RefObject, useState } from "react";
import type { MemoryRow, Turn } from "../../../lib/contract";
import { useMain } from "../../../main/store";
import { motionStilled } from "../../../ui/look";
import { type Exchange, exchangesOf } from "../../../spread/model";
import { titleOf } from "../../locale/said";
import { isolated, t } from "../../locale/t";
import { openSheet } from "../../shell/state";
import { Facts } from "./facts";
import { DidRow, goTo, openPlace, PageDeeds, PageWords, turnTo, useEscape, usePlaceName, usePlaces, useVisit, Waiting } from "./kit";
import { came, type Day, dayAfter, dayKey, type Group, groupsOf, opensOn, PAGE_HOURS, spanOf } from "./model";
import { byPage, dayOfPage, followDay, moreOf, NO_DAY, readDay, useAthena, useDays } from "./store";
import { Passes } from "./Passes";
import { River } from "./River";
import { Talk } from "./Talk";
import { TidiedOn } from "./Tidy";
import { askedOf, DOT, dayTitle, lineOf, tellingOf, verdictOf, whatOf, whenOn } from "./words";

/** So many projects of a day have their line at once; the ones with less in them are one press away. */
const LINES = 7;
/** Of a day she wrote no page about, so many things are told in its place. */
const TELLING = 3;
/** Before the project of a line that came later in the evening, which may be in the day too. */
const LATE = "late:";
/** What is another one with the day: the river stays. */
const DAY = [".lm-ath-day", ".lm-ath-top", ".lm-ath-over"];
const FIRST = [...DAY, ".lm-ath-field"];
const IS_DAY = /^\d{4}-\d{2}-\d{2}$/;

interface DaysProps {
  root: RefObject<HTMLElement>;
  days: ReadonlyMap<string, Day>;
  now: number;
  /** What the address names: a day, or a page of her book ("p3"), or what waits there. */
  asked: string | undefined;
  turn: string | undefined;
}
export function Days({ root, days, now, asked, turn }: DaysProps) {
  const today = dayKey(now);
  const ready = useAthena((s) => (s.pages.data || s.pages.problem) && (s.sums.data || s.sums.problem));
  const active = useMain((s) => s.active);
  const [whole, setWhole] = useState(false);
  // what was found over the weeks is read on its day
  useEffect(() => {
    if (turn) setWhole(false);
  }, [turn]);
  const given = asked && IS_DAY.test(asked) ? (asked > today ? today : asked) : null;
  // an address of her book is led to its day once; what waits is signed where everything is signed
  useEffect(() => {
    if (!asked || IS_DAY.test(asked)) return;
    let live = true;
    if (asked === "waiting") openSheet();
    if (!/^p\d+$/.test(asked)) return turnTo({ in: "days" });
    dayOfPage(active, asked).then(
      (at) => live && turnTo(at ? { in: "days", id: at.day, turn: at.turn } : { in: "days" }),
      () => live && turnTo({ in: "days" }),
    );
    return () => void (live = false);
  }, [asked, active]);
  // the day it opens on does not change under the person's eyes, but for midnight
  const first = useRef<{ today: string; day: string } | null>(null);
  if (ready && first.current?.today !== today) first.current = { today, day: opensOn(days, today) };
  const day = given ?? (ready ? first.current!.day : null);
  useEscape(whole ? () => setWhole(false) : () => goTo(turn && day ? { in: "days", id: day } : {}));
  // the same for as long as it is open: the river is drawn from it
  const at = useRef({ day, turn });
  at.current = { day, turn };
  const onDay = useCallback((key: string) => {
    setWhole(false);
    if (key !== at.current.day || at.current.turn) turnTo({ in: "days", id: key });
  }, []);
  // the river comes with the first day there is
  const stood = useRef(false);
  useEffect(() => void (stood.current = !!day), [day]);
  const passes = <Passes root={root} now={whole ? "weeks" : (day ?? "")} of={stood.current ? DAY : FIRST} />;
  if (!day)
    return (
      <>
        {passes}
        <div className="lm-ath-day">
          <Waiting part={{ data: null, problem: "" }} />
        </div>
      </>
    );
  return (
    <>
      {passes}
      {whole ? (
        <nav className="lm-ath-top" aria-label={t("athena.days")}>
          <button type="button" className="lm-ath-do" onClick={() => setWhole(false)}>
            {t("athena.back")}
          </button>
        </nav>
      ) : (
        <OneDay key={day} day={day} today={today} now={now} turn={turn} onWeeks={() => setWhole(true)} />
      )}
      <River days={days} today={today} now={now} open={day} whole={whole} onDay={onDay} />
    </>
  );
}

interface OneProps {
  day: string;
  today: string;
  now: number;
  turn: string | undefined;
  onWeeks: () => void;
}
function OneDay({ day, today, now, turn, onWeeks }: OneProps) {
  const ref = useVisit();
  const hours = useAthena((s) => s.hours.data ?? PAGE_HOURS);
  const span = spanOf(day, hours);
  // what came after the hour of today's page is told by tomorrow's
  const evening = day === today && now >= span.to;
  const { read, groups, exchanges } = useDay(day, span);
  const next = dayAfter(day, 1);
  const late = useDay(next, spanOf(next, hours), evening);
  const said = useMemo(() => [...exchanges, ...late.exchanges], [exchanges, late.exchanges]);
  const at = turn ? said.findIndex((e) => e.person?.id === turn || e.reply?.id === turn) : -1;
  const x = said[at];
  const to = (by: 1 | -1) => {
    const next = said[at + by];
    return next && (() => turnTo({ in: "days", id: day, turn: turnOf(next).id }));
  };
  // back from what was said, the line it is in is open and the keyboard is on it
  const [open, setOpen] = useState<string | null>(null);
  const within = x ? (at < exchanges.length ? "" : LATE) + turnOf(x).space_id : null;
  useEffect(() => {
    if (within !== null) setOpen(within);
  }, [within]);
  const was = useRef(turn);
  useEffect(() => {
    if (was.current && !turn) {
      const line = ref.current?.querySelector<HTMLElement>(`[data-turn="${was.current}"]`);
      line?.focus({ preventScroll: true });
      line?.scrollIntoView?.({ block: "center" });
    } else if (turn && !was.current) ref.current?.focus({ preventScroll: true });
    was.current = turn;
  }, [turn, ref]);
  const { page, did, facts, talk, cards } = read;
  const parts = [page, did, facts, talk, cards];
  const reading = parts.some((p) => p.data === null && !p.problem);
  const problem = parts.find((p) => p.problem)?.problem ?? "";
  const written = page.data?.page ?? null;
  const telling = written || !page.data || !did.data ? [] : tellingOf(did.data.items, TELLING);
  return (
    <section ref={ref} tabIndex={-1} className="lm-ath-day" aria-label={dayTitle(day, now)}>
      <header>
        <button type="button" className="lm-ath-do" onClick={() => goTo(x ? { in: "days", id: day } : {})}>
          {t("athena.back")}
        </button>
        <h2>{dayTitle(day, now)}</h2>
        <nav aria-label={t(x ? "athena.talk" : "athena.days")}>
          <button type="button" className="lm-ath-do" data-hers="" disabled={!!x && !to(-1)} onClick={x ? to(-1) : () => turnTo({ in: "days", id: dayAfter(day, -1) })}>
            {t(x ? "athena.talk.before" : "athena.days.before")}
          </button>
          <button type="button" className="lm-ath-do" data-hers="" disabled={x ? !to(1) : day >= today} onClick={x ? to(1) : () => turnTo({ in: "days", id: dayAfter(day, 1) })}>
            {t(x ? "athena.talk.after" : "athena.days.after")}
          </button>
          <button type="button" className="lm-ath-do" data-hers="" onClick={onWeeks}>
            {t("athena.days.weeks")}
          </button>
        </nav>
      </header>
      <div className="lm-ath-scroll" key={x?.key ?? "day"}>
        {x ? (
          <Talk x={x} kept={keptOf([...(read.said.data ?? []), ...(late.read.said.data ?? [])], x.person?.id, x.reply?.id)} />
        ) : (
          <>
            {written ? <PageWords page={written} /> : null}
            {page.data && !written ? (
              <div className="lm-ath-unwritten">
                <p className="lm-ath-quiet">{t(day === today ? "athena.page.none.today" : "athena.page.none")}</p>
                {!reading && groups.length ? <PageDeeds key={day} day={day} there={false} /> : null}
              </div>
            ) : null}
            {telling.length ? (
              <div className="lm-ath-words" data-none="">
                {telling.map((i) => (
                  <p key={i.id} dir="auto">
                    {whatOf(i)}
                  </p>
                ))}
              </div>
            ) : null}
            <Lines groups={groups} day={day} open={open} onOpen={setOpen} />
            {did.data?.more ? (
              <div className="lm-ath-deeds">
                <button type="button" className="lm-ath-do" onClick={() => void moreOf(day)}>
                  {t("athena.days.more")}
                </button>
              </div>
            ) : null}
            {reading ? null : <TidiedOn day={day} />}
            {reading || problem ? <Waiting part={{ data: null, problem }} again={() => void readDay(day)} /> : !groups.length && !written && read.tidied.data?.length === 0 ? <p className="lm-ath-quiet">{t("athena.days.bare")}</p> : null}
            {late.groups.length ? (
              <section className="lm-ath-part" data-later="">
                <h3>{t("athena.days.later")}</h3>
                <Lines groups={late.groups} day={day} open={open?.startsWith(LATE) ? open.slice(LATE.length) : null} onOpen={(space) => setOpen(space === null ? null : LATE + space)} />
              </section>
            ) : null}
            {written && !reading ? <PageDeeds key={day} day={day} there /> : null}
          </>
        )}
      </div>
    </section>
  );
}

/** The turn an exchange is known by: what was asked, or what she said first. */
const turnOf = (x: Exchange): Turn => (x.person ?? x.reply)!;
const keptOf = (rows: readonly MemoryRow[], ...turns: (string | undefined)[]) => rows.find((r) => r.turn_id && turns.includes(r.turn_id));

/** A day as it was read, gathered by project. */
function useDay(day: string, { from }: { from: number }, on = true) {
  const read = useDays((s) => (on && s[day]) || NO_DAY);
  // its bounds move with the hour of her page
  useEffect(() => (on ? followDay(day) : undefined), [day, from, on]);
  const exchanges = useMemo(() => exchangesOf(read.talk.data ?? []), [read.talk.data]);
  const groups = useMemo(() => {
    return groupsOf({ did: read.did.data?.items ?? [], facts: read.facts.data ?? [], talk: exchanges, cards: read.cards.data ?? [] });
  }, [read.did.data, read.facts.data, exchanges, read.cards.data]);
  return { read, groups, exchanges };
}

interface LinesProps {
  groups: readonly Group[];
  day: string;
  open: string | null;
  onOpen: (space: string | null) => void;
}
function Lines({ groups, day, open, onOpen }: LinesProps) {
  const [all, setAll] = useState(false);
  if (!groups.length) return null;
  const shown = all || groups.length <= LINES + 1 || groups.slice(LINES).some((g) => g.space === open) ? groups : groups.slice(0, LINES);
  return (
    <ul className="lm-ath-groups" aria-label={t("athena.days.did")}>
      {shown.map((g) => (
        <Line key={g.space || "us"} group={g} day={day} open={open === g.space} onOpen={(on) => onOpen(on ? g.space : null)} />
      ))}
      {shown.length < groups.length ? (
        <li>
          <button type="button" className="lm-ath-do" onClick={() => setAll(true)}>
            {t("athena.days.others", { n: groups.length - shown.length })}
          </button>
        </li>
      ) : null}
    </ul>
  );
}

/** One project's day: where, and what in a few words. Opened, all of it. */
function Line({ group, day, open, onOpen }: { group: Group; day: string; open: boolean; onOpen: (open: boolean) => void }) {
  const project = usePlaces().find((p) => p.id === group.space);
  const name = usePlaceName(group.space);
  const [idle, setIdle] = useState(false);
  const { needs, rest } = lineOf(group);
  const things = came(group.did);
  const shown = idle || !things.length ? group.did : things;
  const looks = group.did.length - things.length;
  const card = useMain((s) => (needs ? s.waiting.find((c) => c.space_id === group.space) : undefined));
  // what a press opened is seen, also when its line was the last one in the window
  const ref = useRef<HTMLLIElement>(null);
  const pressed = useRef(false);
  useEffect(() => {
    if (pressed.current && open) ref.current?.scrollIntoView?.({ block: "nearest", behavior: motionStilled() ? "auto" : "smooth" });
    pressed.current = false;
  }, [open]);
  return (
    <li ref={ref} className="lm-ath-group" data-space={group.space || "us"} data-open={open || undefined}>
      <button type="button" className="lm-ath-group__line" aria-expanded={open} onClick={() => ((pressed.current = true), onOpen(!open))}>
        <b>
          <bdi>{group.space ? (name) : t("athena.days.us")}</bdi>
        </b>
        {open ? null : (
          <span>
            {needs ? <em>{needs}</em> : null}
            {needs && rest ? DOT : null}
            {rest}
          </span>
        )}
      </button>
      {open ? (
        <div className="lm-ath-group__all">
          {shown.length ? (
            <ul>
              {shown.map((i) => (
                <DidRow key={i.id} item={i} day={day} />
              ))}
            </ul>
          ) : null}
          <Facts facts={group.facts} label={t(group.space ? "athena.projects" : "athena.you")} />
          {group.cards.length ? (
            <ul className="lm-ath-lines" aria-label={t("athena.card")}>
              {group.cards.map((c) => (
                <li key={c.id} className="lm-ath-line">
                  <bdi>{titleOf(c)}</bdi>
                  <small>{[verdictOf(c), c.resolved ? whenOn(c.resolved, day) : "", c.outcome ? isolated(c.outcome) : ""].filter(Boolean).join(" · ")}</small>
                </li>
              ))}
            </ul>
          ) : null}
          {group.talk.length ? (
            <ul className="lm-ath-lines" aria-label={t("athena.talk")}>
              {group.talk.map((x) => (
                <li key={x.key}>
                  <button type="button" className="lm-ath-line" data-turn={turnOf(x).id} onClick={() => goTo({ in: "days", id: byPage()(Date.parse(turnOf(x).created)), turn: turnOf(x).id })}>
                    <span dir="auto">{askedOf(x)}</span>
                    <small>{whenOn(turnOf(x).created, day)}</small>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="lm-ath-deeds">
            {card ? (
              <button type="button" className="lm-ath-do" onClick={() => openSheet(card.id)}>
                {t("athena.did.waits")}
              </button>
            ) : null}
            {project ? (
              <button type="button" className="lm-ath-do" data-hers="" onClick={() => openPlace(project)}>
                {t("athena.project.open")}
              </button>
            ) : null}
            {things.length && looks ? (
              <button type="button" className="lm-ath-do" aria-pressed={idle} onClick={() => setIdle((i) => !i)}>
                {t(idle ? "athena.did.idle.hide" : "athena.did.idle")}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </li>
  );
}
