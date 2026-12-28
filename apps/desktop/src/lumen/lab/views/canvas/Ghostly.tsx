// What stands on the ground and is not of the design yet: her question with what it would decide, and what an answer would
// do. All of it is drawn with the look's own cards, so a ghost is what the real one will be.

import { memo, type CSSProperties, type ReactNode } from "react";
import { t } from "../../../locale/t";
import { Pinned, inSight, standsAt, type Seen } from "../../../canvas/Canvas";
import { boxToScreen, grow, mid } from "../../../canvas/camera";
import type { Lab } from "../../../../lib/contract";
import type { Box, Size, Spot } from "../../../canvas/types";
import { marksAt } from "../../map/edge";
import type { Arrangement, AreaPlace, Look, Signs } from "../../map/look";
import { saysAt } from "../../map/measure";
import { headSide } from "../../map/names";
import type { Area, Scene } from "../../map/scene";
import { Chevron } from "../../map/signs";
import { ASK, asksAt, type Asked, type Put } from "./asked";
import type { Ghosts } from "./ghosts";
import { CORNER, partAt, pathOf, wayTo } from "./lines";
import { CHIP, chipAt, chipBox } from "./outside";
import "./says.css";

/** The world has no reading direction: what is drawn over all of it begins at its zero in every language. */
export const ZERO: CSSProperties = { left: 0 };
const NONE: Signs = { again: false, clash: false, fresh: false, asked: false, ghost: null };
const hued = (hue: number | null | undefined): object => (hue === null || hue === undefined ? {} : { "data-hue": "" });
const hue = (of: number | null | undefined): CSSProperties => (of === null || of === undefined ? {} : ({ "--lm-hue": of } as CSSProperties));

/** Lines of hers in the world: from her question to what it would decide, from a ghost to what it would rest on. */
export const Ways = memo(function Ways({ at, z, asked, ghosts, names }: { at: Arrangement; z: number; asked: Asked | null; ghosts: Ghosts | null; names: readonly Box[] }) {
  const box = (id: string): Box | undefined => ghosts?.boxes.get(id) ?? at.boxes.get(id);
  const ways = [
    ...(asked && asksAt(z) ? asked.to.map((to, i) => ({ id: `ask:${i}`, is: "ask", a: asked.card, b: to })) : []),
    ...(ghosts?.links ?? []).flatMap((l) => {
      const [a, b] = [box(l.point), box(l.on)];
      return a && b ? [{ id: `${l.point}>${l.on}`, is: "link", a, b }] : [];
    }),
    ...(ghosts?.clashes ?? []).flatMap((c) => {
      const [a, b] = [box(c.a), box(c.b)];
      return a && b ? [{ id: `${c.a}x${c.b}`, is: "clash", a, b }] : [];
    }),
  ];
  if (!ways.length) return null;
  return (
    <svg className="lm-say-ways" style={ZERO} aria-hidden>
      {ways.map((w) => (
        <path key={w.id} data-is={w.is} d={pathOf(wayTo(w.a, w.b, names))} />
      ))}
    </svg>
  );
});

/** While she thinks a quiet light lies on the area she is on, or on the middle when it is all of the design. */
export function Thinks({ lab, at }: { lab: Lab; at: Arrangement }) {
  const [doing] = lab.doing;
  if (!doing) return null;
  const area = lab.areas.find((a) => a.name === doing.about);
  const box = (area && at.areas.get(area.id)?.box) ?? at.heart;
  return <div className="lm-say-thinks" data-on={area?.id ?? ""} style={standsAt(grow(box, 0.18 * Math.max(box.w, box.h)))} aria-hidden />;
}

