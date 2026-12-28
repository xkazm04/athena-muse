// What each of the homes is given (ADR 0117). They read nothing themselves, so each can be drawn from a made-up life.

import type { HomeView } from "../../lib/contract";
import type { Moment, News, Places, Thing, Wait } from "./model";
import type { Pose } from "./poses";

export interface HomeProps {
  view: HomeView;
  places: Places;
  /** What waits on the person, and what was found and nobody has looked at. */
  things: Wait[];
  finds: Thing[];
  moments: Moment[];
  news: News;
  now: number;
  /** What she calls the person; "" until they said it. */
  name: string;
  w: number;
  h: number;
  pose: Pose;
  /** The page is read from the right. */
  mirror: boolean;
}
