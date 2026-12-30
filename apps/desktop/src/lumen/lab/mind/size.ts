// How large the words of a branch are, counted before they are drawn: a name breaks into lines of about the same length and
// is as wide as its longest one, so its line is as long as its words. What is drawn is given exactly this width. Pure.

import { piecesOf, type Measure, type Text } from "../text";
import type { Sizes, WordsSize } from "./arrange";
import type { Tree, Twig, TwigKind } from "./tree";

export interface Type {
  size: number;
  line: number;
  weight: number;
  /** Between letters, in ems. */
  spacing: number;
  /** The widest it gets before it breaks. */
  most: number;
}
export const TYPE: Record<TwigKind, Type> = {
  heart: { size: 41, line: 1.12, weight: 470, spacing: -0.02, most: 288 },
  area: { size: 28, line: 1.14, weight: 500, spacing: -0.018, most: 215 },
  one: { size: 18, line: 1.27, weight: 540, spacing: -0.01, most: 205 },
  sub: { size: 16.5, line: 1.3, weight: 430, spacing: -0.006, most: 215 },
  idea: { size: 16.5, line: 1.3, weight: 430, spacing: -0.006, most: 215 },
  ask: { size: 20, line: 1.27, weight: 470, spacing: -0.014, most: 330 },
};
/** The smallest letters of the map: 13.2 px where the app itself brings somebody nearest to the whole of it, at 0.8. */
export const SMALL = 16.5;
export const ABOUT: Type = { size: SMALL, line: 1.34, weight: 400, spacing: -0.006, most: 250 };
/** From an area's name to what it is about. */
const UNDER = 10;
/** What the middle keeps free round its words, and the word above a question. */
const HEART_PAD = { x: 6, y: 21 };
export const ASKS = 24;
/** "Take" and "Leave" under what she would change: how high the row is, and how wide at least. */
export const TAKES = { h: 36, w: 150 };
/** What waits for the person has a bead before its name, and the word for it after: its letters, and what lies between. */
export const DRAFT = { bead: 16, size: SMALL, weight: 430, gap: 0.5 };

/** Letters that join are never spaced, and spacing is set for a whole name: one with a word of them in it has none. In an
 *  Arabic window nothing has (fonts.css). */
export const spacingOf = (text: string, type: Type, spaced: boolean): number => (!spaced || /\p{Script=Arabic}/u.test(text) ? 0 : type.spacing);

/** Filled as a browser does: how many lines, and how wide the widest is, in ems. */
function fill(text: Text, width: number): { lines: number; widest: number } {
  let [lines, used, widest] = [1, 0, 0];
  for (const p of text) {
    if (used && used + p.space + p.width > width) {
      lines += 1;
      used = p.width;
    } else used += (used ? p.space : 0) + p.width;
    widest = Math.max(widest, used);
  }
  return { lines, widest };
}
/** As few lines as fit in `width` ems, and those as even as they get. */
export function evenly(text: Text, width: number): { lines: number; widest: number } {
  const most = fill(text, width);
  if (most.lines === 1) return most;
  let [low, high] = [0, width];
  for (let i = 0; i < 14; i++) {
    const m = (low + high) / 2;
    const f = fill(text, m);
    // a word wider than that would stand out
    if (f.lines <= most.lines && f.widest <= m) high = m;
    else low = m;
  }
  return high < width ? fill(text, high) : most;
}

/** The word after its name: what would become of it, that it is an idea, or that it waits. */
export const wordOf = (t: Pick<Twig, "sign" | "kind" | "draft" | "open" | "empty" | "apart">, says: Says): string => t.sign?.word ?? (t.kind === "idea" ? says.idea : t.open ? (says.open ?? "") : t.apart ? (says.apart?.(t.apart) ?? "") : t.empty ? (says.empty ?? "") : t.draft ? says.draft : "");
export interface Says {
  draft: string;
  idea: string;
  open?: string;
  empty?: string;
  apart?: (tool: string) => string;
  /** What stands at a branch that is folded, and under one of the few most rests on. */
  more?: (n: number) => string;
  carries?: (n: number) => string;
}
/** "5 more": its letters, what its button keeps round them, and how far it stands from the name and from the branch. */
export const MORE = { weight: 460, pad: 4, from: 7, to: 4 };

/** `says`: the words for what waits. `letters`: how much larger the person has them. `spaced`: the window spaces letters. */
export function sizesOf(tree: Tree, measure: Measure, says: Says, letters = 1, spaced = true): Sizes {
  const out = new Map<string, WordsSize>();
  for (const t of tree.twigs.values()) {
    const type = TYPE[t.kind];
    const size = type.size * letters;
    let pieces = piecesOf(t.name, type.weight, measure, spacingOf(t.name, type, spaced));
    const said = wordOf(t, says);
    if (said && pieces.length) {
      const [bead, word] = [DRAFT.bead / size, ((measure(said, DRAFT.weight) + DRAFT.gap) * DRAFT.size * letters) / size];
      pieces = pieces.map((p, i) => ({ ...p, width: p.width + (i ? 0 : bead) + (i === pieces.length - 1 ? word : 0) }));
    }
    const name = evenly(pieces, (type.most * letters) / size);
    const tw = Math.ceil(name.widest * size + 1);
    const th = Math.round(name.lines * size * type.line);
    if (t.kind === "heart") out.set(t.id, { w: (name.lines > 1 ? Math.round(type.most * letters) : tw) + 2 * HEART_PAD.x, h: th + 2 * HEART_PAD.y, tw, th });
    else if (t.kind === "ask") out.set(t.id, { w: Math.round(type.most * letters), h: th + ASKS * letters, tw: Math.round(type.most * letters), th: th + ASKS * letters });
    else if (t.kind === "area" && t.text) {
      const about = fill(piecesOf(t.text, ABOUT.weight, measure, spacingOf(t.text, ABOUT, spaced)), ABOUT.most / ABOUT.size);
      const w = about.lines > 1 ? Math.round(ABOUT.most * letters) : Math.ceil(about.widest * ABOUT.size * letters + 1);
      out.set(t.id, { w: Math.max(tw, w), h: Math.round(th + UNDER + about.lines * ABOUT.size * letters * ABOUT.line), tw, th });
    } else out.set(t.id, { w: tw, h: th, tw, th });
    if (t.most && says.carries) {
      const had = out.get(t.id)!;
      const w = Math.ceil(measure(says.carries(t.carries), ABOUT.weight) * ABOUT.size * letters + 1);
      out.set(t.id, { ...had, w: Math.max(had.w, w), h: Math.round(had.h + UNDER + ABOUT.size * letters * ABOUT.line) });
    }
    if (t.below && t.kind !== "heart" && says.more) {
      // one and two have words of their own in some languages
      const widest = Math.max(...[1, 2, t.below].filter((n) => n <= t.below).map((n) => measure(says.more!(n), MORE.weight)));
      out.set(t.id, { ...out.get(t.id)!, more: Math.ceil(widest * SMALL * letters) + MORE.from + 2 * MORE.pad + MORE.to });
    }
    if (t.sign?.part) {
      const had = out.get(t.id)!;
      out.set(t.id, { ...had, w: Math.max(had.w, TAKES.w * letters), h: had.h + TAKES.h * letters });
    }
  }
  return out;
}
