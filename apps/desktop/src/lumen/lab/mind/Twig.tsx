// One name of the map, on its line: the middle, an area, or a decision with what it says under it once it is read. Where it
// stands is written by stage.ts, never here.

import { memo, type CSSProperties, type ReactNode } from "react";
import { LAB_LOOSE } from "../../../lib/contract";
import { hinted } from "./Note";
import { t } from "../../locale/t";
import type { WordsSize } from "./arrange";
import { ABOUT, ASKS, DRAFT, MORE, SMALL, TYPE, spacingOf, wordOf, type Type } from "./size";
import type { Twig as Leaf } from "./tree";

export interface Hand {
  press: (id: string) => void;
  unfold: (id: string) => void;
  add: (id: string) => void;
  /** It stands in the middle, with what is in it around it. */
  into: (id: string) => void;
  /** She offers a place for each of what belongs nowhere yet. */
  sort: () => void;
  /** Takes or leaves the part of what she would change that stands here. */
  part: (part: string, take: boolean) => void;
}
interface TwigProps {
  twig: Leaf;
  size: WordsSize;
  letters: number;
  /** The page reads from right to left: the map is seen as in a mirror, and its words are not. */
  flip: boolean;
  /** It stands on the map now, and is not folded away. */
  there: boolean;
  /** How many more hang on it and are folded away; null when nothing hangs on it. */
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
  /** Nobody saw it yet. */
  fresh: boolean;
  /** She is speaking of it, or the person asked where it is. */
  spoken: boolean;
  hand: Hand;
  may: boolean;
  /** There is more in it than what hangs right on it. */
  deep: boolean;
  note?: ReactNode;
}

const lettersOf = (type: Type, text: string, letters: number, spaced: boolean): CSSProperties => ({ fontSize: type.size * letters, lineHeight: type.line, fontWeight: type.weight, letterSpacing: `${spacingOf(text, type, spaced)}em` });

