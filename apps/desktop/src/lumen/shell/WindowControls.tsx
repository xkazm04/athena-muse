// Minimise, fill the screen, close: the window's own three controls, in the look of the page they stand on
// (ADR 0129). Every page that fills the window carries them in its top corner: the shell, the first meeting, and
// the window that waits for her. They reach the very corner, so a hand that only throws the pointer there closes it.

import { t } from "../locale/t";
import { useFrame } from "./window";
import "./window.css";

const glyph = (d: string) => (
  <svg viewBox="0 0 12 12" aria-hidden="true" focusable="false">
    <path d={d} />
  </svg>
);
const LINE = glyph("M1.5 6h9");
const WHOLE = glyph("M3.4 1.8h5.2a1.6 1.6 0 0 1 1.6 1.6v5.2a1.6 1.6 0 0 1-1.6 1.6H3.4a1.6 1.6 0 0 1-1.6-1.6V3.4a1.6 1.6 0 0 1 1.6-1.6z");
const BACK = glyph("M4.2 3.6V3a1.4 1.4 0 0 1 1.4-1.4h3.4A1.4 1.4 0 0 1 10.4 3v3.4a1.4 1.4 0 0 1-1.4 1.4h-.6M3 4.2h3.4a1.4 1.4 0 0 1 1.4 1.4V9a1.4 1.4 0 0 1-1.4 1.4H3A1.4 1.4 0 0 1 1.6 9V5.6A1.4 1.4 0 0 1 3 4.2z");
const CROSS = glyph("M2.2 2.2l7.6 7.6M9.8 2.2L2.2 9.8");

export function WindowControls() {
  const frame = useFrame((s) => s.frame);
  const maximized = useFrame((s) => s.maximized);
  if (!frame) return null;
  const whole = maximized ? t("window.restore") : t("window.maximize");
  const does = (act: () => Promise<void>) => () => void act().catch(() => undefined);
  // no tooltip of the system on the three signs everybody knows; a screen reader has their names
  return (
    <div className="lm-win" role="group" aria-label={t("window.controls")} data-apart="">
      <button type="button" aria-label={t("window.minimize")} onClick={does(frame.minimize)}>
        <i>{LINE}</i>
      </button>
      <button type="button" aria-label={whole} onClick={does(frame.toggle)}>
        <i>{maximized ? BACK : WHOLE}</i>
      </button>
      <button type="button" className="lm-win__close" aria-label={t("window.close")} onClick={does(frame.close)}>
        <i>{CROSS}</i>
      </button>
    </div>
  );
}
