// Looking back on a day (ADR 0197): her page of it, large, is the explanation. Under it, or beside it where there is room,
// is what was done, one line for each project, and each line opens its things with why, what came of it and how it is taken
// back; what the two of them said and decided there stands with it. Every way to show the days opens one as this.

import { useEffect, useMemo, useRef, useState } from "react";
import type { MemoryRow, Turn } from "../../../lib/contract";
import { useMain } from "../../../main/store";
import { motionStilled } from "../../../ui/look";
import { type Exchange, exchangesOf } from "../../partner/exchanges";
import { titleOf } from "../../locale/said";
import { isolated, t } from "../../locale/t";
import { openSheet } from "../../shell/state";
import { Facts } from "./facts";
import { DidRow, goTo, openPlace, PageDeeds, PageWords, turnTo, usePlaceName, usePlaces, Waiting } from "./kit";
import { came, dayAfter, type Group, groupsOf, PAGE_HOURS, spanOf } from "./model";
import { askAbout, dayRef } from "./open";
import { byPage, followDay, moreOf, NO_DAY, readDay, useAthena, useDays } from "./store";
import { Talk } from "./Talk";
import { TidiedOn } from "./Tidy";
import { askedOf, DOT, dayTitle, lineOf, tellingOf, verdictOf, whatOf, whenOn } from "./words";

/** So many projects of a day have their line at once; the ones with less in them are one press away. */
const LINES = 7;
/** Of a day she wrote no page about, so many things are told in its place. */
const TELLING = 3;
/** Before the project of a line that came later in the evening, which may be in the day too. */
const LATE = "late:";

interface OneProps {
  day: string;
  today: string;
  now: number;
  turn: string | undefined;
  /** Another day in its place. */
  onDay: (key: string) => void;
  /** Where it was opened over something: how it is closed. */
  onClose?: () => void;
}
export function OneDay({ day, today, now, turn, onDay, onClose }: OneProps) {
  const ref = useRef<HTMLElement>(null);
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
        <h2>{dayTitle(day, now)}</h2>
        <nav aria-label={t(x ? "athena.talk" : "athena.days")}>
          {x ? (
            <button type="button" className="lm-ath-do" onClick={() => goTo({ in: "days", id: day })}>
              {t("athena.talk.day")}
            </button>
          ) : (
            <button type="button" className="lm-ath-do" onClick={() => askAbout(dayRef(day))}>
              {t("athena.days.ask")}
            </button>
          )}
          <Step back label={t(x ? "athena.talk.before" : "athena.days.before")} onGo={x ? to(-1) : () => onDay(dayAfter(day, -1))} />
          <Step label={t(x ? "athena.talk.after" : "athena.days.after")} onGo={x ? to(1) : day < today ? () => onDay(dayAfter(day, 1)) : undefined} />
          {onClose ? (
            <button type="button" className="lm-ath-step" aria-label={t("athena.days.close")} title={t("athena.days.close")} onClick={onClose}>
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="m5.5 5.5 9 9m0-9-9 9" />
              </svg>
            </button>
          ) : null}
        </nav>
      </header>
      <div className="lm-ath-scroll" key={x?.key ?? "day"}>
        {x ? (
          <Talk x={x} kept={keptOf([...(read.said.data ?? []), ...(late.read.said.data ?? [])], x.person?.id, x.reply?.id)} />
        ) : (
          <>
            <div className="lm-ath-half">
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
              {written && !reading ? <PageDeeds key={day} day={day} there /> : null}
            </div>
            <div className="lm-ath-half">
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
            </div>
          </>
        )}
      </div>
    </section>
  );
}

/** To the one before, or the next one; still where there is none. */
export function Step({ back, label, onGo }: { back?: boolean; label: string; onGo?: () => void }) {
  return (
    <button type="button" className="lm-ath-step" aria-label={label} title={label} disabled={!onGo} onClick={onGo}>
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path d={back ? "M12.5 4.5 7 10l5.5 5.5" : "M7.5 4.5 13 10l-5.5 5.5"} />
      </svg>
    </button>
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
    <li ref={ref} className="lm-ath-group" data-ref={group.space ? name : undefined} data-space={group.space || "us"} data-open={open || undefined}>
      <button type="button" className="lm-ath-group__line" aria-expanded={open} onClick={() => ((pressed.current = true), onOpen(!open))}>
        <b>
          <bdi>{group.space ? name : t("athena.days.us")}</bdi>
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