export const Twig = memo(function Twig({ twig, size, letters, flip, there, hidden, forks, rises, level, stop, dim, open, moved, fresh, spoken, hand, may, deep, note }: TwigProps) {
  const { id, kind, name, text, draft, side, sign } = twig;
  const word = wordOf(twig, { draft: t("lab.is.draft"), idea: t("lab.is.idea"), open: t("lab.is.open"), empty: t("lab.is.empty"), apart: (tool) => t("lab.is.apart", { tool }) });
  // an idea is a thought of hers and waits for nobody
  const waits = !!sign || draft || !!twig.open || !!twig.apart;
  // said where one points at it, and not at every name
  const none = (kind === "one" || kind === "sub") && !twig.carries && !twig.kids.length && !twig.empty && !twig.open && !twig.apart && sign?.how !== "comes";
  const out = side > 0 !== flip ? "right" : "left";
  const at = { [out === "right" ? "left" : "right"]: size.w + MORE.from } as CSSProperties;
  return (
    <div
      className="lm-mind-n"
      data-twig={id}
      data-kind={kind}
      data-out={kind === "heart" ? undefined : out}
      data-rises={rises || undefined}
      data-draft={waits || undefined}
      data-sign={sign?.how}
      data-empty={twig.empty || undefined}
      data-fresh={fresh || undefined}
      data-spoken={spoken || undefined}
      data-gone={!there || undefined}
      data-dim={dim || undefined}
      data-open={open || undefined}
      data-moved={moved || undefined}
      data-loose={id === LAB_LOOSE || twig.up === LAB_LOOSE || undefined}
      data-area-hue={kind === "heart" || kind === "ask" || sign?.how === "comes" ? undefined : ""}
      style={{ left: 0, width: size.w, "--lm-hue": twig.hue } as CSSProperties}
      {...(there ? {} : { inert: "" })}
    >
      <div
        className="lm-mind-name"
        role="treeitem"
        aria-level={level}
        aria-expanded={hidden === null ? undefined : hidden === 0 || forks}
        aria-selected={open}
        aria-description={twig.most ? t("lab.mind.carries", { n: twig.carries }) : none ? t("lab.mind.carries.zero") : undefined}
        tabIndex={stop ? 0 : -1}
        dir="auto"
        data-hold=""
        style={{ ...lettersOf(TYPE[kind], name, letters, !flip), ...(kind === "heart" ? {} : { width: size.tw }) }}
        onClick={() => hand.press(id)}
      >
        {kind === "ask" && (
          <small style={{ fontSize: SMALL * letters, lineHeight: `${ASKS * letters}px` }}>
            <i aria-hidden="true" />
            {t("lab.mind.asks")}
          </small>
        )}
        {(waits || kind === "idea") && <i aria-hidden="true" data-idea={waits ? undefined : ""} />}
        <span>{name}</span>
        {/* the sign before it keeps the last letter of an Arabic name from joining it */}
        {word && <em style={{ fontSize: DRAFT.size * letters, fontWeight: DRAFT.weight }}>{`\u200c${word}`}</em>}
      </div>
      {id === LAB_LOOSE && (
        <button type="button" className="lm-mind-about lm-mind-sort" dir="auto" tabIndex={stop ? 0 : -1} style={lettersOf(ABOUT, text, letters, !flip)} onClick={() => hand.sort()}>
          {text}
        </button>
      )}
      {kind === "area" && id !== LAB_LOOSE && text && (
        <p className="lm-mind-about" dir="auto" style={lettersOf(ABOUT, text, letters, !flip)}>
          {text}
        </p>
      )}
      {/* on the card it is said whole */}
      {twig.most && !open && (
        <p className="lm-mind-about" aria-hidden="true" style={lettersOf(ABOUT, "", letters, !flip)}>
          {t("lab.mind.carries", { n: twig.carries })}
        </p>
      )}
      {none && !open && !sign?.part && (
        <p className="lm-mind-about lm-mind-none" aria-hidden="true" style={{ ...lettersOf(ABOUT, "", letters, !flip), top: size.th }}>
          {t("lab.mind.carries.zero")}
        </p>
      )}
      {sign?.part && (
        <div className="lm-mind-takes" data-panel="">
          {([true, false] as const).map((take) => (
            <button key={String(take)} type="button" aria-label={t(take ? "lab.offer.take.of" : "lab.offer.leave.of", { name })} onClick={() => hand.part(sign.part!, take)}>
              {t(take ? "lab.offer.take" : "lab.offer.leave")}
            </button>
          ))}
        </div>
      )}
      {hidden !== null && kind !== "heart" && (
        <button type="button" className="lm-mind-more" data-less={hidden ? undefined : ""} tabIndex={-1} aria-hidden="true" style={{ ...at, top: size.th - (forks ? 22 : 9) }} onClick={() => hand.unfold(id)}>
          {hidden ? t("lab.mind.more", { n: hidden }) : t("lab.mind.less")}
        </button>
      )}
      {may && !open && !twig.empty && !sign?.part && sign?.how !== "comes" && (kind === "heart" || kind === "area" || kind === "one" || kind === "sub") && (
        <button type="button" className="lm-mind-more" data-less="" tabIndex={-1} aria-hidden="true" style={{ ...at, top: size.th + (hidden && !forks ? 22 : 8) }} title={hinted(t("lab.mind.add"), "Insert").title} onClick={() => hand.add(id)}>
          {t("lab.mind.add")}
        </button>
      )}
      {deep && !open && (
        <button type="button" className="lm-mind-more lm-mind-into" data-less="" tabIndex={-1} aria-hidden="true" style={{ ...at, top: size.th - (forks ? 22 : 9) - 20 }} title={hinted(t("lab.inside.of", { name }), "O").title} onClick={() => hand.into(id)}>
          {t("lab.inside.go")}
        </button>
      )}
      {note}
    </div>
  );
});
