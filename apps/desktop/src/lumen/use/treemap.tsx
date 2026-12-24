// The collage of a need's overview drawn as a treemap (COMPOSITION.md 5; UI night, COMPOSING.md): each priced
// line a flat tile whose area is its share of the money, the lines of one group side by side in one tint, the
// tiles parted by the panel's own ground. No tile is a card: no border, no shadow, no tag around its price,
// so the panel holds one surface and every figure on it is set the one way the page sets figures. A tile
// shows what fits it whole (its group and its picture give way first) and keeps the rest as its tooltip; it
// opens its line. A tile too small for its words and its price folds, with the other smallest, into one tile
// that says how many lines it holds and what they cost, and opens their list (UI night: tiles showing a
// price with no words, or nothing). A line whose chosen option has a picture shows it at the tile's head.
// The lines with no price are one quiet link that opens their list; with none priced, every line is a tile
// of one size, as on a board.

import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { OverviewSpec, OverviewTile, PictureRef } from "../../lib/contract";
import { andList } from "../locale/format";
import { t } from "../locale/t";
import { FOLD_FROM } from "../theme/layout";
import { useSize } from "./fit";
import { centsIn, figure } from "./format";
import "./treemap.css";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The worst aspect ratio of a row of areas laid along a side of `side` (Bruls, Huizing, van Wijk 2000). */
function worst(row: readonly number[], side: number): number {
  const sum = row.reduce((s, a) => s + a, 0);
  if (!sum || !side) return Infinity;
  const max = Math.max(...row);
  const min = Math.min(...row);
  return Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min));
}

/**
 * Boxes for `values` (any order, all above zero) that fill `box`, each with an area in proportion to its
 * value, as square as the squarified layout makes them; answered in the order given. Pure.
 */
export function squarify(values: readonly number[], box: Box): Box[] {
  const out: Box[] = new Array(values.length);
  const total = values.reduce((s, v) => s + Math.max(0, v), 0);
  if (!values.length || total <= 0 || box.w <= 0 || box.h <= 0) return values.map(() => ({ x: box.x, y: box.y, w: 0, h: 0 }));
  const scale = (box.w * box.h) / total;
  const order = values.map((v, i) => ({ i, a: Math.max(0, v) * scale })).sort((p, q) => q.a - p.a);
  let rest: Box = { ...box };
  let row: typeof order = [];
  const lay = (items: typeof order, last: boolean) => {
    const sum = items.reduce((s, p) => s + p.a, 0);
    const across = rest.w >= rest.h; // a row stands along the shorter side
    const thick = across ? (last ? rest.w : sum / rest.h) : last ? rest.h : sum / rest.w;
    let at = across ? rest.y : rest.x;
    for (const p of items) {
      const len = sum ? (p.a / sum) * (across ? rest.h : rest.w) : 0;
      out[p.i] = across ? { x: rest.x, y: at, w: thick, h: len } : { x: at, y: rest.y, w: len, h: thick };
      at += len;
    }
    rest = across ? { x: rest.x + thick, y: rest.y, w: rest.w - thick, h: rest.h } : { x: rest.x, y: rest.y + thick, w: rest.w, h: rest.h - thick };
  };
  for (const [k, p] of order.entries()) {
    const side = Math.min(rest.w, rest.h);
    if (!row.length || worst([...row.map((r) => r.a), p.a], side) <= worst(row.map((r) => r.a), side)) row.push(p);
    else {
      lay(row, false);
      row = [p];
    }
    if (k === order.length - 1) lay(row, true);
  }
  return out;
}

/** The tiles of a collage by group, each group's place first and its lines inside it: a box per tile in
 *  the order given, and each tile's group's index (for its tint). */
