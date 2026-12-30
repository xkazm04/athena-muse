// Which picture of a round stands where (ADR 0192). Each has its place from the moment it is begun: one that comes
// takes the place that waited for it, one that failed leaves its place, and all others stay where they are.

import { useMemo, useRef } from "react";
import type { Making, MakingChosen, MakingPicture } from "../../lib/contract";
import { idOf } from "./places";

export interface Slot {
  /** Its place: the same before and after the picture came. */
  place: string;
  /** The picture's id, or the name of the place while it waits. */
  key: string;
  picture?: MakingPicture;
  trying?: MakingChosen;
}
type Round = Making["rounds"][number];

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function slotsOf(was: readonly Slot[], round: Round | undefined, trying: readonly MakingChosen[] = []): Slot[] {
  const pictures = round?.pictures ?? [];
  const waits = [...trying];
  const fresh = pictures.filter((p) => !was.some((s) => s.key === idOf(p)));
  const slots: Slot[] = [];
  for (const slot of was) {
    if (slot.picture) {
      const now = pictures.find((p) => idOf(p) === slot.key);
      if (now) slots.push({ ...slot, picture: now });
      continue;
    }
    const came = fresh.findIndex((p) => same(p.chosen, slot.trying));
    const still = waits.findIndex((w) => same(w, slot.trying));
    if (came >= 0) slots.push({ place: slot.place, key: idOf(fresh[came]!), picture: fresh.splice(came, 1)[0] });
    else if (still >= 0) slots.push({ ...slot, trying: waits.splice(still, 1)[0] });
  }
  for (const picture of fresh) slots.push({ place: idOf(picture), key: idOf(picture), picture });
  waits.forEach((trying, i) => {
    const place = `waits-${round?.n}-${i}-${JSON.stringify(trying)}`;
    slots.push({ place, key: place, trying });
  });
  return slots;
}

export function useSlots(round: Round | undefined, trying: readonly MakingChosen[] | undefined): Slot[] {
  const had = useRef<{ n: number | undefined; slots: Slot[] }>({ n: undefined, slots: [] });
  return useMemo(() => {
    const slots = slotsOf(had.current.n === round?.n ? had.current.slots : [], round, trying);
    had.current = { n: round?.n, slots };
    return slots;
  }, [round, trying]);
}