/** The ghosts themselves, over the cards: nothing of it takes a press, so nothing slides under a pointer. */
export function Cards({ see, look, scene, at, ghosts, lit, least }: { see: Seen; look: Look; scene: Scene; at: Arrangement; ghosts: Ghosts; lit: ReadonlySet<string>; least: number }) {
  const again = ghosts.again.flatMap((id) => {
    const [thing, box] = [scene.things.get(id), at.boxes.get(id)];
    const measured = ghosts.sizes.get(id);
    return thing && box && measured ? [{ id, thing, box, measured, signs: { ...NONE, again: true } }] : [];
  });
  const cards = ghosts.cards.map((c) => ({ ...c, signs: { ...NONE, ghost: c.how === "changed" ? ("changed" as const) : ("new" as const) } }));
  return (
    <>
      {ghosts.areas.map(({ area, whole }) => (
        <div key={area.id} className="lm-say-area" data-lit={lit.has(area.id) ? "" : undefined} style={standsAt(grow(whole, 14))} aria-hidden />
      ))}
      {[...again, ...cards]
        .filter((c) => inSight(see, c.box))
        .map((c) => (
          <div key={c.id} className="lm-say-ghost" data-ghost-of={c.id} data-how={"how" in c ? c.how : "again"} data-lit={lit.has(c.id) ? "" : undefined} {...hued(c.thing.hue)} style={{ ...standsAt(c.box), ...hue(c.thing.hue) }} aria-hidden>
            <look.Card thing={c.thing} box={c.box} measured={c.measured} says={saysAt(c.measured, see.camera.z, least)} distance={see.distance} lit={null} picked={false} signs={c.signs} />
          </div>
        ))}
    </>
  );
}

/** Her question, near enough to read it: words of the world. */
export function AskCard({ see, asked, words }: { see: Seen; asked: Asked; words: string }) {
  if (!asksAt(see.camera.z) || !inSight(see, asked.card)) return null;
  return (
    <div className="lm-say-ask" data-ask-card="" style={{ ...standsAt(asked.card), padding: ASK.pad, }}>
      <div className="lm-say-ask__in" style={{ rowGap: ASK.gap }}>
      <span className="lm-say-ask__of" style={{ font: `560 ${ASK.head}px / ${ASK.headLine}px var(--lm-sans)` }}>
        {t("lab.says.asks")}
      </span>
      <span className="lm-say-ask__words" dir="auto" style={{ font: `${ASK.weight} ${ASK.size}px / ${ASK.line}px var(--lm-sans)` }}>
        {words}
      </span>
      </div>
    </div>
  );
}

/** The same from further away: one warm sign with its word. */
export function AskSign({ see, at }: { see: Seen; at: Box }) {
  if (asksAt(see.camera.z)) return null;
  return (
    <Pinned at={mid(at)} className="lm-say-pin">
      <span className="lm-say-sign" data-ask-sign="">
        <i aria-hidden />
        {t("lab.says.asks")}
      </span>
    </Pinned>
  );
}

/** The name of an area that would come, as large as its names are. */
export function AreaName({ look, area, place, see }: { look: Look; area: Area; place: AreaPlace; see: Seen }) {
  // as LabMap writes its own
  const flip = !!see.view.flip;
  return (
    <Pinned at={place.head} least={look.head.least} most={look.head.most} className="lm-say-head" style={{ "--lm-project": "var(--lm-mt-you)" } as CSSProperties} aria-hidden>
      <div className="lm-lm-turned" data-left={(flip && !look.sided) || undefined}>
        <look.Head area={area} place={{ ...place, side: headSide(look, place, flip) }} distance={see.distance} count={area.things.length} waits={0} part={partAt(look, see.camera.z)} quiet={false} />
      </div>
    </Pinned>
  );
}

/** Where something of the screen's own size begins that stands in a box of the world. */
export const cornerOn = (b: Box, { view }: Seen): Spot => ({ x: view.flip ? b.x + b.w : b.x, y: b.y });

