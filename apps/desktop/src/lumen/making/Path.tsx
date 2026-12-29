// The places on the line (ADR 0192): each that was reached is a knot in it with its name, and the one where the
// person is glows in their colour. What comes after is not shown, because nobody has to know how long the way is.

import { t } from "../locale/t";
import { PLACES, type PlaceId } from "./places";

export function Path({ at, reached, onGo }: { at: PlaceId; reached: readonly PlaceId[]; onGo(place: PlaceId): void }) {
  const here = PLACES.indexOf(at);
  const side = (places: PlaceId[], where: "before" | "after") =>
    places.length ? (
      <span className="lm-mk-path__side" data-where={where}>
        {places.map((p) =>
          p === at ? (
            <span key={p} className="lm-mk-knot" aria-current="step">
              {t(`making.place.${p}`)}
            </span>
          ) : (
            <button key={p} type="button" className="lm-mk-knot" onClick={() => onGo(p)}>
              {t(`making.place.${p}`)}
            </button>
          ),
        )}
      </span>
    ) : null;
  return (
    <nav className="lm-mk-path" aria-label={t("making.places")}>
      {side(PLACES.filter((p, i) => i === here || (i < here && reached.includes(p))), "before")}
      {side(PLACES.filter((p, i) => i > here && reached.includes(p)), "after")}
    </nav>
  );
}
