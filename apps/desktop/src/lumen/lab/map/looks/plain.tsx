// The plainest look: proof that the seam holds. Columns of cards under each area's name; no style of its own.

import { islandsOf } from "../arrange";
import type { Look } from "../look";
import { blockOf } from "../arrange";
import { around, grow } from "../../../canvas/camera";
import type { Box } from "../../../canvas/types";

const letters = (size: number, line: number, weight: number) => ({ size, line, weight });

export const plain: Look = {
  id: "plain",
  name: "Plain",
  face: "var(--lm-sans)",
  card: { width: { 0: 600, 1: 288, 2: 288 }, name: { 0: letters(32, 38, 600), 1: letters(18, 23, 600), 2: letters(18, 23, 560) }, text: letters(15, 21, 400), pad: { x: 18, y: 16 }, gap: 6, foot: 0, alone: { 0: [56, 50], 1: [34, 30, 28], 2: [34, 30, 28] } },
  head: { least: 0.38, most: 1 },
  headSize: (a) => ({ w: a.name.length * 30, h: 64, dx: 0, dy: -64 }),
  nameSize: (t) => ({ w: Math.min(230, t.name.length * 6.6), h: 18, dx: -Math.min(230, t.name.length * 6.6) / 2, dy: -9 }),
  steps: { gap: 24, into: 0, level: 24, beside: 24, below: 26, apart: 60 },
  arrange: (scene, sizes) => {
    const heart = { w: 720, h: 300 };
    const blocks = scene.areas.map((a) => {
      const cols = Math.max(1, Math.round(Math.sqrt(a.things.length / 1.6)));
      const tall = new Array<number>(cols).fill(0);
      const boxes: [string, Box][] = a.things.map((id) => {
        const s = sizes.get(id)!;
        // a wide one takes two columns
        const wide = s.w > 300 && cols > 1;
        const free = wide ? tall.slice(1).map((h, i) => Math.max(h, tall[i]!)) : tall;
        const c = free.indexOf(Math.min(...free));
        if (wide) tall[c] = free[c]!;
        const box = { x: c * 312, y: tall[c]!, w: s.w, h: s.h };
        tall[c] = box.y + s.h + 24;
        if (wide) tall[c + 1] = tall[c]!;
        return [id, box];
      });
      return blockOf(boxes);
    });
    const at = islandsOf([heart, ...blocks.map((b) => ({ w: Math.max(b.w, 640), h: b.h + 110 }))], { gap: 200, aspect: 1.6 });
    const boxes = new Map<string, Box>();
    const areas = new Map(
      scene.areas.map((a, i) => {
        const [spot, block] = [at[i + 1]!, blocks[i]!];
        for (const [id, b] of block.boxes) boxes.set(id, { ...b, x: b.x + spot.x, y: b.y + spot.y + 110 });
        return [a.id, { box: { ...spot, w: Math.max(block.w, 640), h: block.h + 110 }, head: { x: spot.x, y: spot.y + 84 }, side: 0 as const }];
      }),
    );
    const mine = { x: 0, y: 0, ...heart };
    return { boxes, areas, heart: mine, bounds: grow(around([mine, ...[...areas.values()].map((a) => a.box), ...boxes.values()]), 40) };
  },
  Ground: () => null,
  Ties: ({ scene, at, of }) => (
    <svg style={{ position: "absolute", overflow: "visible", width: 1, height: 1 }}>
      {scene.ties
        .filter((t) => t.from === of || t.to === of)
        .map((t) => {
          const [a, b] = [at.boxes.get(t.from)!, at.boxes.get(t.to)!];
          return <line key={t.id} x1={a.x + a.w / 2} y1={a.y + a.h / 2} x2={b.x + b.w / 2} y2={b.y + b.h / 2} stroke="var(--lm-ink3)" strokeWidth={2} vectorEffect="non-scaling-stroke" />;
        })}
    </svg>
  ),
  Card: ({ thing, measured, says, lit, picked }) => (
    <div style={{ boxSizing: "border-box", width: "100%", height: "100%", padding: "15px 17px" /* with its border the 16 and 18 that were measured */, borderRadius: 14, background: "color-mix(in oklab, var(--lm-project, var(--lm-ink3)) 16%, var(--lm-bg2))", border: `1px ${thing.state === "draft" ? "dashed" : "solid"} color-mix(in oklab, var(--lm-project, var(--lm-ink3)) ${picked ? 90 : 34}%, transparent)`, opacity: lit === "dim" ? 0.35 : 1, color: "var(--lm-ink)", overflow: "hidden" }}>
      {says === "nothing" ? null : says === "name" ? (
        <b style={{ font: `600 ${measured.alone.size}px/1.16 var(--lm-heading)` }}>{thing.name}</b>
      ) : (
        <>
          <b style={{ display: "block", font: `600 ${thing.tier === 0 ? "32px/38px" : "18px/23px"} var(--lm-heading)` }}>{thing.name}</b>
          <span style={{ display: "block", marginTop: 6, font: "400 15px/21px var(--lm-sans)", color: "var(--lm-ink2)" }}>{thing.text === thing.name ? "" : thing.text}</span>
        </>
      )}
    </div>
  ),
  Head: ({ area, count }) => (
    <div style={{ transform: "translateY(-100%)", font: "600 56px/64px var(--lm-heading)", color: "var(--lm-ink)" }}>
      {area.name} <span style={{ color: "var(--lm-ink3)", fontWeight: 400, fontSize: 34 }}>{count}</span>
    </div>
  ),
  Heart: ({ scene }) => (
    <div style={{ font: "600 84px/1.05 var(--lm-heading)", color: "var(--lm-ink)", textAlign: "center", display: "grid", placeContent: "center", height: "100%" }}>{scene.name}</div>
  ),
  Name: ({ thing }) => <span style={{ position: "absolute", transform: "translate(-50%, -50%)", font: "500 13px/18px var(--lm-sans)", color: "var(--lm-ink)", maxWidth: 230, overflow: "hidden", textOverflow: "ellipsis" }}>{thing.name}</span>,
};
