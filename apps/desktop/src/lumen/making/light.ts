// The light of the window while somebody is made (ADR 0192). A drawn picture is dark, so it is night while somebody
// wakes up in it, and day breaks where the form for the day is asked about. It is only borrowed: nothing is saved, the
// person's own light is back where the name is asked for, and at the latest when the page goes. Whoever chooses a light
// meanwhile keeps it.

import { useEffect, useRef } from "react";
import { PALETTE_OF } from "../meeting/lights";
import type { Light } from "../meeting/types";
import { inOtherLight } from "../motion/light";
import { useLocalPrefs } from "../prefs";
import type { Palette } from "../theme/palette";
import type { Her } from "./her";
import type { PlaceId } from "./places";

const WANTS: Partial<Record<PlaceId, Light>> = { alive: "night", day: "day" };

function wear(palette: Palette | undefined): void {
  useLocalPrefs.setState(({ session }) => {
    const { palette: was, ...rest } = session;
    return was === palette ? { session } : { session: palette ? { ...rest, palette } : rest };
  });
}
const worn = () => useLocalPrefs.getState().session.palette;

export function useBorrowedLight(her: Her | null, place: PlaceId, light: Light): void {
  /** What the person had chosen for this session, if anything, and what was put over it. */
  const own = useRef<{ chosen: Palette | undefined; light: Light; over: Palette } | null>(null);
  const want = WANTS[place];

  useEffect(() => {
    if (!her) return;
    const had = own.current;
    const mine = had && worn() === had.over ? had : null;
    if (!mine) own.current = null;
    if (want) {
      const over = PALETTE_OF[want];
      if (want === light && !mine) return;
      own.current = { chosen: mine ? mine.chosen : worn(), light: mine?.light ?? light, over };
      if (want !== light) void her.light(want, light, () => wear(over));
    } else if (mine) {
      own.current = null;
      if (mine.light === light) wear(mine.chosen);
      else void her.light(mine.light, light, () => wear(mine.chosen));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only another place asks for another light
  }, [her, want]);

  useEffect(
    () => () => {
      const had = own.current;
      if (!had || worn() !== had.over) return;
      if (PALETTE_OF[had.light] === had.over) return wear(had.chosen);
      // the next page is there first
      setTimeout(() => void inOtherLight(() => worn() === had.over && wear(had.chosen)));
    },
    [],
  );
}