export function treemap(tiles: readonly { price: number; group?: string }[], box: Box): { boxes: Box[]; tint: number[] } {
  const groups: string[] = [];
  for (const tile of tiles) if (!groups.includes(tile.group ?? "")) groups.push(tile.group ?? "");
  const sums = groups.map((g) => tiles.filter((x) => (x.group ?? "") === g).reduce((s, x) => s + x.price, 0));
  const places = squarify(sums, box);
  const boxes: Box[] = new Array(tiles.length);
  groups.forEach((g, n) => {
    const inside = tiles.map((x, i) => ({ x, i })).filter(({ x }) => (x.group ?? "") === g);
    squarify(
      inside.map(({ x }) => x.price),
      places[n]!,
    ).forEach((b, k) => (boxes[inside[k]!.i] = b));
  });
  return { boxes, tint: tiles.map((x) => groups.indexOf(x.group ?? "")) };
}

/** The tints a collage's groups wear, in turn: the page's accent at rising strengths. */
const TINTS = 5;
/** A tile narrower or lower than this (px) shows nothing but its tooltip. */
const TINY = 34;

const money = (tile: OverviewTile, cents?: boolean) => (tile.price === undefined ? "" : figure(tile.price, tile.currency, undefined, cents));

/** Each tile shows what fits it whole: its picture steps aside first, then its group, then its words, then
 *  its price. Answers how many tiles lost their words or their price (or are too small for either). */
function fitTiles(el: HTMLElement): number {
  let short = 0;
  for (const tile of el.querySelectorAll<HTMLElement>(".lm-tm-tile")) {
    if (tile.dataset.tiny !== undefined) {
      short += 1;
      continue;
    }
    const parts = [...tile.querySelectorAll<HTMLElement>("[data-gives]")];
    for (const part of parts) part.hidden = false;
    const cut = () => tile.scrollHeight > tile.clientHeight + 1 || parts.some((w) => !w.hidden && w.scrollWidth > w.clientWidth + 1);
    for (const part of parts.sort((a, b) => Number(b.dataset.gives) - Number(a.dataset.gives))) {
      if (!cut()) break;
      part.hidden = true;
    }
    if (parts.some((w) => w.hidden && Number(w.dataset.gives) <= 2)) short += 1;
  }
  return short;
}

/** The id of the tile the smallest lines fold into. */
const OTHER = "~other";

/** The tiles drawn when the `fold` smallest fold into one: the rest in their order, then the fold, whose
 *  price is theirs added up when they share one currency. Only past `FOLD_FROM` lines, and never more
 *  than the smallest line named beside it: the wedding's "5 smaller lines €5,300" had stood the
 *  collage's second tile, its nine lines folded to four (UI night, the last critic). Pure. */
export function folded(tiles: readonly OverviewTile[], fold: number, label: (n: number) => string): { shown: OverviewTile[]; into: OverviewTile[] } {
  if (fold < 2 || tiles.length <= FOLD_FROM) return { shown: [...tiles], into: [] };
  const order = [...tiles].sort((a, b) => (a.price ?? 0) - (b.price ?? 0));
  const sumOf = (k: number) => order.slice(0, k).reduce((s, x) => s + (x.price ?? 0), 0);
  let n = Math.min(fold, tiles.length - 1);
  while (n >= 2 && sumOf(n) > (order[n]?.price ?? 0)) n--;
  if (n < 2) return { shown: [...tiles], into: [] };
  const into = order.slice(0, n);
  const currencies = new Set(into.map((x) => x.currency));
  const sum = into.reduce((s, x) => s + (x.price ?? 0), 0);
  const other: OverviewTile = { id: OTHER, label: label(n) };
  if (currencies.size === 1) {
    other.price = sum;
    if (into[0]!.currency) other.currency = into[0]!.currency;
  }
  return { shown: [...tiles.filter((x) => !into.includes(x)), other], into };
}

interface TreemapProps {
  spec: OverviewSpec;
  onOpen: (tile: OverviewTile) => void;
  onRest: (tile: OverviewTile) => void;
  picture: (picture: PictureRef) => ReactNode;
}

