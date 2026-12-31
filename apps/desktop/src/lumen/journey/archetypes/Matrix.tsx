// The matrix archetype (FRAMEWORK §6): the plan as criteria against evidence. The tile that carries the
// matrix stands large; the other panels stand small beside it; sources above, what you get below, as in
// every archetype.

import { useRef } from "react";
import { t } from "../../locale/t";
import { Glyph, Lock, partTitle, useReflow } from "../parts";
import type { ArchetypeProps } from "../registry";
import type { ShownPart } from "../rules";
import { Output, partData, Source, useRoles } from "./Flow";
import "./matrix.css";

type Part = ShownPart & { gone?: boolean };

export function Matrix({ parts, preview, fresh }: ArchetypeProps) {
  const host = useRef<HTMLDivElement>(null);
  const { sources, tiles, outputs, stilled } = useRoles(parts, preview);
  useReflow(host, stilled);
  const big: Part | undefined = tiles.find((p) => p.glyph === "matrix" && !p.gone) ?? tiles.find((p) => !p.gone);
  const small = tiles.filter((p) => p !== big);

  return (
    <div ref={host} className="jr-mx">
      <div className="jr-mx__line">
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
      {big ? (
        <div className="jr-tile jr-mx__t" {...partData(big, fresh)} title={partTitle(big)} data-ref={big.label}>
          <div className="jr-th">
            <b dir="auto">{big.label}</b>
            {big.gate ? <Lock /> : null}
            {big.detail ? <span className="jr-mx__sub">{big.detail}</span> : null}
          </div>
          <div className="jr-gl">
            <Glyph name={big.state === "ghost" && !big.pv ? "question" : big.glyph} />
          </div>
        </div>
      ) : null}
      {small.length ? (
        <div className="jr-mx__small">
          {small.map((p) => (
            <div key={p.id} className="jr-tile jr-mx__sm" {...partData(p, fresh)} title={partTitle(p)} data-ref={p.label}>
              <span className="jr-gl">
                <Glyph name={p.state === "ghost" && !p.pv ? "question" : p.glyph} />
              </span>
              <b dir="auto">{p.label}</b>
              {p.gate ? <Lock /> : null}
            </div>
          ))}
        </div>
      ) : null}
      <div className="jr-mx__line">
        <span className="jr-colh" data-at="out">
          {t("journey.bp.youGet")}
        </span>
        <div className="jr-outs">
          {outputs.map((p) => (
            <Output key={p.id} p={p} fresh={fresh} />
          ))}
        </div>
      </div>
    </div>
  );
}
