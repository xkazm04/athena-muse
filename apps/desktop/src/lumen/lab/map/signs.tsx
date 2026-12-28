// The few signs over the canvas, in the app's line.

import type { Side } from "./steps";

const TURN: Readonly<Record<Side, number>> = { up: 0, right: 90, down: 180, left: 270 };
const line = (d: string, turn = 0) => (
  <svg className="lm-lm-sign" viewBox="0 0 24 24" aria-hidden="true" focusable="false" style={turn ? { transform: `rotate(${turn}deg)` } : undefined}>
    <path d={d} />
  </svg>
);
export const Chevron = ({ to }: { to: Side }) => line("M6 15l6-6 6 6", TURN[to]);
export const Cross = () => line("M6 6l12 12M18 6 6 18");
export const Back = () => line("M9 6 4 11l5 5M4 11h10a5 5 0 0 1 0 10h-3");
export const Again = () => line("M15 6l5 5-5 5M20 11H10a5 5 0 0 0 0 10h3");
export const Minus = () => line("M5 12h14");
export const Plus = () => line("M5 12h14M12 5v14");
