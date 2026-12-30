// All of Settings by name, under the question: six threads, a bead on each for what stands together. A bead that glows
// waits for the person, a lit ring is not as she comes. What is behind a name is told when it is pointed at.

import { type FocusEvent, memo, type PointerEvent, useLayoutEffect, useRef, useState } from "react";
import { andList } from "../../locale/format";
import { t } from "../../locale/t";
import { type Control, type Group, GROUPS, needing, type Shelf, shelvesOf, unusual } from "./model";
import { type Deep, groupLine, groupName, topicName } from "./parts";

/** So many settings behind a bead are named; the rest are a number. */
const NAMES_MAX = 2;
/** Ms a pointer rests on a group before its thread is unrolled: on the way to a bead it crosses others. */
const REST_MS = 140;

/** What is behind a bead, in a line. */
function shelfLine({ controls }: Shelf): string {
  const needs = needing(controls)[0]?.needs;
  if (needs) return needs.why;
  const own = unusual(controls);
  const named = (of: readonly Control[], name: (c: Control) => string) => {
    const names = of.slice(0, NAMES_MAX).map(name);
    return andList(of.length > NAMES_MAX ? [...names, t("settings.map.others", { n: of.length - NAMES_MAX })] : names);
  };
  if (!own.length) return named(controls, (c) => c.title);
  return t("settings.map.own", { names: named(own, (c) => `${c.title} (${c.value ?? ""})`) });
}

/** How the six threads stand in the room there is: with air, close under each other, or rolled up with one unrolled. */
const FITS = ["wide", "close", "rolled"] as const;
type Fit = (typeof FITS)[number];

/** The first of them in which nothing is hidden. */
function useFit(controls: readonly Control[], lit: boolean) {
  const nav = useRef<HTMLElement>(null);
  const [fit, setFit] = useState<Fit>("wide");
  useLayoutEffect(() => {
    const el = nav.current;
    if (!el || lit) return;
    const look = () => {
      const was = el.dataset.fit;
      const best = FITS.find((x) => {
        el.dataset.fit = x;
        return x === "rolled" || el.scrollHeight <= el.clientHeight + 1;
      })!;
      el.dataset.fit = was;
      setFit(best);
    };
    look();
    if (typeof ResizeObserver === "undefined") return;
    const seen = new ResizeObserver(look);
    for (const x of el.parentElement!.children) if (x !== el) seen.observe(x);
    seen.observe(el.parentElement!);
    return () => seen.disconnect();
  }, [controls, lit]);
  return [nav, fit] as const;
}

/** Beside an answer only the six names stay, and how much of what fits is in each. */
export const Everything = memo(function Everything({ controls, lit, deep }: { controls: readonly Control[]; lit: readonly Control[] | null; deep: Deep }) {
  const [nav, fit] = useFit(controls, lit !== null);
  const [told, tell] = useState("");
  const [at, setAt] = useState<Group | null>(null);
  const rest = useRef<number>();
  const groups = GROUPS.map((g) => ({ g, shelves: shelvesOf(g, controls) }));
  const calls = (s: Shelf) => s.controls.some((c) => c.needs);
  const first = groups.find((x) => x.shelves.some(calls)) ?? groups.find((x) => x.shelves.some((s) => unusual(s.controls).length)) ?? groups[0]!;
  const here = at ?? first.g;

  const points = (g: Group, words: string) => ({
    onPointerEnter: (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      tell(words);
      clearTimeout(rest.current);
      rest.current = window.setTimeout(() => setAt(g), REST_MS);
    },
    onPointerLeave: () => {
      clearTimeout(rest.current);
      tell("");
    },
    onFocus: (e: FocusEvent) => {
      if (!e.currentTarget.matches(":focus-visible")) return;
      tell(words);
      setAt(g);
    },
    onBlur: () => tell(""),
    "aria-description": words,
  });

  return (
    <nav ref={nav} className="lm-set-map" aria-label={t("settings.map")} data-lit={lit ? "" : undefined} data-fit={lit ? undefined : fit}>
      {groups.map(({ g, shelves }) => {
        const fits = lit?.filter((c) => c.group === g).length;
        return (
          <section key={g} data-group={g} data-fits={fits || undefined} data-here={g === here || undefined}>
            <button type="button" onClick={(e) => deep.open({ group: g }, e.currentTarget)} {...points(g, groupLine(g, controls) ?? t("settings.kind.unknown"))}>
              <b>{groupName(g)}</b>
              {fits ? <span>{t("settings.ask.in", { n: fits })}</span> : null}
            </button>
            <ul hidden={lit !== null}>
              {shelves.map((s) => (
                <li key={s.topic} data-s={calls(s) ? "needs" : unusual(s.controls).length ? "own" : undefined}>
                  <button type="button" data-ref={topicName(g, s.topic)} onClick={(e) => deep.open({ group: g, topic: s.topic }, e.currentTarget)} {...points(g, shelfLine(s))}>
                    {topicName(g, s.topic)}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {lit ? null : (
        <p aria-hidden="true" data-told={told ? "" : undefined}>
          {told}
        </p>
      )}
    </nav>
  );
});
