// Where things stand on a design's canvas, as the daemon keeps it, and what the person moves there.

import { useCallback, useEffect, useRef, useState } from "react";
import { labPlaces, placeInLab } from "../../../../lib/api";
import type { Spots } from "../../map/place";

const NONE: Spots = new Map();

export interface Places {
  spots: Spots;
  put: (moved: Spots) => void;
}

export function usePlaces(space: string): Places {
  const [spots, setSpots] = useState<Spots>(NONE);
  const now = useRef(spots);
  now.current = spots;
  useEffect(() => {
    let on = true;
    setSpots(NONE);
    labPlaces(space).then(
      (at) => on && setSpots(new Map(at.spots.map(({ id, x, y }) => [id, { x, y }]))),
      () => undefined,
    );
    return () => void (on = false);
  }, [space]);
  const put = useCallback(
    (moved: Spots) => {
      setSpots(new Map([...now.current, ...moved]));
      void placeInLab(space, { set: [...moved].map(([id, at]) => ({ id, ...at })), clear: [] }).catch(() => undefined);
    },
    [space],
  );
  return { spots, put };
}
