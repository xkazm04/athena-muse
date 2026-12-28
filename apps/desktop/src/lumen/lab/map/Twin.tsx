// The whole design as a list, for somebody who hears the page: every area and all that stands in it in reading order,
// what each rests on, and the same acts. It lies outside the canvas, which keeps the arrows to itself, and its buttons
// are no stops for Tab: who sees the canvas never lands in a list they cannot see.

import { memo } from "react";
import type { Scene } from "./scene";
import type { MapWords, ThingFacts } from "./words";

export interface TwinActs {
  look: (id: string) => void;
  open?: (id: string) => void;
  reword?: (id: string) => void;
  out?: (id: string) => void;
  add?: (area: string) => void;
}

/** `acts` stays the same object: the list is long, and drawn again only when the design is another one. */
export const Twin = memo(function Twin({ scene, facts, words, label, acts, can }: { scene: Scene; facts: ReadonlyMap<string, ThingFacts>; words: MapWords; label: string; acts: Required<TwinActs>; can: string }) {
  const may = new Set(can.split(" "));
  const button = (word: string, act: () => void) => (
    <button type="button" tabIndex={-1} onClick={act}>
      {word}
    </button>
  );
  const row = (id: string) => (
    <li key={id}>
      <button type="button" tabIndex={-1} onClick={() => acts.look(id)}>
        {words.thing(facts.get(id)!)}
      </button>
      {may.has("open") && button(words.open, () => acts.open(id))}
      {may.has("reword") && scene.things.get(id)!.kind === "point" && button(words.rewrite, () => acts.reword(id))}
      {may.has("out") && button(words.out, () => acts.out(id))}
    </li>
  );
  const bare = [...scene.things.values()].filter((t) => !t.area).map((t) => t.id);
  return (
    <section className="lm-lm-twin" aria-label={words.list(label)}>
      <p>{scene.sentence}</p>
      {scene.areas.map((a) => (
        <section key={a.id} aria-label={a.name}>
          <h3>{a.name}</h3>
          <p>{a.about}</p>
          <ul>{a.things.map(row)}</ul>
          {may.has("add") && button(words.addTo(a.name), () => acts.add(a.id))}
        </section>
      ))}
      {bare.length > 0 && <ul>{bare.map(row)}</ul>}
    </section>
  );
});
