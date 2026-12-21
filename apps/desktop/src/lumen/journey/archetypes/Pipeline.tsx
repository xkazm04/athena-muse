// The pipeline archetype (FRAMEWORK §6): items move through stages, top to bottom. Sources feed the first
// stage; each row of panels is a stage (a part's `layout.order` names its row, else the plan's order fills
// rows of two beside the question, three opened whole); a flowing connector joins the rows; what you get
// leaves the last one.

import { useRef } from "react";
import { t } from "../../locale/t";
import { useReflow } from "../parts";
import type { ArchetypeProps } from "../registry";
import type { ShownPart } from "../rules";
import { Output, Source, Tile, useRoles } from "./Flow";
import "./pipeline.css";

type Part = ShownPart & { gone?: boolean };

/** The stages: rows by `layout.order` when the plan gives one, else rows of `per` in plan order. */
export function stagesOf(tiles: Part[], per: number): Part[][] {
  if (tiles.some((p) => p.layout?.order !== undefined)) {
    const rows = new Map<number, Part[]>();
    for (const p of tiles) {
      const r = p.layout?.order ?? 0;
      rows.set(r, [...(rows.get(r) ?? []), p]);
    }
    return [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([, l]) => l);
  }
  const out: Part[][] = [];
  for (let i = 0; i < tiles.length; i += per) out.push(tiles.slice(i, i + per));
  return out;
}

function Flowing({ stilled }: { stilled: boolean }) {
  return <i className="jr-pp-flow" data-still={stilled ? "" : undefined} aria-hidden="true" />;
}

export function Pipeline({ parts, narrow, preview, fresh }: ArchetypeProps) {
  const host = useRef<HTMLDivElement>(null);
  const { sources, tiles, outputs, stilled } = useRoles(parts, preview);
  useReflow(host, stilled);
  const rows = stagesOf(tiles, narrow ? 2 : 3);
  return (
    <div ref={host} className="jr-pp" data-narrow={narrow ? "" : undefined}>
      <span className="jr-colh jr-pp-h" data-at="in">
        {t("journey.bp.reads")}
      </span>
      <div className="jr-pp-src">
        {sources.map((p) => (
          <Source key={p.id} p={p} fresh={fresh} />
        ))}
        {!sources.length ? <span className="jr-none">{t("journey.bp.noSources")}</span> : null}
      </div>
      <span className="jr-colh jr-pp-h" data-at="ws">
        {t("journey.pipeline.steps")}
      </span>
      <div className="jr-pp-rows">
        <Flowing stilled={stilled} />
        {rows.map((row, i) => (
          <div key={i} className="jr-pp-stage">
            <ol className="jr-pp-row" aria-label={t("journey.pipeline.step", { n: i + 1 })} style={{ gridTemplateColumns: `repeat(${row.length}, minmax(0, 1fr))` }}>
              {row.map((p) => (
                <li key={p.id}>
                  <Tile p={p} fresh={fresh} />
                </li>
              ))}
            </ol>
            <Flowing stilled={stilled} />
          </div>
        ))}
      </div>
      <span className="jr-colh jr-pp-h" data-at="out">
        {t("journey.bp.youGet")}
      </span>
      <div className="jr-pp-outs">
        {outputs.map((p) => (
          <Output key={p.id} p={p} fresh={fresh} />
        ))}
      </div>
    </div>
  );
}
