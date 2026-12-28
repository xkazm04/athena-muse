// Paths (ADR NEXT-sp): the projects as roads that run through one moment. A band for each kind; from its name the lines
// go out to its projects, and every one of them passes now at the same place: what is done lies lit behind it, what is
// ahead is dotted. Amber stands where the road waits for the person. What sleeps and what is over lies folded in the
// name of its band, and unfolds there.

import { type CSSProperties, useLayoutEffect, useRef, useState } from "react";
import { t } from "../../locale/t";
import { type Group, type Item } from "./model";
import { type Board, heardOf, Name, Portfolio, useCarries } from "./parts";
import { foldWord, groupWord, lifeWord, newWord, standWord, waitWord, yearsOf } from "./words";

/** So many steps ahead have their words on the page, and one where many come: the talk has all of them. */
const AHEAD = 2;

export default function One() {
  return <Portfolio version="one">{(board) => <Paths board={board} />}</Portfolio>;
}

function Paths({ board }: { board: Board }) {
  const [open, setOpen] = useState<readonly string[]>([]);
  const folded = board.groups.filter((g) => g.items.some(isFolded));
  const all = folded.length > 0 && folded.every((g) => open.includes(g.name));
  let n = 0;
  return (
    <>
    <div className="lm-pp-projects-one__head" aria-hidden="true">
      <span />
      <span className="lm-pp-projects-one__path">
        <span />
        <span />
        <b>{t("pp.projects.now")}</b>
      </span>
    </div>
    <div className="lm-pp-projects-one">
      <ul className="lm-pp-projects-one__bands">
        {board.groups.map((group) => {
          const first = n;
          n += group.items.length;
          const is = board.finds || open.includes(group.name);
          return <Band key={group.name} group={group} board={board} first={first} open={is} onOpen={board.finds ? undefined : () => setOpen(is ? open.filter((x) => x !== group.name) : [...open, group.name])} />;
        })}
      </ul>
      {folded.length > 1 && !board.finds ? (
        <p className="lm-pp-projects-one__foot">
          <button type="button" className="lm-pp-projects__quiet" onClick={() => setOpen(all ? [] : folded.map((g) => g.name))}>
            {all ? t("pp.projects.fold.all") : t("pp.projects.unfold.all", { n: board.all.length })}
          </button>
        </p>
      ) : null}
    </div>
    </>
  );
}

const isFolded = (i: Item) => i.life === "asleep" || i.life === "over";

