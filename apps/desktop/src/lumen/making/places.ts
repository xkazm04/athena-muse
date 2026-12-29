// The five places on the line (ADR 0192) and which of them a making has reached. The daemon knows what comes next;
// where the person is looking is the page's own, so that going back to look at something changes nothing.

import type { Making, MakingPicture } from "../../lib/contract";
import type { StageGoals } from "../meeting/types";

export type PlaceId = "talk" | "pictures" | "alive" | "day" | "yours";
export const PLACES: readonly PlaceId[] = ["talk", "pictures", "alive", "day", "yours"];

/** Where the making itself stands. */
const STANDS: Record<Making["step"], PlaceId> = { talk: "talk", rounds: "pictures", alive: "alive", day: "day", finish: "yours", done: "yours" };
export const placeOfStep = (step: Making["step"]): PlaceId => STANDS[step];

/** Where the person is: where they went, or where the making stands. What she asks between two rounds is asked in the
 *  talk, unless she draws meanwhile. */
export function placeNow({ step, ask, doing }: Making, at: PlaceId | null): PlaceId {
  if (at) return at;
  const between = step === "rounds" && !doing && (ask?.field !== undefined || ask?.id === "who");
  return between ? "talk" : placeOfStep(step);
}

export const picturesOf = (m: Making): MakingPicture[] => m.rounds.flatMap((r) => r.pictures);
export const idOf = (p: MakingPicture | { src: string }): string => ("src" in p ? p.src : p.picture.src).split("/").pop() ?? "";
export const pictureBy = (m: Making, id: string | undefined): MakingPicture | undefined => picturesOf(m).find((p) => idOf(p) === id);

/** There is something to see there, or it is where the making stands. */
export function reached(m: Making): PlaceId[] {
  const now = placeOfStep(m.step);
  const there: Record<PlaceId, boolean> = {
    talk: true,
    pictures: picturesOf(m).length > 0,
    alive: !!m.kept,
    day: !!m.card && (m.day !== undefined || m.step === "day"),
    yours: !!m.card && (m.step === "finish" || m.step === "done"),
  };
  return PLACES.filter((p) => p === now || there[p]);
}

/** Where the line lies (a share of the window's height) and where she stands on it. */
export interface Pose {
  line: number;
  her: Partial<StageGoals>;
}

/** Tuned by eye for windows from 1280 by 720 up, with the bar over them and the dock under them. Beside the pictures she
 *  stands small at the beginning of the line; everywhere else in the middle, as in the first meeting. */
const POSES: Record<PlaceId, Pose> = {
  talk: { line: 0.61, her: { eyeX: 0.5, eyeY: 0.315, zoom: 66, cutA: 0.555, cutB: 0.435 } },
  pictures: { line: 0.7, her: { eyeX: 0.068, eyeY: 0.555, zoom: 124, cutA: 0.68, cutB: 0.6 } },
  alive: { line: 0.72, her: { eyeX: 0.5, eyeY: 0.335, zoom: 43, cutA: 0.665, cutB: 0.54 } },
  day: { line: 0.72, her: { eyeX: 0.5, eyeY: 0.335, zoom: 43, cutA: 0.665, cutB: 0.54 } },
  yours: { line: 0.61, her: { eyeX: 0.5, eyeY: 0.27, zoom: 51, cutA: 0.56, cutB: 0.435 } },
};
/** While the second picture is drawn the kept one lies a little higher and smaller, so that her words are under it. */
const WAITS: Pose = { line: 0.72, her: { eyeX: 0.5, eyeY: 0.3, zoom: 51, cutA: 0.665, cutB: 0.54 } };
/** So far from the edge the pictures begin, beside whoever asks. */
export const PICTURES_FROM = 0.145;

/** Where the page is read from the right, the beginning of the line is on the right. `waits`: nobody is there yet. */
export function poseFor(place: PlaceId, rtl: boolean, waits = false): Pose {
  const { line, her } = waits ? WAITS : POSES[place];
  return { line, her: { ...her, eyeX: rtl ? 1 - her.eyeX! : her.eyeX! } };
}
