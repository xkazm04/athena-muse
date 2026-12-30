// What Home is given (ADR 0117). It reads nothing itself, so it can be drawn from a made-up life.

import type { HomeView } from "../../lib/contract";
import type { Moment, Places, Thing, Wait } from "./model";
import type { Pose } from "./poses";

export interface HomeProps {
  view: HomeView;
  places: Places;
  /** What waits on the person, and what was found and nobody has looked at. */
  things: Wait[];
  finds: Thing[];
  moments: Moment[];
  now: number;
  w: number;
  h: number;
  pose: Pose;
  /** The page is read from the right. */
  mirror: boolean;
}
