// The canvas archetype (FRAMEWORK §6): the panels pinned side by side on one board. Sources read across the
// top, what you get below, as in every archetype.

import { useRef } from "react";
import { t } from "../../locale/t";
import { useReflow } from "../parts";
import type { ArchetypeProps } from "../registry";
import { Links, Output, Source, Tile, useRoles } from "./Flow";
import "./canvas.css";

export function Canvas({ parts, links, narrow, preview, fresh }: ArchetypeProps) {
  const host = useRef<HTMLDivElement>(null);
  const { sources, tiles, outputs, stilled } = useRoles(parts, preview);
  useReflow(host, stilled);
  return (
    <div ref={host} className="jr-cv" data-narrow={narrow ? "" : undefined}>
      <Links host={host} links={links} parts={parts} />
      <span className="jr-colh jr-cv-h" data-at="in">
        {t("journey.bp.reads")}
      </span>
      <div className="jr-cv-refs">
        {sources.map((p) => (
          <Source key={p.id} p={p} fresh={fresh} />
        ))}
        {!sources.length ? <span className="jr-none">{t("journey.bp.noSources")}</span> : null}
      </div>
      <span className="jr-colh jr-cv-h" data-at="ws">
        {t("journey.canvas.board")}
      </span>
      <div className="jr-cv-board">
        {tiles.map((p) => (
          <Tile key={p.id} p={p} fresh={fresh} />
        ))}
      </div>
      <span className="jr-colh jr-cv-h" data-at="out">
        {t("journey.bp.youGet")}
      </span>
      <div className="jr-cv-outs">
        {outputs.map((p) => (
          <Output key={p.id} p={p} fresh={fresh} />
        ))}
      </div>
    </div>
  );
}
