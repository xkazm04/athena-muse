// All that is drawn in the first meeting, on one clock (ADR 0113). One picture is: what is heard right now, then the
// line, then the stage behind it, the twin, and the labels on their wires. The line and the typing keep their pace
// when the machine is slow; only she is drawn less often then. When the page is hidden nothing runs, and `dispose`
// gives everything back.

import type { EarsNow, Scene, SceneHow, SceneParts } from "../types";
import { rowPitch } from "./camera";
import { Daybreak } from "./dawn";
import { Detail, SOFT } from "./detail";
import { Labels } from "./labels";
import { createLine } from "./line";
import { createStage } from "./stage";
import { createTwin } from "./twin";

/** Seconds for one picture beyond which time does not run any further: the page was busy, or away. */
const LONGEST = 0.1;
/** More pixels than two for one of the page nobody sees. */
const SHARPEST = 2;
/** Below this it is the room that is heard, not a person. */
const ROOM = 0.03;

export function createScene(parts: SceneParts, how: SceneHow): Scene {
  const { root } = parts;
  const { light, calm } = how;
  const line = createLine(parts.line, { light, calm });
  const twin = createTwin(parts.twin, { light, calm });
  const labels = new Labels(parts.labels, parts.wires, calm);
  const daybreak = new Daybreak(calm);
  const stage = createStage(parts.stage, {
    light,
    calm,
    lit(to) {
      line.light(to);
      twin.dress(to);
    },
  });
  const detail = new Detail(stage.soft ? SOFT : 0);
  let [width, height, dpr] = [0, 0, 0];
  let you = 0;
  let last = 0;
  let owed = 0;
  let beat = 0;
  let frame = 0;
  let closed = false;

  function resize(): void {
    [width, height, dpr] = [root.clientWidth || innerWidth, root.clientHeight || innerHeight, devicePixelRatio || 1];
    const ratio = Math.min(SHARPEST, dpr);
    line.size(width, height, ratio);
    twin.size(width, height, ratio);
    labels.measure();
    detail.forget();
    settle();
  }

  /** What the level leaves out. Fewer pixels, but the rows of the ground stay where they are. */
  function settle(): void {
    const { detail: less, share, plain } = detail.now;
    const full = Math.min(SHARPEST, dpr);
    const pitch = rowPitch(height, full);
    stage.size(width, height, (full * Math.round(pitch * share)) / pitch);
    stage.detail = less;
    line.plain = plain;
    root.dataset.lite = String(less);
  }

  /** What the page's own look has to know: she stands in another light, or one form gives way to another. */
  function mark(): void {
    const { pane, turning } = stage;
    if (root.dataset.pane !== (pane ?? undefined)) {
      if (pane) root.dataset.pane = pane;
      else delete root.dataset.pane;
    }
    if ("turning" in root.dataset === turning) return;
    if (turning) root.dataset.turning = "";
    else delete root.dataset.turning;
  }

  function draw(now: number): void {
    // first of all: a mistake in one picture must not stop the ones after it
    frame = requestAnimationFrame(draw);
    const real = last ? (now - last) / 1000 : 1 / 60;
    const dt = Math.min(LONGEST, Math.max(0, real));
    last = now;
    if ((devicePixelRatio || 1) !== dpr) resize();
    // while a light is on its way the browser draws the whole page twice: that says nothing about her
    if (daybreak.now) detail.forget();
    else if (detail.seen(real)) settle();

    const voice = how.sound.frame();
    const ears: EarsNow = how.ears();
    const level = ears.on ? Math.min(1, Math.max(0, ears.level - ROOM) * 1.15) : 0;
    you += (level - you) * (1 - 0.86 ** (dt * 60));
    line.frame(dt, voice, ears);
    const heard = { voice, you, string: line.y, goal: line.goal };
    stage.move(dt, heard);
    owed += dt;
    if (++beat % detail.now.every === 0 && !stage.resting) {
      stage.paint(Math.min(LONGEST, owed), heard);
      owed = 0;
    }
    const { wordsAt: words } = stage;
    twin.frame(dt, { unit: stage.unit, css: stage.css, hx: stage.now("hx"), words, veil: stage.now("veil") });
    const box = stage.windowBox();
    labels.move(dt, { stage, twin, twinShows: twin.shows, words, pane: box && stage.pane ? { ...box, light: stage.pane } : null });
    mark();
  }

  /** Out of sight no picture is asked for; back again, time goes on where it was. */
  const seen = () => {
    last = 0;
    detail.forget();
  };

  resize();
  addEventListener("resize", resize);
  document.addEventListener("visibilitychange", seen);
  frame = requestAnimationFrame(draw);

  return {
    stage,
    line,
    twin,
    dawn: (change, way, from) => daybreak.turn(change, way, from),
    get dawning() {
      return daybreak.now;
    },
    resize,
    dispose() {
      if (closed) return;
      closed = true;
      cancelAnimationFrame(frame);
      removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", seen);
      for (const part of [daybreak, labels, twin, stage, line]) part.dispose();
      for (const k of ["lite", "pane", "turning"]) delete root.dataset[k];
    },
  };
}
