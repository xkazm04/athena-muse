// What is decided so far, in one quiet row (ADR 0192): each part can be touched and is asked again.

import type { Making } from "../../lib/contract";
import { t } from "../locale/t";
import { isPart, PARTS, wordFor, type Part } from "./fields";

interface Props {
  making: Making;
  open: Part | null;
  onWho(): void;
  onPart(part: Part): void;
}

export function Decided({ making: { who, chosen, ask }, open, onWho, onPart }: Props) {
  const said = PARTS.filter((p) => chosen[p] !== undefined);
  // while the first two questions are open nothing else is offered
  const more = ask?.id === "who" || isPart(ask?.id) ? undefined : PARTS.find((p) => chosen[p] === undefined && p !== open);
  if (!who && !said.length) return null;
  return (
    <div className="lm-mk-decided" role="group" aria-label={t("making.decided")}>
      {who ? (
        <button type="button" onClick={onWho} title={who}>
          <b dir="auto">{who}</b>
        </button>
      ) : null}
      {said.map((p) => (
        <button key={p} type="button" aria-pressed={open === p} title={t(`making.part.${p}`)} onClick={() => onPart(p)}>
          {p === "colour" ? <i data-glow={chosen.colour} aria-hidden="true" /> : null}
          {/* "all of it" alone does not say of what; a colour does */}
          {p === "colour" ? null : <span>{t(`making.part.${p}`)}</span>}
          <b>{wordFor(p, chosen[p]!)}</b>
        </button>
      ))}
      {more ? (
        <button type="button" data-more="" onClick={() => onPart(more)}>
          {t("making.more")}
        </button>
      ) : null}
    </div>
  );
}
