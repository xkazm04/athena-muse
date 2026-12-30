// What hangs from the line right now. A deck unrolls out of it and goes back into it; the page never slides.

import { useEffect, useState } from "react";
import type { Light, Scene } from "../types";
import type { Hanging as Hung } from "../view";
import type { Meeting } from "../talk";
import { Cards, Voices } from "./Cards";
import { Manner } from "./Manner";
import { InviteIn, KeyIn, Ready } from "./Needs";
import { Paper } from "./Paper";
import { type Part, useView } from "./part";
import { Row } from "./Row";
import { Twin } from "./Twin";

interface Around {
  meeting: Meeting | null;
  scene: Scene | null;
  light: Light;
  calm: boolean;
}

function Inside({ hanging, down, meeting, scene, light, calm }: Around & { hanging: Hung; down: boolean }) {
  const { deck } = hanging;
  switch (deck.kind) {
    case "cards":
      return <Cards deck={deck} hanging={hanging} meeting={meeting} />;
    case "voices":
      return <Voices deck={deck} hanging={hanging} meeting={meeting} />;
    case "seats":
      return <Row deck={deck} hanging={hanging} meeting={meeting} scene={scene} light={light} calm={calm} />;
    case "manner":
      return <Manner deck={deck} hanging={hanging} meeting={meeting} />;
    case "paper":
      return <Paper deck={deck} meeting={meeting} />;
    case "ready":
      return <Ready deck={deck} meeting={meeting} />;
    case "key":
      return <KeyIn deck={deck} down={down} meeting={meeting} />;
    case "invite":
      return <InviteIn deck={deck} meeting={meeting} />;
    case "twin":
      return <Twin deck={deck} down={down} meeting={meeting} />;
  }
}

/** One deck, from the moment it is hung up until it is gone. It is drawn rolled up first, so that it unrolls
 *  even when it is to hang there at once. */
function One({ hanging, ...around }: Around & { hanging: Hung }) {
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setDrawn(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const at = drawn ? hanging.at : "up";
  return (
    <div
      className="lm-mt-deck"
      data-apart=""
      data-deck={hanging.deck.kind}
      data-hang={at}
      data-named={hanging.near !== null ? "" : undefined}
      data-stirred={hanging.stirred ? "" : undefined}
    >
      <Inside hanging={hanging} down={at === "down"} {...around} />
    </div>
  );
}

export function Hanging({ view, meeting, scene, calm }: Part & { scene: Scene | null; calm: boolean }) {
  const hanging = useView(view, (v) => v.hanging);
  const light = useView(view, (v) => v.light);
  return hanging ? <One key={hanging.n} hanging={hanging} meeting={meeting} scene={scene} light={light} calm={calm} /> : null;
}
