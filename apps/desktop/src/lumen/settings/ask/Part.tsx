// A group of Settings with the window to itself: the parts of it by name under the line, one of them open, with the small
// ones that stand next to it; everything is changed where it stands. A group may grow, and no page grows with it.

import { type KeyboardEvent, memo } from "react";
import type { ItemDef } from "../types";
import type { Change } from "./lately";
import { type Control, type Group, pagesOf, shelvesOf, unusual } from "./model";
import { About, type At, type Deep, groupLine, groupName, Rows, topicName, Whole } from "./parts";

/** The arrows walk the names of the parts, as they do in any row of tabs. */
function walk(e: KeyboardEvent<HTMLElement>) {
  const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (!by) return;
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>("[role=tab]")];
  const mirror = getComputedStyle(e.currentTarget).direction === "rtl" ? -1 : 1;
  const next = all[(all.indexOf(document.activeElement as HTMLElement) + by * mirror + all.length) % all.length];
  e.preventDefault();
  e.stopPropagation();
  next?.focus();
  next?.click();
}

/** The part that is open: the one named, the one the address's item is in, or the first. */
function openPart({ topic, item }: At, shelves: ReturnType<typeof shelvesOf>) {
  return shelves.find((s) => (topic ? s.topic === topic : item !== undefined && s.controls.some((c) => c.item === item))) ?? shelves[0];
}

export const Part = memo(function Part({ group, controls, items, lately, deep }: { group: Group; controls: readonly Control[]; items: readonly ItemDef[]; lately: readonly Change[]; deep: Deep }) {
  const shelves = shelvesOf(group, controls);
  const here = openPart(deep.at, shelves);
  const page = pagesOf(shelves).find((p) => p.includes(here!)) ?? [];
  const told = deep.at.item;
  return (
    <Whole
      id={group}
      title={groupName(group)}
      sub={groupLine(group, controls)}
      deep={deep}
      holds={page.map((s) => s.topic).join()}
      parts={
        shelves.length > 1 ? (
          <div className="lm-set-parts" role="tablist" aria-label={groupName(group)} onKeyDown={walk}>
            {shelves.map((s) => (
              <button
                key={s.topic}
                type="button"
                role="tab"
                aria-selected={s === here}
                tabIndex={s === here ? 0 : -1}
                data-s={s.controls.some((c) => c.needs) ? "needs" : unusual(s.controls).length ? "own" : undefined}
                onClick={(e) => deep.open({ group, topic: s.topic }, e.currentTarget)}
              >
                {topicName(group, s.topic)}
              </button>
            ))}
          </div>
        ) : null
      }
    >
      {page.map((s) => (
        <section key={s.topic} className="lm-set-part" aria-label={topicName(group, s.topic)} data-here={(s === here && page.length > 1) || undefined}>
          {page.length > 1 ? <h3>{topicName(group, s.topic)}</h3> : null}
          {/* only what is not first in its part has to be shown to whoever came for it */}
          <Rows controls={s.controls} onOpen={deep.show} lately={lately} told={told !== undefined && s.controls[0]?.item !== told ? told : undefined} />
          <About items={items.filter((i) => s.controls.some((c) => c.item === i.id))} />
        </section>
      ))}
    </Whole>
  );
});
