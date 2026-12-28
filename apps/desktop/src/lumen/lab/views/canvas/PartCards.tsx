// What she would change, answered where it would stand: each part has its own Take and Leave at its ghost. The list in the
// panel and these are one thing: what is pointed at in one is lit in the other.

import type { MouseEvent } from "react";
import { andList } from "../../../locale/format";
import { isolated, t, type MessageKey } from "../../../locale/t";
import { Pinned, type Seen } from "../../../canvas/Canvas";
import type { OfferSign } from "../../offers";
import { answerOffer, useLab } from "../../store";
import type { Put } from "./asked";
import { useAttention } from "./attention";
import { cornerOn } from "./Ghostly";
import { PART, type PartOn } from "./parts";
import { useSettled } from "./settled";

const SIGN: Record<OfferSign, MessageKey> = { new: "lab.offer.new", changed: "lab.offer.changed", moved: "lab.offer.moved", tied: "lab.offer.tied", out: "lab.offer.out", clash: "lab.offer.clash", order: "lab.offer.order", look: "lab.offer.look" };

export const pointAt = (part: string | null) => useAttention.setState({ part });

export function PartCards({ see, parts, words }: { see: Seen; parts: readonly PartOn[]; words: readonly Put[] }) {
  const lit = useAttention((s) => s.part);
  const busy = useLab((s) => !!s.move);
  const meant = useSettled(words.map((w) => `${w.id}:${Math.round(w.box.x)}:${Math.round(w.box.y)}`).join());
  return (
    <>
      {words.map((w) => {
        const part = parts.find((p) => p.id === w.id);
        if (!part) return null;
        const press = (e: MouseEvent, take: string[], leave: string[]) => {
          if (e.detail > 1 || busy || !meant(e)) return;
          pointAt(null);
          void answerOffer(take, leave);
        };
        return (
          <Pinned
            key={part.id}
            at={cornerOn(w.box, see)}
            className="lm-say-part"
            data-part={part.id}
            data-sign={part.sign}
            data-lit={lit === part.id ? "" : undefined}
            data-small={w.small ? "" : undefined}
            title={w.small ? part.words : undefined}
            data-hold=""
            role="group"
            aria-label={part.words}
            style={{ inlineSize: w.box.w * see.camera.z, blockSize: w.box.h * see.camera.z, padding: PART.pad }}
            onPointerEnter={() => pointAt(part.id)}
            onPointerLeave={() => pointAt(null)}
            onFocus={() => pointAt(part.id)}
            onBlur={() => pointAt(null)}
          >
            {w.small ? null : <small>{t(SIGN[part.sign])}</small>}
            <b dir="auto">{part.words}</b>
            {part.along.length && !w.small ? <span className="lm-say-part__with">{t("lab.offer.with", { names: andList(part.along.map(isolated)) })}</span> : null}
            <span className="lm-say-part__do">
              <button type="button" aria-label={t("lab.offer.take.of", { name: part.words })} aria-disabled={busy || undefined} onClick={(e) => press(e, [part.id], [])}>
                {t("lab.offer.take")}
              </button>
              <button type="button" aria-label={t("lab.offer.leave.of", { name: part.words })} title={part.after.length ? t("lab.offer.after", { names: andList(part.after.map(isolated)) }) : undefined} aria-disabled={busy || undefined} onClick={(e) => press(e, [], [part.id])}>
                {t("lab.offer.leave")}
              </button>
            </span>
          </Pinned>
        );
      })}
    </>
  );
}