export function Treemap({ spec, onOpen, onRest, picture }: TreemapProps) {
  const lines = spec.tiles.filter((x) => !!x.item);
  const cents = centsIn([...spec.tiles.map((x) => x.price), spec.total]); // the collage's money in one style
  const costed = lines.filter((x) => x.price !== undefined && x.price > 0);
  const priced = costed.length ? costed : lines;
  const rest = lines.filter((x) => !priced.includes(x));
  const [ref, size] = useSize<HTMLDivElement>({ w: 640, h: 220 });
  // how many of the smallest lines fold into one tile, for this size and these lines: none at first, more
  // while a tile cannot show its words and its price whole
  const key = `${Math.round(size.w)}x${Math.round(size.h)}:${priced.map((x) => x.id).join(",")}`;
  const [fold, setFold] = useState({ key, n: 0 });
  const n = fold.key === key ? fold.n : 0;
  const { shown, into } = useMemo(() => (costed.length ? folded(priced, n, (k) => t("overview.tile.other", { n: k })) : { shown: priced, into: [] }), [priced, costed.length, n]);
  const laid = useMemo(
    () => treemap(shown.map((x) => ({ price: costed.length ? x.price ?? 0 : 1, group: x.id === OTHER ? OTHER : x.group })), { x: 0, y: 0, w: size.w, h: size.h }),
    [shown, costed.length, size.w, size.h],
  );
  // each tile shows what fits it whole, and a tile that cannot show its words and its price folds with the
  // smallest into one that can
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => {
      const short = fitTiles(el);
      const more = n < 2 ? Math.max(2, short) : n + short;
      // a fold the rule allows no further is left as it is: a tile too small then gives its words way
      if (short && costed.length && shown.length > 2 && folded(priced, more, String).into.length > into.length) setFold({ key, n: more });
    };
    fit();
    // the faces may still be loading: words measured in a fallback face are measured again in their own
    let live = true;
    void document.fonts?.ready.then(() => live && fit());
    return () => {
      live = false;
    };
  });
  return (
    <div className="lm-tm">
      <div ref={ref} className="lm-tm-area">
        <div ref={box} className="lm-tm-tiles" role="list" aria-label={spec.title}>
          {shown.map((tile, k) => {
            const b = laid.boxes[k] ?? { x: 0, y: 0, w: 0, h: 0 };
            const tiny = b.w < TINY || b.h < TINY;
            const other = tile.id === OTHER;
            const style = { insetInlineStart: b.x, insetBlockStart: b.y, inlineSize: b.w, blockSize: b.h, "--lm-tm-k": (laid.tint[k] ?? 0) % TINTS } as CSSProperties;
            const said = [tile.label, money(tile, cents)].filter(Boolean).join(" · ");
            const title = other ? t("overview.tile.other.title", { names: andList(into.map((x) => x.label)) }) : t("overview.tile.open", { name: tile.label });
            return (
              <div key={tile.id} role="listitem" className="lm-tm-cell" style={style}>
                <button
                  type="button"
                  className="lm-tm-tile"
                  data-tiny={tiny ? "" : undefined}
                  data-other={other ? "" : undefined}
                  data-picture={tile.picture ? "" : undefined}
                  title={title}
                  aria-label={said}
                  onClick={() => (other ? onRest(into[0]!) : onOpen(tile))}
                >
                  {tiny ? null : (
                    <>
                      {tile.picture ? (
                        <span className="lm-tm-pic" data-gives="4">
                          {picture(tile.picture)}
                        </span>
                      ) : null}
                      <i className="lm-tm-sp" aria-hidden="true" />
                      {tile.group ? (
                        <small className="lm-tm-group" data-gives="3" dir="auto">
                          {tile.group}
                        </small>
                      ) : null}
                      <span className="lm-tm-label" data-gives="2" dir="auto">
                        {tile.label}
                      </span>
                      {tile.price !== undefined ? (
                        <b className="lm-tm-price" data-gives="1">
                          {money(tile, cents)}
                        </b>
                      ) : null}
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>
      {rest.length ? (
        <button type="button" className="lm-link lm-tm-rest" title={t("overview.more.open")} onClick={() => onRest(rest[0]!)}>
          {t("overview.more", { n: rest.length })}
        </button>
      ) : null}
    </div>
  );
}