/** What is too far away to be read says its name beside it. */
export function Words({ words, see }: { words: readonly Put[]; see: Seen }) {
  return (
    <>
      {words.map((w) => (
        <Pinned key={`${w.how}:${w.id}`} at={cornerOn(w.box, see)} className="lm-say-word" data-how={w.how} style={{ inlineSize: w.box.w * see.camera.z }} aria-hidden>
          {w.how === "out" ? <del dir="auto">{w.words}</del> : <span dir="auto">{w.words}</span>}
        </Pinned>
      ))}
    </>
  );
}
/** From a name to what it names. */
export function Stems({ words, names }: { words: readonly Put[]; names: readonly Box[] }) {
  const own = words.filter((w) => w.how !== "sum");
  if (!own.length) return null;
  return (
    <svg className="lm-say-ways" style={ZERO} aria-hidden>
      {own.map((w) => (
        <path key={`${w.how}:${w.id}`} data-is="stem" d={pathOf(wayTo(w.box, w.near, names.filter((b) => b !== w.near)))} />
      ))}
    </svg>
  );
}

const LEAN = { left: "0, -50%", right: "-100%, -50%", up: "-50%, 0", down: "-50%, -100%" } as const;
/** What lies outside the window is said at its edge: by the name of the nearest, and how many more. */
export function Outside({ see, boxes, name, names, things, letters }: { see: Seen; boxes: ReadonlyMap<string, Box>; name: (id: string) => string; names: readonly Box[]; things: readonly Box[]; letters: number }) {
  const marks = marksAt(boxes, see.camera, see.view);
  if (!marks.length) return null;
  const [under, all] = [names, things].map((row) => row.map((b) => boxToScreen(see.camera, see.view, b)));
  const stand: Box[] = [];
  return (
    <>
      {marks.map((m) => {
        const [first, ...more] = m.ids;
        const size = { w: CHIP.w * letters, h: ((CHIP.lines + (more.length ? 1 : 0)) * CHIP.line + 2 * CHIP.pad) * letters };
        const at = chipAt(m.side, m.at, size, see.view, [...under!, ...stand], all!);
        stand.push(chipBox(m.side, at, size));
        return (
          <div key={m.side} className="lm-say-edge" data-side={m.side} style={{ left: 0, maxInlineSize: size.w, transform: `translate(${at.x}px, ${at.y}px) translate(${LEAN[m.side]})` }} aria-hidden>
            <Chevron to={m.side} />
            <span>
              <span dir="auto">{name(first!)}</span>
              {more.length > 0 && <b>{t("lab.says.more", { n: more.length })}</b>}
            </span>
          </div>
        );
      })}
    </>
  );
}

/** At the bottom of the ground, beside its own buttons: the way back, or what somebody can do who goes through a list. */
function Below({ see: { view }, children }: { see: Seen; children: ReactNode }) {
  const [first, last] = view.flip ? [0, CORNER.w] : [CORNER.w, 0];
  const free = { from: view.insets.left + first, to: view.size.w - view.insets.right - last };
  return (
    <div className="lm-say-below" data-panel="" style={{ left: 0, transform: `translate(${(free.from + free.to) / 2}px, ${view.size.h - view.insets.bottom - 14}px) translate(-50%, -100%)` }}>
      {children}
    </div>
  );
}
/** Px of the screen the way back takes there. */
export const BACK: Size = { w: 76, h: 40 };
/** And a short sentence. */
export const BELOW: Size = { w: 300, h: 50 };
/** What stands there now: one thing at a time. `hint`: what found no room on the ground. */
export function Bottom({ see, bar, said, back, hint }: { see: Seen; bar: ReactNode; said: string; back: (() => void) | null; hint: string }) {
  if (bar) return <Below see={see}>{bar}</Below>;
  if (said)
    return (
      <Below see={see}>
        <span role="status" dir="auto">
          {said}
        </span>
      </Below>
    );
  if (back)
    return (
      <Below see={see}>
        <button type="button" onClick={back}>
          {t("lab.says.back")}
        </button>
      </Below>
    );
  return hint ? (
    <Below see={see}>
      <span data-hint="" dir="auto">
        {hint}
      </span>
    </Below>
  ) : null;
}
