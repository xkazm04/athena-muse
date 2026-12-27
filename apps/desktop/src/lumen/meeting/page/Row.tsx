// Her forms as they hang from the line, all of them at once (Seats.tsx), with what the meeting adds to the row:
// the line bends over every seat.

import { useEffect, useMemo, useRef } from "react";
import { t } from "../../locale/t";
import { isForm } from "../forms";
import { Seats } from "../Seats";
import { sagOf, type Hanging as Hung } from "../seats/hung";
import type { AthenaForm, Light, Scene } from "../types";
import type { Deck, Hanging } from "../view";
import type { Meeting } from "../talk";

interface Props {
  deck: Extract<Deck, { kind: "seats" }>;
  hanging: Hanging;
  light: Light;
  calm: boolean;
  scene: Scene | null;
  meeting: Meeting | null;
}

export function Row({ deck, hanging, light, calm, scene, meeting }: Props) {
  const { forms, chosen, tried } = deck;
  const bent = useRef(new Set<AthenaForm>());
  const seats = useMemo(() => forms.map(({ id, name }) => ({ id, name })), [forms]);

  useEffect(() => {
    const line = scene?.line;
    const seatsOf = bent.current;
    return () => {
      for (const id of seatsOf) line?.bump(`seat.${id}`, 0, 1, 0);
      seatsOf.clear();
    };
  }, [scene]);

  const onHang = (all: readonly Hung[]) => {
    const line = scene?.line;
    const now = new Set(all.map((s) => s.id));
    for (const id of bent.current) if (!now.has(id)) line?.bump(`seat.${id}`, 0, 1, 0);
    bent.current = now;
    for (const s of all) line?.bump(`seat.${s.id}`, s.x, s.w * 0.7, sagOf(s.near));
  };

  return (
    <Seats
      forms={seats}
      light={light}
      chosen={chosen}
      tried={tried}
      near={hanging.near !== null && isForm(hanging.near) ? hanging.near : null}
      at={hanging.at}
      calm={calm}
      label={t("meet.form.group")}
      use={t("meet.form.use")}
      onNear={(id) => meeting?.over(id)}
      onTry={(id) => meeting?.press(id)}
      onStep={(by) => meeting?.step(by)}
      onHang={onHang}
    />
  );
}
