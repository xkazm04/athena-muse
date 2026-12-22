// The matrix archetype (FRAMEWORK §6): the plan as criteria × evidence. The criteria are the sort
// question's answer (numbered while they must hold, "+" while nice to have; Athena's suggestion, dashed,
// until it is answered); the columns are the sources that may count for them, a dot where one does.
// The tile that carries the matrix stands large; the other panels stand small beside it; sources above,
// what you get below, as in every archetype.

import { useMemo, useRef } from "react";
import type { Question } from "../../../lib/contract";
import { comma } from "../../locale/format";
import { t } from "../../locale/t";
import { bucketsOf, suggestedBoard, type Board } from "../kinds/sort";
import { Glyph, Lock, partTitle, useReflow } from "../parts";
import type { ArchetypeProps } from "../registry";
import type { ShownPart } from "../rules";
import { Output, partData, Source, useRoles } from "./Flow";
import "./matrix.css";

type Part = ShownPart & { gone?: boolean };

interface Row {
  v: string;
  label: string;
  /** "must" for the first bucket, "nice" for the others that count */
  b: "must" | "nice";
  n: number;
}

/** The question the matrix reads its rows from: the sort, else one whose material pairs criteria with sources. */
function criteriaQuestion(qs: readonly Question[] | undefined): Question | undefined {
  return qs?.find((q) => q.kind === "sort") ?? qs?.find((q) => q.material?.extra?.pairs);
}

/** Which sources may count for each criterion: the material's pairs, else what each option adds. */
function pairsOf(q: Question): Record<string, string[]> {
  const own = q.material?.extra?.pairs;
  if (own && typeof own === "object" && !Array.isArray(own)) {
    const out: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(own as Record<string, unknown>)) if (Array.isArray(v)) out[k] = v.filter((x): x is string => typeof x === "string");
    return out;
  }
  return Object.fromEntries(q.options.map((o) => [o.value, o.adds ?? []]));
}

export function Matrix({ parts, narrow, preview, plan, buildup, answers, fresh }: ArchetypeProps) {
  const host = useRef<HTMLDivElement>(null);
  const { sources, tiles, outputs, stilled } = useRoles(parts, preview);
  useReflow(host, stilled);
  const q = criteriaQuestion(plan?.questions);
  const big: Part | undefined = tiles.find((p) => p.glyph === "matrix" && !p.gone) ?? tiles.find((p) => !p.gone);
  const small = tiles.filter((p) => p !== big);

  const { rows, off, guess } = useMemo(() => {
    if (!q) return { rows: [] as Row[], off: [] as string[], guess: false };
    const buckets = bucketsOf(q);
    const given = answers[q.id];
    const payload = buildup.answers.find((a) => a.question === q.id)?.payload;
    let board: Board;
    if (given && payload?.buckets) board = payload.buckets;
    else if (given) board = { [buckets[0]!]: given };
    else board = suggestedBoard(q, buckets);
    const label = (v: string) => {
      const o = q.options.find((x) => x.value === v);
      return o?.short || o?.label || v;
    };
    const out: Row[] = [];
    buckets.slice(0, -1).forEach((b, bi) =>
      (board[b] ?? []).forEach((v, i) => {
        if (q.options.some((o) => o.value === v)) out.push({ v, label: label(v), b: bi === 0 ? "must" : "nice", n: i + 1 });
      }),
    );
    const used = new Set(out.map((r) => r.v));
    return { rows: out, off: q.options.filter((o) => !o.locked && !used.has(o.value)).map((o) => o.short || o.label), guess: !given };
  }, [q, answers, buildup.answers]);

  const pairs = useMemo(() => (q ? pairsOf(q) : {}), [q]);
  const live = sources.filter((s) => !s.gone);
  const paired = live.filter((s) => rows.some((r) => pairs[r.v]?.includes(s.id)));
  const cols = paired.length ? paired : live;
  const locked = q?.options.filter((o) => o.locked) ?? [];

  return (
    <div ref={host} className="jr-mx" data-narrow={narrow ? "" : undefined}>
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
          {rows.length && cols.length ? (
            <table className="jr-mx__tbl" data-guess={guess ? "" : undefined} aria-label={t("journey.matrix.label")}>
              <thead>
                <tr>
                  <td />
                  {cols.map((c) => (
                    <th key={c.id} scope="col" title={c.label} data-pv={c.pv}>
                      {c.label}
                    </th>
                  ))}
                  {locked.length ? (
                    <th scope="col" className="jr-mx__lk" title={t("journey.matrix.neverTitle")}>
                      <Lock title={t("journey.matrix.neverTitle")} />
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.v} data-b={r.b}>
                    <th scope="row">
                      <span className="jr-mx__n" data-b={r.b} aria-hidden="true">
                        {r.b === "must" ? r.n : "+"}
                      </span>
                      <span className="jr-mx__r">{r.label}</span>
                    </th>
                    {cols.map((c) => {
                      const on = !!pairs[r.v]?.includes(c.id);
                      return (
                        <td key={c.id} data-on={on ? "" : undefined} data-pv={on ? c.pv : undefined}>
                          <i className="jr-mx__d" aria-hidden="true" />
                          <span className="jr-mx__sr">{on ? t("journey.matrix.counts", { row: r.label, col: c.label }) : t("journey.matrix.context", { row: r.label, col: c.label })}</span>
                        </td>
                      );
                    })}
                    {locked.length ? (
                      <td className="jr-mx__x">
                        <i aria-hidden="true" />
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="jr-gl">
              <Glyph name={big.state === "ghost" && !big.pv ? "question" : big.glyph} />
            </div>
          )}
          {off.length || locked.length ? (
            <div className="jr-mx__foot">
              {off.length ? (
                <span>
                  <b>{t("journey.matrix.off")}</b> <em>{off.join(comma())}</em>
                </span>
              ) : null}
              {locked.length ? (
                <span className="jr-mx__never" title={locked.map((o) => o.locked).join(" · ")}>
                  <Lock />
                  {t("journey.matrix.never", { n: locked.length })}
                </span>
              ) : null}
            </div>
          ) : null}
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
