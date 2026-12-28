// Covers (ADR NEXT-sp): a shelf of light for each kind, and the projects stand on it. Each has a flower of its own,
// engraved from its road: a petal for every step. What needs the person stands largest and in its own light, what moves
// is smaller, what sleeps smaller still, and what is over stands at the end of the shelf with its back to us, as books do.
// All the kinds are seen at once: the flowers are as tall as that allows, and grow when one is pointed at.

import { type CSSProperties, type RefObject, type SyntheticEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Flower } from "./Engraved";
import { inLetters, onLetters } from "../../theme/letters";
import { hueOf } from "./hue";
import type { Group, Item } from "./model";
import { type Board, heardOf, Name, Portfolio, useCarries } from "./parts";
import { groupWord, lifeWord, newWord, standWord, waitWord } from "./words";

export default function Two() {
  return (
    <Portfolio version="two" portrait={(item) => <Flower item={item} />}>
      {(board) => <Shelves board={board} />}
    </Portfolio>
  );
}

/** A flower that waits is at most and at least so tall, and is tried in such steps between. */
const TALL_MOST = 220;
const TALL_LEAST = 56;
const TALL_STEP = 6;
/** Where the least of them do not fit, her sentences go down to one line, and then are left for who points at one. */
const LEAN = ["", "line", "none"];

/** Which row each of these widths goes into: the first one with room for it, so that a wide kind leaves no hole that a
 *  narrow one after it could fill. */
export function rowsOf(widths: readonly number[], room: number, gap: number): number[] {
  const left: number[] = [];
  return widths.map((w) => {
    const at = left.findIndex((l) => l >= w + gap);
    if (at >= 0) {
      left[at]! -= w + gap;
      return at;
    }
    return left.push(room - w) - 1;
  });
}

/** The groups row by row, and the tallest flowers with which every row is on the page; with the least of them the page
 *  goes on under its end. */
function useFit(ref: RefObject<HTMLElement>, groups: readonly Group[]): readonly Group[] {
  const [rows, setRows] = useState<Record<string, number>>({});
  useLayoutEffect(() => {
    const el = ref.current;
    const list = el?.firstElementChild;
    if (!el || !list) return;
    let was = "";
    const fit = () => {
      const is = `${el.clientWidth} ${el.clientHeight}`;
      if (is === was || !el.clientWidth) return;
      was = is;
      const tall = (px: number) => el.style.setProperty("--lm-pp-tall", `${px}px`);
      tall(TALL_LEAST);
      el.setAttribute("data-reads", "");
      const { columnGap, paddingInlineStart, paddingInlineEnd } = getComputedStyle(list);
      const wide = new Map([...list.children].map((li) => [(li as HTMLElement).dataset.group ?? "", li.getBoundingClientRect().width]));
      el.removeAttribute("data-reads");
      const at = rowsOf(groups.map((g) => Math.ceil(wide.get(g.name) ?? 0)), el.clientWidth - parseFloat(paddingInlineStart) - parseFloat(paddingInlineEnd), parseFloat(columnGap));
      setRows(Object.fromEntries(groups.map((g, i) => [g.name, at[i]!])));
    };
    fit();
    const undo = onLetters(() => ((was = ""), fit()));
    if (typeof ResizeObserver === "undefined") return undo;
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => (undo(), watch.disconnect());
  }, [ref, groups]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fits = () => el.scrollHeight <= el.clientHeight;
    el.setAttribute("data-fits", "");
    for (const lean of LEAN) {
      el.dataset.lean = lean;
      for (let tall = TALL_MOST; ; tall = Math.max(TALL_LEAST, tall - TALL_STEP)) {
        el.style.setProperty("--lm-pp-tall", `${tall}px`);
        if (fits() || tall === TALL_LEAST) break;
      }
      if (fits()) break;
    }
    el.toggleAttribute("data-more", !fits());
    el.removeAttribute("data-fits");
  }, [ref, rows]);
  return useMemo(() => [...groups].sort((a, b) => (rows[a.name] ?? 0) - (rows[b.name] ?? 0)), [groups, rows]);
}

function Shelves({ board }: { board: Board }) {
  const ref = useRef<HTMLDivElement>(null);
  const groups = useFit(ref, board.groups);
  return (
    <div ref={ref} className="lm-pp-projects-two">
      <ul className="lm-pp-projects-two__shelves">
        {groups.map((group, i) => (
          <Shelf key={group.name} group={group} board={board} at={i} />
        ))}
      </ul>
    </div>
  );
}

