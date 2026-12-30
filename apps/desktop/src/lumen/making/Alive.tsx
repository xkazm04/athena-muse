// Alive (ADR 0192): the kept picture lies on the line, large, while the second one is drawn; then whoever is in it
// wakes there (useWaking.ts), and listens, thinks, speaks and sleeps when asked to. What does not work out has a
// sentence and something to press.

import type { Making } from "../../lib/contract";
import { t } from "../locale/t";
import { Kept } from "./Kept";
import { idOf, placeOfStep } from "./places";
import type { Prints } from "./prints";
import { most } from "./Round";
import * as moves from "./store";
import { goTo } from "./store";
import { Under, type Do } from "./Under";
import type { Layers, NotTogether, Waking } from "./useWaking";
import { whyWords } from "./whys";

export const MOODS = ["listening", "working", "speaking", "sleeping"] as const;
export type Mood = (typeof MOODS)[number];

interface Props {
  making: Making;
  waking: Waking;
  /** Somebody can be drawn here at all. */
  drawn: boolean;
  layers: Layers;
  print: Prints;
  mood: Mood | null;
  busy: boolean;
  late: boolean;
  copied: boolean;
  name: string;
  onName(name: string): void;
  onTyping(on: boolean): void;
  onMood(mood: Mood | null): void;
  onBring(): void;
  onCopy(): void;
}

const noTogether = (not: NotTogether): string => (not.why === "none" ? t("making.woke.none") : whyWords(not.why).says);

export function Alive(props: Props) {
  const { making, waking, layers, print, drawn } = props;
  const { kept, card } = making;
  if (!kept) return null;
  const there = !!card && waking.at === "over" && drawn;
  return (
    <>
      {there ? null : <Kept id={kept.picture_id} lids={kept.lids && idOf(kept.lids)} print={print} layers={layers} found={!!waking.found} />}
      {waking.at === "works" || waking.at === "wakes" ? null : card ? <Moods {...props} /> : <Second {...props} />}
    </>
  );
}

function Moods({ making, mood, drawn, onMood }: Props) {
  const on: Do = { id: "on", label: t(making.step === "day" ? "making.on.day" : "making.on"), strong: true, onPress: () => goTo(placeOfStep(making.step)) };
  // where nobody can be drawn there is nothing to see of all that
  const dos: Do[] = drawn ? MOODS.map((m) => ({ id: m, label: t(`making.mood.${m}`), quiet: true, pressed: mood === m, onPress: () => onMood(mood === m ? null : m) })) : [];
  return <Under dos={[...dos, on]} says={drawn ? undefined : t("making.undrawn")} />;
}

/** Nobody is there yet: the second picture is on its way, there, or missing. */
function Second({ making, waking, busy, late, copied, name, onName, onTyping, onBring, onCopy }: Props) {
  const { kept, doing, draws } = making;
  const { not, ready } = waking;
  if (doing?.what === "lids")
    return (
      <Under dos={[]} says={late ? t("making.late") : undefined}>
        <NameOffer name={name} onName={onName} onTyping={onTyping} />
      </Under>
    );
  if (ready)
    return (
      <Under dos={[{ id: "wake", label: t(not ? "making.again" : "making.wake"), strong: true, off: busy || !waking.found, onPress: waking.wake }]} says={not ? noTogether(not) : undefined}>
        {name ? <NameOffer name={name} onName={onName} onTyping={onTyping} /> : null}
      </Under>
    );
  const dos: Do[] = [
    ...(draws.why ? [] : [{ id: "draw", label: t(not ? "making.why.other.do" : "making.second.draw"), strong: true, off: busy, onPress: () => void moves.keep(kept!.picture_id) }]),
    { id: "own", label: t("making.second.own"), strong: !!draws.why, off: busy, onPress: onBring },
    { id: "words", label: t(copied ? "making.words.copied" : "making.words"), quiet: true, onPress: onCopy },
  ];
  return <Under dos={dos} says={not ? noTogether(not) : undefined} beside={draws.why ? undefined : most(draws.usd_second)} />;
}

/** There is time for a name while the second picture is drawn. Nobody has to answer. */
function NameOffer({ name, onName, onTyping }: { name: string; onName(name: string): void; onTyping(on: boolean): void }) {
  return (
    <input
      className="lm-mk-offer"
      value={name}
      maxLength={40}
      placeholder={t("making.name.offer")}
      aria-label={t("making.name.offer")}
      dir={name ? "auto" : undefined}
      autoComplete="off"
      onChange={(e) => onName(e.target.value)}
      onFocus={() => onTyping(true)}
      onBlur={() => onTyping(false)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
    />
  );
}