function Band({ group, board, first, open, onOpen }: { group: Group; board: Board; first: number; open: boolean; onOpen?: () => void }) {
  const ref = useRef<HTMLLIElement>(null);
  const awake = group.items.filter((i) => !isFolded(i));
  const rest = group.items.filter(isFolded);
  const rows = open ? [...awake, ...rest] : awake;
  const asleep = rest.filter((i) => i.life === "asleep").length;
  const all = foldWord(asleep, rest.length - asleep);
  const fold = open || !rest.length ? "" : rows.length ? t("pp.projects.rest", { n: rest.length }) : all;
  const wires = useWires(ref, `${rows.map((r) => r.id).join()} ${board.w}`);
  const name = groupWord(group.name);
  return (
    <li ref={ref} className="lm-pp-projects-one__band" data-group={group.name || undefined} data-bare={rows.length ? undefined : ""}>
      <button type="button" className="lm-pp-projects-one__kind" disabled={!rest.length || !onOpen} aria-expanded={rest.length && onOpen ? open : undefined} aria-label={rest.length && onOpen ? (open ? t("pp.projects.fold", { name }) : t("pp.projects.unfold", { name, what: all })) : undefined} onClick={onOpen}>
        <b dir="auto">{name}</b>
        {fold ? <small title={all}>{fold}</small> : null}
      </button>
      {rows.length ? (
        <>
          <svg className="lm-pp-projects-one__wires" aria-hidden="true">
            {wires.map((d, i) => (
              <path key={i} d={d} data-waits={rows[i + 1]?.waits ? "" : undefined} />
            ))}
          </svg>
          <ul className="lm-pp-projects-one__rows">
            {rows.map((item, i) => (
              <li key={item.id} style={{ "--lm-i": Math.min(first + i, 16) } as CSSProperties}>
                <Path item={item} board={board} group={group.name} />
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </li>
  );
}

function Path({ item, board, group }: { item: Item; board: Board; group: string }) {
  const carry = useCarries();
  const thin = isFolded(item);
  const now = item.steps[item.now];
  const ahead = item.steps.filter((s) => s.state === "ahead");
  const told = ahead.length > AHEAD + 1 ? 1 : AHEAD;
  const how = [waitWord(item), newWord(item)].filter(Boolean).join(" · ");
  const last = lifeWord(item, board.now);
  return (
    <button
      type="button"
      className="lm-pp-projects-one__path"
      data-project={item.id}
      data-life={item.life}
      aria-label={heardOf(item, how || last)}
      onClick={(e) => board.open(item.id, e.currentTarget)}
      {...carry(item, group)}
    >
      <span className="lm-pp-projects-one__words">
        <Name item={item} flies />
        <span className="lm-pp-projects-one__stand" dir={thin || !item.stand ? undefined : "auto"}>
          {item.life === "over" ? yearsOf(item) : thin ? last : standWord(item)}
        </span>
      </span>
      <span className="lm-pp-projects-one__done" data-none={item.done ? undefined : ""}>
        {item.steps.slice(0, item.done).map((s, i) => (
          <i key={i} data-state="done" title={s.text} />
        ))}
      </span>
      <span className="lm-pp-projects-one__road" data-none={item.steps.length ? undefined : ""} data-over={item.life === "over" ? "" : undefined}>
        <span className="lm-pp-projects-one__step" data-state="now">
          {thin ? null : <small>{how}</small>}
          <span dir="auto">{now?.text ?? (item.life === "over" ? last : item.steps.length ? "" : t("pp.projects.road.none"))}</span>
          <i data-state={item.life === "over" ? "over" : now ? "now" : "none"} />
        </span>
        {ahead.slice(0, told).map((s, i) => (
          <span key={i} className="lm-pp-projects-one__step" data-state="ahead">
            {thin ? null : <small>{i ? "" : t("pp.projects.then")}</small>}
            <span dir="auto">{s.text}</span>
            <i data-state="ahead" />
          </span>
        ))}
        {ahead.length > told ? (
          <span className="lm-pp-projects-one__more" title={t("pp.projects.road.more", { n: ahead.length - told })}>
            {ahead.slice(told).map((_, i) => (
              <i key={i} data-state="ahead" />
            ))}
          </span>
        ) : null}
      </span>
    </button>
  );
}

/** From the line a band's name stands on, one line goes down to each of its other rows. */
function useWires(ref: React.RefObject<HTMLLIElement>, key: string): string[] {
  const [wires, setWires] = useState<string[]>([]);
  useLayoutEffect(() => {
    const band = ref.current;
    if (!band) return;
    const draw = () => {
      const svg = band.querySelector("svg")?.getBoundingClientRect();
      const rows = [...band.querySelectorAll<HTMLElement>("[data-project]")];
      if (!svg?.width || !rows.length) return setWires([]);
      const ends = rows.map((r) => r.getBoundingClientRect().bottom - svg.top - 1);
      const rtl = getComputedStyle(band).direction === "rtl";
      const [from, to] = rtl ? [svg.width, 0] : [0, svg.width];
      const f = (v: number) => v.toFixed(1);
      setWires(ends.slice(1).map((y) => `M${from} ${f(ends[0]!)}C${f((from + to) / 2)} ${f(ends[0]!)} ${f((from + to) / 2)} ${f(y)} ${to} ${f(y)}`));
    };
    draw();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(draw);
    watch.observe(band);
    return () => watch.disconnect();
  }, [ref, key]);
  return wires;
}