/** So much room the words of a small one need beside it and under the shelf, in px. */
const SAYS_PX = 262;
const UNDER_PX = 150;
/** Near the side of the page they begin further back, and near its end they stand over it. */
function shift(e: SyntheticEvent<HTMLElement>): void {
  const box = e.currentTarget.getBoundingClientRect();
  const free = getComputedStyle(e.currentTarget).direction === "rtl" ? box.right : innerWidth - box.left;
  e.currentTarget.style.setProperty("--lm-pp-shift", `${Math.min(0, free - inLetters(SAYS_PX))}px`);
  const end = e.currentTarget.closest(".lm-pp-projects-two")?.getBoundingClientRect().bottom ?? 0;
  e.currentTarget.toggleAttribute("data-up", box.bottom + inLetters(UNDER_PX) > end);
}

function Shelf({ group, board, at }: { group: Group; board: Board; at: number }) {
  const [stands, over] = [group.items.filter((i) => i.life !== "over"), group.items.filter((i) => i.life === "over")];
  return (
    <li className="lm-pp-projects-two__shelf" data-group={group.name || undefined} style={{ "--lm-i": Math.min(at, 9) } as CSSProperties}>
      <h2 dir="auto">{groupWord(group.name)}</h2>
      <ul>
        {stands.map((item, i) => (
          <li key={item.id}>
            <Cover item={item} board={board} group={group.name} small={i > 0 && item.life === "asleep"} />
          </li>
        ))}
        {over.length ? (
          <li>
            <ul className="lm-pp-projects-two__spines">
              {over.map((item) => (
                <li key={item.id}>
                  <Spine item={item} board={board} group={group.name} />
                </li>
              ))}
            </ul>
          </li>
        ) : null}
      </ul>
    </li>
  );
}

function Cover({ item, board, group, small }: { item: Item; board: Board; group: string; small: boolean }) {
  const carry = useCarries();
  const how = [waitWord(item), newWord(item)].filter(Boolean).join(" · ") || lifeWord(item, board.now);
  return (
    <button
      type="button"
      className="lm-pp-projects-two__cover"
      data-project={item.id}
      data-life={item.life}
      data-small={small ? "" : undefined}
      aria-label={heardOf(item, how)}
      onPointerEnter={small ? shift : undefined}
      onFocus={small ? shift : undefined}
      onClick={(e) => board.open(item.id, e.currentTarget)}
      {...hueOf(item)}
      {...carry(item, group)}
    >
      <span className="lm-pp-projects-two__stage">
        <span data-flies="portrait">
          <Flower item={item} />
        </span>
        {small || !item.mark ? null : (
          <small>
            <bdi>{item.mark}</bdi>
          </small>
        )}
      </span>
      <span className="lm-pp-projects-two__words">
        <Words item={item} how={how} says={small || item.life === "waits"} marked={small} />
      </span>
    </button>
  );
}

/** Its name, how it stands with what stood in brackets, and her sentence where there is a reason to read it. */
function Words({ item, how, says, marked = true }: { item: Item; how: string; says: boolean; marked?: boolean }) {
  return (
    <>
      <Name item={{ name: item.name, mark: "" }} flies />
      <small>
        {how} {marked ? <bdi>{item.mark}</bdi> : null}
      </small>
      {says ? (
        <span className="lm-pp-projects-two__stand" dir={item.stand ? "auto" : undefined}>
          {standWord(item)}
        </span>
      ) : null}
    </>
  );
}

function Spine({ item, board, group }: { item: Item; board: Board; group: string }) {
  const carry = useCarries();
  const how = lifeWord(item, board.now);
  return (
    <button type="button" className="lm-pp-projects-two__spine" data-project={item.id} data-life={item.life} data-small="" aria-label={heardOf(item, how)} onPointerEnter={shift} onFocus={shift} onClick={(e) => board.open(item.id, e.currentTarget)} {...hueOf(item)} {...carry(item, group)}>
      <span className="lm-pp-projects-two__back" dir="auto">
        {item.name}
      </span>
      <span className="lm-pp-projects-two__words">
        <Words item={item} how={how} says />
      </span>
    </button>
  );
}
