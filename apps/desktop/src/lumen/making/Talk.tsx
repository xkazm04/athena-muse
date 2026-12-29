// Talk (ADR 0192): what she asks can be answered with a touch or in the person's own words, and while she reads
// nothing hangs there. At the door, where nothing is kept yet, whoever has nobody to draw learns it before the talk.

import type { Making, MakingDraws } from "../../lib/contract";
import { said } from "../locale/said";
import { t } from "../locale/t";
import type { RowAt } from "../meeting/seats/hung";
import { Answers } from "./Answers";
import { answersFor, asksFor, isPart, type Answer, type Part } from "./fields";
import { most } from "./Round";
import * as moves from "./store";

const WHO = ["woman", "wolf", "old", "tree"] as const;

interface Props {
  making: Making | null;
  /** Who would draw for one that begins now, while there is none; undefined until it is known. */
  draws: MakingDraws | undefined;
  /** A part the person touched to have it asked again. */
  part: Part | null;
  hang: RowAt;
  busy: boolean;
  copied: boolean;
  onChoose(field: Part | "who", value: string): void;
  onSay(words: string): void;
  onBring(): void;
  onCopy(): void;
  onSettings(): void;
}

export function Talk({ making, draws = making?.draws, part, hang, busy, copied, onChoose, onSay, onBring, onCopy, onSettings }: Props) {
  const ask = part ?? making?.ask?.field ?? (making ? making.ask?.id : "who");
  if (ask === "who") {
    const answers = [...WHO.map((w) => ({ value: w, label: t(`making.who.${w}`) })), { value: "any", label: t("codes.makings.ask.any") }];
    return (
      <>
        <Answers kind="words" hang={hang} busy={busy} label={t("making.answers")} answers={answers} onPick={(v) => (v === "any" ? onChoose("who", v) : onSay(t(`making.who.${v as (typeof WHO)[number]}`)))} />
        {!making && draws?.why ? <Nobody draws={draws} busy={busy} onBring={onBring} onSettings={onSettings} /> : null}
      </>
    );
  }
  if (isPart(ask)) return <Answers kind={ask === "colour" ? "colour" : "words"} hang={hang} busy={busy} label={asksFor(ask)} picked={making?.chosen[ask]} answers={answersFor(ask)} onPick={(v) => onChoose(ask, v)} />;
  // she draws, and there is nothing to decide meanwhile
  if (!making || (making.doing && making.doing.what !== "talk")) return null;
  const { usd, pictures, why } = making.draws;
  const cards: Answer[] = [
    ...(why
      ? [{ value: "words", label: t(copied ? "making.words.copied" : "making.words"), says: t("making.words.says") }]
      : [{ value: "draw", label: t("making.draw"), says: [t("making.draw.says", { n: pictures }), most(usd)].filter(Boolean).join(" ") }]),
    { value: "own", label: t("making.own"), says: t("making.own.says") },
    ...(why && making.draws.by === "none" ? [{ value: "settings", label: t("making.settings"), says: t("making.settings.says") }] : []),
  ];
  const does: Record<string, () => void> = { draw: () => void moves.draw(), own: onBring, words: onCopy, settings: onSettings };
  return <Answers kind="more" hang={hang} busy={busy} label={t("making.answers")} answers={cards} onPick={(v) => does[v]?.()} />;
}

function Nobody({ draws, busy, onBring, onSettings }: { draws: MakingDraws; busy: boolean; onBring(): void; onSettings(): void }) {
  return (
    <div className="lm-mk-under" data-low="">
      <p className="lm-mk-under__says">{draws.by === "none" && draws.why_code?.code === "pictures.generate.none" ? t("making.nobody") : said(draws.why ?? "", draws.why_code)}</p>
      <div className="lm-mk-under__row">
        <button type="button" className="lm-mt-go" data-plain="" onClick={onSettings}>
          {t("making.settings")}
        </button>
        <button type="button" className="lm-mt-go" data-plain="" disabled={busy} onClick={onBring}>
          {t("making.own")}
        </button>
      </div>
    </div>
  );
}
