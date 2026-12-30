// The answers to a question about looks, as pictures one can see: side by side over the canvas, each with its
// name and its sentence under it, none of them cropped. A picture is an answer, as its option in the panel is,
// and pointing at one marks the other. The page opens by itself once there is a picture (LabStage.tsx).

import { useLayoutEffect, useRef, type MouseEvent } from "react";
import type { Lab, LabAsk, LabOption } from "../../lib/contract";
import { t } from "../locale/t";
import type { Room } from "./room";
import { drawing, pictured } from "./model";
import { Page, type PageStep } from "./Page";
import { usePicture, type PictureLoader } from "./Picture";

/** Its letters are its own to choose, for they and the pictures share the height. */
const STEPS: readonly PageStep[] = [{ k: 1, said: "all" }];
/** The letters it tries under the pictures, in multiples of the smallest. */
const LETTERS = [1.4, 1.3, 1.2, 1.1, 1];
/** Another row is worth it where the pictures get this much wider: side by side they are compared at a glance. */
const ROW_WORTH = 1.25;
/** A picture's shape before it is there. */
const SHAPE = 16 / 9;

export interface LooksPageProps {
  lab: Lab;
  ask: LabAsk;
  room: Room | null;
  turn: string;
  /** The panel that asks the question is small: then the page says it. */
  asks: boolean;
  /** It opened by itself: the keyboard stays where the person has it. */
  calm: boolean;
  over: string | null;
  onOver: (option: string | null, focused?: boolean) => void;
  onPick?: (e: MouseEvent, option: LabOption) => void;
  /** The option on its way as the answer, and whether anything is: then nothing else is taken. */
  picked: string | null;
  waits: boolean;
  onOut: () => void;
  picture: PictureLoader;
}

export function LooksPage({ lab, ask, room, turn, asks, calm, over, onOver, onPick, picked, waits, onOut, picture }: LooksPageProps) {
  const all = pictured(ask);
  const ref = useRef<HTMLDivElement>(null);
  const says = `${ask.id}:${turn}:${asks}:${room?.width}x${room?.height}:${all.map((o) => o.picture?.src ?? "").join()}`;
  useLayoutEffect(() => {
    const el = ref.current;
    if (el) return arrange(el);
  }, [says]);
  return (
    <Page label={t("lab.looks.page")} kind="looks" steps={STEPS} room={room} says={says} out={t("lab.out")} onOut={onOut} calm={calm} acts={asks ? <p className="lm-lab-looks__ask" dir="auto">{ask.ask}</p> : null}>
      <div ref={ref} className="lm-lab-looks" role="group" aria-label={ask.ask} onLoad={() => ref.current && arrange(ref.current)}>
        {all.map((o) => (
          <Look key={o.id} option={o} wait={drawing(lab, o)} over={over === o.id} onOver={onOver} onPick={onPick} picked={picked === o.id} waits={waits} picture={picture} />
        ))}
      </div>
    </Page>
  );
}

function Look({ option, wait, over, onOver, onPick, picked, waits, picture }: { option: LabOption; wait: boolean; over: boolean; onOver: LooksPageProps["onOver"]; onPick: LooksPageProps["onPick"]; picked: boolean; waits: boolean; picture: PictureLoader }) {
  const src = usePicture(option.picture, picture);
  const point = () => onOver(option.id);
  const leave = () => onOver(null);
  return (
    <button
      type="button"
      className="lm-lab-look"
      data-over={over ? "" : undefined}
      aria-pressed={picked || undefined}
      aria-disabled={waits ? true : undefined}
      onClick={(e) => onPick?.(e, option)}
      onPointerEnter={point}
      onPointerLeave={leave}
      onFocus={point}
      onBlur={leave}
    >
      <span className="lm-lab-look__place">{src ? <img src={src} alt={option.picture!.alt} decoding="async" /> : <span>{option.picture ? (src === null ? "" : t("lab.looks.unread")) : t(wait ? "lab.picture.wait" : "lab.looks.none")}</span>}</span>
      <span className="lm-lab-look__name">
        <b dir="auto">{option.label}</b>
        {option.picture?.origin === "generated" ? <small className="lm-lab-tag">{t("decision.picture.generated")}</small> : null}
      </span>
      <span className="lm-lab-look__says" dir="auto">
        {option.says}
      </span>
    </button>
  );
}

/** Sets the pictures as large as the page allows: how many stand beside each other, and the letters under them,
 *  the largest that take no room from the pictures. */
function arrange(el: HTMLElement): void {
  const box = el.parentElement;
  const looks = [...el.children] as HTMLElement[];
  if (!box || !looks.length || !box.clientHeight) return;
  // one place for all of them, in the shape of the highest, so the names stand on one line
  const shape = Math.min(...looks.map((l) => l.querySelector("img")).map((i) => (i?.naturalHeight ? i.naturalWidth / i.naturalHeight : SHAPE)));
  el.style.setProperty("--lm-look-shape", String(shape));
  const style = getComputedStyle(el);
  const [gapX, gapY] = [parseFloat(style.columnGap) || 0, parseFloat(style.rowGap) || 0];
  const set = (across: number, k: number, wide: number) => {
    el.style.setProperty("--lm-look-across", String(across));
    el.style.setProperty("--lm-look-k", String(k));
    el.style.setProperty("--lm-look-wide", `${Math.floor(wide)}px`);
  };
  let best: { across: number; k: number; wide: number } | null = null;
  for (let across = looks.length; across >= 1; across--) {
    const cell = (el.clientWidth - gapX * (across - 1)) / across;
    for (const k of LETTERS) {
      set(across, k, cell);
      // what stands under the pictures, row by row
      let under = 0;
      let rows = 0;
      for (let i = 0; i < looks.length; i += across, rows++) under += Math.max(...looks.slice(i, i + across).map((l) => l.offsetHeight - l.querySelector<HTMLElement>(".lm-lab-look__place")!.offsetHeight));
      const high = (box.clientHeight - under - gapY * (rows - 1)) / rows;
      const wide = Math.min(cell, high * shape);
      if (wide > (best ? best.wide * (across < best.across ? ROW_WORTH : 1.01) : 0)) best = { across, k, wide };
    }
  }
  if (best) set(best.across, best.k, best.wide);
}
