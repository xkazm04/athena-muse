// The map archetype (FRAMEWORK §6): the plan drawn where it happens. What Athena reads stands on top; the
// place itself and the panels it becomes in the middle; what you get below as a timeline, a lock wherever a
// signature waits.

import { useRef } from "react";
import { t } from "../../locale/t";
import { Glyph, Lock, partTitle, useReflow } from "../parts";
import type { ArchetypeProps } from "../registry";
import type { ShownPart } from "../rules";
import { partData, Source, useRoles } from "./Flow";
import "./map.css";

type Part = ShownPart & { gone?: boolean };

export function MapArchetype({ parts, narrow, preview, fresh }: ArchetypeProps) {
  const host = useRef<HTMLDivElement>(null);
  const { sources, tiles, outputs, stilled } = useRoles(parts, preview);
  useReflow(host, stilled);
  const placeTile: Part | undefined = tiles.find((p) => p.glyph === "map" && !p.gone) ?? tiles.find((p) => p.layout?.at === "map" && !p.gone);
  const rest = tiles.filter((p) => p !== placeTile);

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
            <span className="jr-gl">
              <Glyph name={placeTile.state === "ghost" && !placeTile.pv ? "question" : placeTile.glyph} />
            </span>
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
