// The cards that hang from the line: one thing to choose on each. They answer to the hand, to the keyboard and
// to what is being said, and the line bends over the one that is meant.

import { useLayoutEffect, useRef } from "react";
import { numberFormat } from "../../locale/format";
import { t } from "../../locale/t";
import type { Meeting } from "../talk";
import type { CardView, Deck, Hanging } from "../view";
import { Engraving, Mark } from "./marks";
import { dirFor, nth } from "./part";
import { Score } from "./Score";
import { shapeOf } from "./waves";

/** What a card tells the conversation about the hand. By keyboard it counts only while somebody goes by keys. */
const touch = (meeting: Meeting | null, id: string) => ({
  onPointerEnter: () => meeting?.over(id),
  onPointerLeave: () => meeting?.over(null),
  onFocus: () => meeting?.view.getState().keys && meeting.over(id, true),
  onBlur: () => meeting?.over(null),
});

/** Its state on the page, as the stylesheet reads it. */
const stateOf = (hanging: Hanging, id: string) => ({
  "data-card": id,
  "data-took": hanging.took === id ? "" : undefined,
  "data-near": hanging.near === id ? "" : undefined,
});

/** What stands over the words. */
function head({ mark, score, picture, count }: CardView) {
  if (picture) return ["picture", <Engraving of={picture} />] as const;
  if (score) return ["score", <Score id={score} count={count} />] as const;
  return mark ? (["mark", <Mark id={mark} />] as const) : null;
}

export function Cards({ deck, hanging, meeting }: { deck: Extract<Deck, { kind: "cards" }>; hanging: Hanging; meeting: Meeting | null }) {
  return deck.cards.map((c, i) => {
    const over = head(c);
    return (
      <button
        key={c.id}
        type="button"
        className="lm-mt-card"
        style={nth(i)}
        {...stateOf(hanging, c.id)}
        data-chip={deck.chips ? "" : undefined}
        data-closed={c.closed ? "" : undefined}
        data-pick={c.suggested ? "" : undefined}
        data-hers={c.hers ? "" : undefined}
        onClick={() => meeting?.press(c.id)}
        {...touch(meeting, c.id)}
      >
        {over ? (
          <span className="lm-mt-card__mark" data-kind={over[0]}>
            {over[1]}
          </span>
        ) : null}
        <span className="lm-mt-card__title" dir={dirFor(c.title)}>
          {c.title}
        </span>
        {c.sub ? (
          <span className="lm-mt-card__sub" dir={dirFor(c.sub)}>
            {c.sub}
          </span>
        ) : null}
        {c.suggested && !deck.chips ? <span className="lm-mt-card__pick">{t("meet.pick")}</span> : null}
        {deck.keys ? (
          <kbd className="lm-mt-card__key" aria-hidden="true">
            {numberFormat().format(i + 1)}
          </kbd>
        ) : null}
      </button>
    );
  });
}

/** Five voices, each with the shape of the sentence it says. The one that is heard can be taken. */
export function Voices({ deck, hanging, meeting }: { deck: Extract<Deck, { kind: "voices" }>; hanging: Hanging; meeting: Meeting | null }) {
  const { on, voices } = deck;
  const hear = useRef(new Map<string, HTMLButtonElement>());
  // the keyboard goes with the one that is heard
  useLayoutEffect(() => {
    const to = on ? hear.current.get(on) : undefined;
    if (to && [...hear.current.values()].some((b) => b !== to && b === document.activeElement)) to.focus({ preventScroll: true });
  }, [on]);
  return voices.map((v, i) => (
    <div
      key={v.id}
      className="lm-mt-card lm-mt-voice"
      style={nth(i)}
      {...stateOf(hanging, v.id)}
      data-on={on === v.id ? "" : undefined}
      onPointerEnter={() => meeting?.over(v.id)}
      onPointerLeave={() => meeting?.over(null)}
    >
      <button
        ref={(el) => {
          if (el) hear.current.set(v.id, el);
          else hear.current.delete(v.id);
        }}
        type="button"
        className="lm-mt-voice__hear"
        aria-label={t("meet.voice.hear", { name: v.name, accent: v.accent })}
        aria-pressed={on === v.id}
        onClick={() => meeting?.press(v.id)}
        onFocus={() => meeting?.view.getState().keys && meeting.over(v.id, true)}
        onBlur={() => meeting?.over(null)}
      >
        <svg viewBox="0 0 132 34" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <path d={shapeOf(v.id)} />
        </svg>
        <span className="lm-mt-card__title">{v.name}</span>
        <span className="lm-mt-card__sub">{v.accent}</span>
      </button>
      <kbd className="lm-mt-card__key" aria-hidden="true">
        {numberFormat().format(i + 1)}
      </kbd>
      <button type="button" className="lm-mt-use" tabIndex={on === v.id ? 0 : -1} onClick={() => meeting?.deck({ do: "keep" })}>
        {t("meet.voice.use")}
      </button>
    </div>
  ));
}
