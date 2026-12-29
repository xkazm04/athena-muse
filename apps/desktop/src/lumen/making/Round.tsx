// The place where a picture is chosen (ADR 0192): the pictures of a round (Pictures.tsx), what can be done with the
// one that is large, or with all of them, and the way to the rounds before.

import { useEffect, useMemo, useState } from "react";
import type { Making } from "../../lib/contract";
import { usdOf } from "../locale/format";
import { t } from "../locale/t";
import { notOf, Pictures } from "./Pictures";
import type { Prints } from "./prints";
import type { Room } from "./layout";
import { useSlots } from "./slots";
import * as moves from "./store";
import { goTo } from "./store";
import { Under, type Do } from "./Under";
import { whyWords, type Not, type Whys } from "./whys";
import { allUnfit } from "./words";

interface Props {
  making: Making;
  room: Room;
  print: Prints;
  whys: Whys;
  busy: boolean;
  large: string | null;
  /** The drawing words were just copied. */
  copied: boolean;
  onLarge(key: string | null): void;
  /** Looks at it once more. */
  onAgain(id: string): void;
  onBring(): void;
  onCopy(): void;
  onSettings(): void;
}

/** At most so much, in words; nothing where drawing costs nothing extra. */
export const most = (usd: number | undefined): string | undefined => (usd === undefined ? undefined : t("making.usd", { usd: usdOf(usd) }));

/** What helps when nobody can come alive from it: only another picture of the person's own replaces one of theirs. */
function helps(making: Making, id: string, not: Not, own: boolean, onAgain: (id: string) => void, onBring: () => void): Do {
  const { does } = whyWords(not);
  if (not === "slow") return { id: "again", label: does, strong: true, onPress: () => onAgain(id) };
  if (not === "unread" || own || making.draws.why) return { id: "other", label: t("making.why.unread.do"), strong: true, onPress: onBring };
  // the reason goes along in words, so it holds for this picture and not only for the round
  return { id: "mend", label: does, strong: true, onPress: () => void moves.draw({ like: id, wish: does }) };
}

export function Round({ making, room, print, whys, busy, large, copied, onLarge, onAgain, onBring, onCopy, onSettings }: Props) {
  const { rounds, draws, doing } = making;
  const last = rounds[rounds.length - 1]?.n;
  const [seen, setSeen] = useState<number | undefined>(last);
  // a round that begins is the one to look at
  useEffect(() => setSeen(last), [last]);
  const at = Math.max(0, rounds.findIndex((r) => r.n === seen));
  const round = rounds[at];
  const drawing = doing?.what === "pictures";
  const slots = useSlots(round, drawing && round?.n === last ? doing.trying : undefined);
  const kept = making.kept?.picture_id;
  const one = slots.find((s) => s.key === large && s.picture);
  useEffect(() => {
    if (large && !one) onLarge(null);
  }, [large, one, onLarge]);

  const turn = (by: 1 | -1) => {
    onLarge(null);
    setSeen(rounds[at + by]!.n);
  };

  const dos = useMemo((): { dos: Do[]; says?: string; beside?: string; more?: string } => {
    if (one) {
      const back: Do = { id: "back", label: t("making.back"), quiet: true, onPress: () => onLarge(null) };
      const id = one.key;
      const not = notOf(one, whys);
      if (not) return { says: whyWords(not).says, dos: [helps(making, id, not, !!one.picture!.own, onAgain, onBring), back] };
      if (id === kept) return { dos: [{ id: "on", label: t("making.on"), strong: true, onPress: () => goTo("alive") }, back] };
      const keep: Do = { id: "keep", label: t("making.keep"), strong: true, off: busy, onPress: () => void moves.keepNow(id) };
      if (drawing) return { dos: [keep, back], more: t("making.keep.stops") };
      return {
        dos: [keep, ...(draws.why ? [] : [{ id: "like", label: t("making.like"), off: busy, onPress: () => void moves.draw({ like: id }) }]), back],
        more: [most(draws.usd_second) && t("making.keep.usd", { most: usdOf(draws.usd_second!) }), most(draws.usd) && t("making.like.usd", { most: usdOf(draws.usd!) })].filter(Boolean).join(" ") || undefined,
      };
    }
    if (drawing) return { dos: [] };
    const bring: Do = { id: "own", label: t("making.own"), quiet: true, off: busy, onPress: onBring };
    if (draws.why)
      return {
        dos: [
          { id: "words", label: t(copied ? "making.words.copied" : "making.words"), onPress: onCopy },
          { ...bring, quiet: false },
          ...(draws.by === "none" ? [{ id: "settings", label: t("making.settings"), quiet: true, onPress: onSettings }] : []),
        ],
      };
    // something was changed since, or nobody can live in any of them: another round is the way on
    const strong = making.ask?.id === "draw" || !slots.length || (last !== undefined && allUnfit(making, last, whys));
    return { dos: [{ id: "more", label: t(slots.length ? "making.more.draw" : "making.again"), strong, off: busy, onPress: () => void moves.draw() }, bring], beside: most(draws.usd) };
  }, [one, whys, making, kept, busy, drawing, draws, slots.length, last, copied, onLarge, onAgain, onBring, onCopy, onSettings]);

  const missing = !drawing && round?.missing ? t("making.missing", { n: round.missing }) : undefined;
  return (
    <>
      <Pictures slots={slots} room={room} print={print} whys={whys} kept={kept} large={one ? large : null} onLarge={onLarge} />
      <Under {...dos} says={dos.says ?? (one ? undefined : missing)} />
      {rounds.length > 1 ? (
        <div className="lm-mk-rounds" role="group" aria-label={t("making.rounds")}>
          <button type="button" className="lm-mk-do" disabled={at === 0} aria-label={t("making.round.before")} onClick={() => turn(-1)}>
            <i aria-hidden="true" data-to="before" />
          </button>
          <span aria-live="polite">{t("making.round", { n: at + 1, of: rounds.length })}</span>
          <button type="button" className="lm-mk-do" disabled={at === rounds.length - 1} aria-label={t("making.round.after")} onClick={() => turn(1)}>
            <i aria-hidden="true" data-to="after" />
          </button>
        </div>
      ) : null}
      <p className="lm-mt-sr" aria-live="polite">
        {round && drawing ? t("making.there", { n: round.pictures.length, of: doing.of ?? slots.length }) : ""}
      </p>
    </>
  );
}
