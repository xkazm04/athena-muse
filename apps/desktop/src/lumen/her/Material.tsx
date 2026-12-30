// What she is made of, very quietly, behind a page that stands beside Home (ADR 0211): birds, splinters, frost, smoke.
// Every page that has the window for itself carries it once, under its words (shell/pages.test.tsx holds that), so they
// are one place whoever she is. It is one still outline in the quiet tone of the person's colour, or hers: nothing in it
// moves, and nothing in it means anything.

import { type CSSProperties, memo } from "react";
import type { AthenaForm } from "../../lib/contract";
import { useStand } from "../athenas/known";
import { useKept } from "../avatar/now";
import { LINE, motifOf } from "./motifs";
import { useHer } from "./store";

/** It is drawn once, so large, and fills whatever window there is. What it stands on lies under the foot of the window. */
const W = 1600;
const H = 1000;
const DEEP = H / (LINE - 0.06);
const SEED = 11;

const drawn = new Map<AthenaForm, string>();
function outlineOf(form: AthenaForm): string {
  const had = drawn.get(form);
  if (had !== undefined) return had;
  const motif = motifOf(form);
  const d = motif
    .pieces({ x: 0, y: 0, w: W, h: DEEP, r: 0 }, motif.behind[0], SEED)
    .map((p) => p.d)
    .join("");
  drawn.set(form, d);
  return d;
}

export const Material = memo(function Material() {
  // who is tried on in Theming is there at once
  const guest = useHer((s) => s.guest);
  const { who } = useStand(useKept().form);
  const form = guest ?? who;
  return (
    <svg className="lm-material" data-of={form} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false" style={{ "--lm-material-of": motifOf(form).behind[1] } as CSSProperties}>
      <path d={outlineOf(form)} />
    </svg>
  );
});
