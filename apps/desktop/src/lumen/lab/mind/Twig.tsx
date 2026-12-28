// One name of the map, on its line: the middle, an area, or a decision with what it says under it once it is read. Where it
// stands is written by stage.ts, never here.

import { memo, type CSSProperties, type ReactNode } from "react";
import { t } from "../../locale/t";
import type { WordsSize } from "./arrange";
import { ABOUT, DRAFT, TYPE, spacingOf, type Type } from "./size";
import type { Twig as Leaf } from "./tree";

export interface Hand {
  press: (id: string) => void;
  unfold: (id: string) => void;
  add: (id: string) => void;
}
interface TwigProps {
  twig: Leaf;
  size: WordsSize;
  letters: number;
  /** The page reads from right to left: the map is seen as in a mirror, and its words are not. */
  flip: boolean;
  /** It stands on the map now, and is not folded away. */
  there: boolean;
  /** Px from its top to where the number at its end stands; null when nothing hangs on it. */
  hidden: number | null;
  forks: boolean;
  /** An area whose branch leaves the middle upwards or downwards. */
  rises: boolean;
  level: number;
  /** The keyboard's place. */
  stop: boolean;
  dim: boolean;
  open: boolean;
  /** The person is dragging or has dragged it from its place. */
  moved: boolean;
  hand: Hand;
  may: boolean;
  note?: ReactNode;
}

const lettersOf = (type: Type, text: string, letters: number, spaced: boolean): CSSProperties => ({ fontSize: type.size * letters, lineHeight: type.line, fontWeight: type.weight, letterSpacing: `${spacingOf(text, type, spaced)}em` });

export const Twig = memo(function Twig({ twig, size, letters, flip, there, hidden, forks, rises, level, stop, dim, open, moved, hand, may, note }: TwigProps) {
  const { id, kind, name, text, draft, side } = twig;
  const out = side > 0 !== flip ? "right" : "left";
  const at = { [out === "right" ? "left" : "right"]: size.w + 7 } as CSSProperties;
  return (
    <div
      className="lm-mind-n"
      data-twig={id}
      data-kind={kind}
      data-out={kind === "heart" ? undefined : out}
      data-rises={rises || undefined}
      data-draft={draft || undefined}
      data-gone={!there || undefined}
      data-dim={dim || undefined}
      data-open={open || undefined}
      data-moved={moved || undefined}
      data-area-hue={kind === "heart" || kind === "ask" ? undefined : ""}
      style={{ left: 0, width: size.w, "--lm-hue": twig.hue } as CSSProperties}
      {...(there ? {} : { inert: "" })}
    >
      <div
        className="lm-mind-name"
        role="treeitem"
        aria-level={level}
        aria-expanded={hidden === null ? undefined : hidden === 0 || forks}
        aria-selected={open}
        tabIndex={stop ? 0 : -1}
        dir="auto"
        data-hold=""
        style={{ ...lettersOf(TYPE[kind], name, letters, !flip), ...(kind === "heart" ? {} : { width: size.tw }) }}
        onClick={() => hand.press(id)}
      >
        {draft && <i aria-hidden="true" />}
        <span>{name}</span>
        {/* the sign before it keeps the last letter of an Arabic name from joining it */}
        {draft && <em style={{ fontSize: DRAFT.size * letters, fontWeight: DRAFT.weight }}>{`\u200c${t("lab.is.draft")}`}</em>}
      </div>
      {kind === "area" && text && (
        <p className="lm-mind-about" dir="auto" style={lettersOf(ABOUT, text, letters, !flip)}>
          {text}
        </p>
      )}
      {hidden !== null && kind !== "heart" && (
        <button type="button" dir="ltr" className="lm-mind-more" data-less={hidden ? undefined : ""} tabIndex={-1} aria-hidden="true" style={{ ...at, top: size.th - (forks ? 22 : 9) }} onClick={() => hand.unfold(id)}>
          {hidden ? t("lab.mind.more", { n: hidden }) : t("lab.mind.less")}
        </button>
      )}
      {may && !open && (kind === "area" || kind === "one" || kind === "sub") && (
        <button type="button" className="lm-mind-more" data-less="" tabIndex={-1} aria-hidden="true" style={{ ...at, top: size.th + 8 }} onClick={() => hand.add(id)}>
          {t("lab.mind.add")}
        </button>
      )}
      {note}
    </div>
  );
});
