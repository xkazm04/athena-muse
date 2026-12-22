// The map archetype (FRAMEWORK §6): the plan drawn where it happens. What Athena reads stands on top; the
// place itself (the map a place question brings, with the person's pin where they put it) and the
// panels it becomes in the middle; what you get below as a timeline, a lock wherever a signature waits.

import { useMemo, useRef } from "react";
import type { MaterialItem } from "../../../lib/contract";
import { t } from "../../locale/t";
import { mapOf, MapDrawing } from "../kinds/place";
import { Glyph, Lock, partTitle, useReflow } from "../parts";
import type { ArchetypeProps } from "../registry";
import type { ShownPart } from "../rules";
import { partData, Source, useRoles } from "./Flow";
import "./map.css";

type Part = ShownPart & { gone?: boolean };

const placed = (i: MaterialItem): i is MaterialItem & { at: [number, number] } => Array.isArray(i.at) && i.at.length >= 2;

export function MapArchetype({ parts, narrow, preview, plan, buildup, fresh }: ArchetypeProps) {
  const host = useRef<HTMLDivElement>(null);
  const { sources, tiles, outputs, stilled } = useRoles(parts, preview);
  useReflow(host, stilled);
  const placeTile: Part | undefined = tiles.find((p) => p.glyph === "map" && !p.gone) ?? tiles.find((p) => p.layout?.at === "map" && !p.gone);
  const rest = tiles.filter((p) => p !== placeTile);

  // the place: the first question that brings a map, with the pin where the answer put it
  const place = useMemo(() => {
    const q = plan?.questions.find((x) => mapOf(x));
    if (!q) return null;
    const map = mapOf(q)!;
    const items = (q.material?.items ?? []).filter(placed);
    const pinId = typeof q.material?.extra?.pin === "string" ? q.material.extra.pin : undefined;
    const you = items.find((i) => i.id === pinId) ?? items.find((i) => i.group === "you") ?? items[0];
    const answer = buildup.answers.find((a) => a.question === q.id);
    const mark = answer?.payload?.marks?.find((m) => m.item === you?.id);
    const pin: [number, number] | null = mark ? [mark.x, mark.y] : you ? [you.at[0], you.at[1]] : null;
    return { map, items, you: you?.id ?? null, pin: answer ? pin : null, guessPin: pin };
  }, [plan, buildup.answers]);

  return (
    <div ref={host} className="jr-mapa" data-narrow={narrow ? "" : undefined}>
      <div className="jr-mapa__srcs">
        <span className="jr-colh" data-at="in">
          {t("journey.bp.reads")}
        </span>
        <div className="jr-ins">
          {sources.map((p) => (
            <Source key={p.id} p={p} fresh={fresh} />
          ))}
          {!sources.length ? <span className="jr-none">{t("journey.bp.noSources")}</span> : null}
        </div>
      </div>
      <div className="jr-mapa__grid">
        {placeTile ? (
          <div className="jr-tile jr-mapa__place" {...partData(placeTile, fresh)} title={partTitle(placeTile)} data-ref={placeTile.label}>
            {place ? (
              <MapDrawing map={place.map} items={place.items} pin={place.pin ?? place.guessPin} you={place.you} className="jr-mapa__bm" />
            ) : (
              <span className="jr-gl">
                <Glyph name={placeTile.state === "ghost" && !placeTile.pv ? "question" : placeTile.glyph} />
              </span>
            )}
            {place && !place.pin ? <span className="jr-mapa__q" aria-hidden="true">?</span> : null}
            <div className="jr-mapa__pl">
              <span className="jr-mapa__tk" dir="auto">
                {placeTile.label}
                {placeTile.gate ? <Lock /> : null}
              </span>
              {placeTile.detail ? <b className="jr-mapa__tv">{placeTile.detail}</b> : null}
            </div>
          </div>
        ) : null}
        {rest.map((p) => (
          <div key={p.id} className="jr-tile jr-mapa__t" {...partData(p, fresh)} title={partTitle(p)} data-ref={p.label}>
            <span className="jr-mapa__tk" dir="auto">
              {p.label}
              {p.gate ? <Lock /> : null}
            </span>
            <span className="jr-gl">
              <Glyph name={p.state === "ghost" && !p.pv ? "question" : p.glyph} />
            </span>
          </div>
        ))}
      </div>
      <div className="jr-mapa__out">
        <span className="jr-colh" data-at="out">
          {t("journey.bp.youGet")}
        </span>
        <ol className="jr-mapa__tl" aria-label={t("journey.map.timeline")}>
          {outputs.map((p) => {
            const needs = p.gate || p.state === "needs_signature";
            return (
              <li key={p.id} className="jr-mapa__tn" {...partData(p, fresh)} data-needs={needs ? "" : undefined} title={partTitle(p)} data-ref={p.label}>
                <i aria-hidden="true" />
                <b dir="auto">
                  {p.label}
                  {needs ? <Lock title={t("journey.bp.needsYou")} /> : null}
                </b>
                {p.detail ? <small dir="auto">{p.detail}</small> : null}
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
