// She, without a graphics card: nothing is drawn, and what she was asked for is remembered.

import { quietLine, quietStage } from "../../meeting/testing/quiet";
import type { AthenaForm, Box, Light, Sheet } from "../../meeting/types";
import type { Doing } from "../doing";
import type { Her, SeatId, Stand } from "../scene";
import { useHer } from "../store";

export function quietHer() {
  const told = {
    /** The picture that stands beside her; "" none. */
    picture: "",
    looks: [] as ("you" | readonly [number, number])[],
    words: null as Box | null,
    stands: [] as Stand[],
    does: "resting" as Doing,
    light: "night" as Light,
    form: null as AthenaForm | null,
    wakes: 0,
    /** How often something of the person's ran along the line to her. */
    runs: 0,
    gone: false,
  };
  let seat: { id: SeatId; el: HTMLElement } | null = null;
  const line = { ...quietLine(), run: () => void told.runs++ };
  const her = {
    stage: quietStage("night"),
    line,
    get seat() {
      return seat?.id ?? null;
    },
    sit(id: SeatId, el: HTMLElement, stand?: Stand) {
      seat = { id, el };
      if (stand) told.stands.push(stand);
    },
    leave(el: HTMLElement) {
      if (seat?.el === el) seat = null;
    },
    stand: (stand: Stand) => void told.stands.push(stand),
    async wear(form: AthenaForm) {
      told.form = form;
      return "here" as const;
    },
    light: (light: Light) => void (told.light = light),
    doing: (doing: Doing) => void (told.does = doing),
    wake: () => void told.wakes++,
    moves() {},
    says() {},
    words: (box: Box | null) => void (told.words = box),
    engrave: (sheet: Sheet | null) => void (told.picture = sheet?.key ?? ""),
    look: (at: "you" | readonly [number, number]) => void told.looks.push(at),
    hand() {},
    handGone() {},
    dispose: () => void (told.gone = true),
  };
  return { her: her as unknown as Her, told };
}

/** She is in the window from the start, in this seat. */
export function herIn(seen: SeatId) {
  const quiet = quietHer();
  useHer.setState({ her: quiet.her, seen, missing: null });
  return quiet;
}
