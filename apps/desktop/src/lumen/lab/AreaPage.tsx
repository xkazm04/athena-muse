// One card, opened: every point with its words, in its named groups, and the ideas that touch it. The points
// are one Tab stop, as on the canvas; Enter goes on to a point's own page.

import { Fragment, useMemo, useRef } from "react";
import type { Lab } from "../../lib/contract";
import { t } from "../locale/t";
import { Bang } from "./Canvas";
import type { Room } from "./fit";
import { nameOf, viewOf, type Marks } from "./model";
import { AREA_STEPS, Page } from "./Page";
import { Picture, type PictureLoader } from "./Picture";
import { useRoving } from "./roving";
import { namesOf } from "./words";

export interface AreaPageProps {
  lab: Lab;
  id: string;
  marks: Marks;
  room: Room | null;
  turn: string;
  focus?: string;
  onInto: (id: string) => void;
  onOut: () => void;
  /** Where that leads, when it is not the whole canvas. */
  outWords?: string;
  onKeep?: (ids: string[], keep: boolean) => void;
  picture?: PictureLoader;
}

/** A full stop that ends no sentence: after a title or an initial ("Dr.", "J."), or after "e.g.". */
const SHORT = /(?:^|[\s(])(?:Dr|Mr|Mrs|Ms|St|No|Nr|Prof|Fr|Hr|Mgr|Ing|Bc|\p{Lu}|\p{L}\.\p{L})\.$/u;

/** A text's first sentence, and the rest of it. */
export function halves(text: string): [string, string] {
  for (const end of text.matchAll(/[.!?؟。](?=\s)/g)) {
    const first = text.slice(0, end.index + 1);
    if (SHORT.test(first)) continue;
    return first.length < text.trimEnd().length ? [first, text.slice(first.length)] : [text, ""];
  }
  return [text, ""];
}

export function AreaPage({ lab, id, marks, room, turn, focus, onInto, onOut, outWords, onKeep, picture }: AreaPageProps) {
  const view = useMemo(() => viewOf(lab).areas.find((a) => a.area.id === id)!, [lab, id]);
  const { area, points, groups, ideas } = view;
  const list = useRef<HTMLDivElement>(null);
  const ids = useMemo(() => [...groups.flatMap((g) => g.points.map((p) => p.id)), ...ideas.map((i) => i.id)], [groups, ideas]);
  const { tab, onKeyDown, onFocus } = useRoving(list, ids);
  const drafts = points.filter((p) => p.state === "draft").map((p) => p.id);
  return (
    <Page
      label={area.name}
      hue={area.hue}
      kind="area"
      steps={AREA_STEPS}
      room={room}
      says={`${lab.rev}:${turn}:${area.picture?.src ?? ""}`}
      out={outWords ?? t("lab.out")}
      onOut={onOut}
      focus={focus}
      acts={
        drafts.length && onKeep ? (
          <>
            <span className="lm-lab-acts__said">{t("lab.area.drafts", { n: drafts.length })}</span>
            <button type="button" className="lm-btn" onClick={() => onKeep(drafts, true)}>
              {t(drafts.length > 1 ? "lab.keep.all" : "lab.keep")}
            </button>
            <button type="button" className="lm-btn" onClick={() => onKeep(drafts, false)}>
              {t(drafts.length > 1 ? "lab.leave.all" : "lab.leave")}
            </button>
          </>
        ) : null
      }
    >
      <header className="lm-lab-page__head">
        <div>
          <h2 className="lm-lab-page__name" dir="auto">
            {area.name}
          </h2>
          <p className="lm-lab-page__about" dir="auto">
            {area.about}
          </p>
        </div>
        {picture && area.picture ? <Picture className="lm-lab-page__picture" picture={area.picture} load={picture} said /> : null}
      </header>
      <div ref={list} className="lm-lab-texts" onKeyDown={onKeyDown} onFocus={onFocus}>
        {groups.map((g) => (
          <Fragment key={g.name ?? ""}>
            {g.name ? (
              <h3 className="lm-lab-texts__group" dir="auto">
                {g.name}
              </h3>
            ) : null}
            <ul className="lm-lab-texts__list" role="list">
              {g.points.map((p) => {
                const against = marks.clash.get(p.id);
                const [first, rest] = halves(p.text);
                return (
                  <li key={p.id}>
                    <button type="button" className="lm-lab-text" data-rove={p.id} data-ref={p.name} data-draft={p.state === "draft" ? "" : undefined} data-new={marks.lit.has(p.id) ? "" : undefined} data-asked={marks.asked.has(p.id) ? "" : undefined} tabIndex={tab(p.id)} onClick={() => onInto(p.id)}>
                      <span className="lm-lab-text__name">
                        <i className="lm-lab-dot" aria-hidden="true" />
                        <span className="lm-lab-point__words" dir="auto">
                          {p.name}
                        </span>
                        {against ? <Bang /> : null}
                        {p.state === "draft" ? <small className="lm-lab-tag">{t("lab.draft")}</small> : null}
                      </span>
                      <span className="lm-lab-text__says" dir="auto">
                        {first}
                        {rest ? <span className="lm-lab-text__rest">{rest}</span> : null}
                      </span>
                      {against ? <span className="lm-lab-text__clash">{t("lab.clash", { name: namesOf(against.flatMap((x) => nameOf(lab, x) ?? [])) })}</span> : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          </Fragment>
        ))}
        {ideas.length ? (
          <>
            <h3 className="lm-lab-texts__group">{t("lab.ideas")}</h3>
            <ul className="lm-lab-texts__list" role="list">
              {ideas.map((i) => (
                <li key={i.id}>
                  <button type="button" className="lm-lab-text" data-idea="" data-rove={i.id} data-ref={i.name} tabIndex={tab(i.id)} onClick={() => onInto(i.id)}>
                    <span className="lm-lab-text__name">
                      <i className="lm-lab-dot" aria-hidden="true" />
                      <span className="lm-lab-point__words" dir="auto">
                        {i.name}
                      </span>
                    </span>
                    <span className="lm-lab-text__says" dir="auto">
                      {i.text}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {ids.length ? null : <p className="lm-lab-none">{t("lab.none")}</p>}
      </div>
    </Page>
  );
}
