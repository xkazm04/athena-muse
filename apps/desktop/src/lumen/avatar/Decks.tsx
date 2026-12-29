// What hangs from the line on her page (ADR 0128), one question at a time: her forms, the four lights, and the
// person's own colour, for which the line itself is the wheel.

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { HUE_MAX } from "../../lib/contract";
import { useEveryone } from "../athenas/known";
import { t } from "../locale/t";
import { lightAt, SKY } from "../meeting/lights";
import { Mark } from "../meeting/page/marks";
import { nth } from "../meeting/page/part";
import { useBent } from "../meeting/page/Row";
import { Seats } from "../meeting/Seats";
import type { AthenaForm, Light } from "../meeting/types";
import { useMakeSeat } from "../making/seat";
import type { RowAt } from "../meeting/seats/hung";
import type { Accent } from "../prefs";
import type { Palette } from "../theme/palette";
import type { Her } from "./her";
import { Hues } from "./Hues";
import { follow, lookAway } from "./tried";
import { hueName, hueOf, ownName } from "./wheel";

interface Around {
  her: Her | null;
  light: Light;
  hang: RowAt;
}

export function FormDeck({ her, light, hang, form, calls, calm, onChoose }: Around & { form: AthenaForm; calls: AthenaForm | null; calm: boolean; onChoose(form: AthenaForm): void }) {
  const onHang = useBent(her?.scene ?? null);
  const forms = useEveryone();
  const more = useMakeSeat();
  const step = (by: 1 | -1) => {
    const at = Math.max(0, forms.findIndex((f) => f.id === (calls ?? form)));
    onChoose(forms[(at + by + forms.length) % forms.length]!.id);
  };
  return (
    <div className="lm-mt-deck" data-deck="seats" data-hang={hang}>
      <Seats
        forms={forms}
        light={light}
        chosen={form}
        tried={calls}
        at={hang}
        calm={calm}
        label={t("meet.form.group")}
        use={t("avatar.form.here")}
        more={more}
        onNear={(id) => her?.near(id)}
        onTry={onChoose}
        onStep={step}
        onHang={onHang}
      />
    </div>
  );
}

export type LightPick = Light | "clock";
const LIGHTS: readonly LightPick[] = [...SKY, "clock"];

export function LightDeck({ her, hang, picked, onChoose }: Pick<Around, "her" | "hang"> & { picked: LightPick; onChoose(pick: LightPick, x: number): void }) {
  const cards = useRef<HTMLDivElement>(null);
  /** A hand or the keyboard is on it: she is made ready for the light it stands for. */
  const near = (id: LightPick) => her?.nearLight(id === "clock" ? lightAt(new Date()) : id);
  const away = () => her?.nearLight(null);
  const step = (e: KeyboardEvent) => {
    const mirrored = getComputedStyle(e.currentTarget).direction === "rtl";
    const by = e.key === "ArrowDown" || e.key === (mirrored ? "ArrowLeft" : "ArrowRight") ? 1 : e.key === "ArrowUp" || e.key === (mirrored ? "ArrowRight" : "ArrowLeft") ? -1 : 0;
    if (!by || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const all = [...cards.current!.children] as HTMLElement[];
    all[(all.indexOf(document.activeElement as HTMLElement) + by + all.length) % all.length]?.focus();
  };
  return (
    <div ref={cards} className="lm-mt-deck" data-deck="cards" data-hang={hang} data-stirred="" role="radiogroup" aria-label={t("avatar.step.light")} onKeyDown={step}>
      {LIGHTS.map((id, i) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={id === picked}
          tabIndex={id === picked ? 0 : -1}
          className="lm-mt-card"
          style={nth(i)}
          data-card={id}
          data-took={id === picked ? "" : undefined}
          onPointerEnter={() => near(id)}
          onPointerLeave={away}
          onFocus={() => near(id)}
          onBlur={away}
          onClick={(e) => {
            const { left, width } = e.currentTarget.getBoundingClientRect();
            onChoose(id, left + width / 2);
          }}
        >
          <span className="lm-mt-card__mark" data-kind="mark">
            <Mark id={id === "clock" ? "sun" : id} />
          </span>
          <span className="lm-mt-card__title">{t(id === "clock" ? "meet.light.clock" : `meet.light.${id}`)}</span>
          <span className="lm-mt-card__sub">{t(id === "clock" ? "meet.light.sun.sub" : `meet.light.${id}.sub`)}</span>
        </button>
      ))}
    </div>
  );
}

const WHO = ["you", "her", "light"] as const;

interface OnTheLine {
  her: Her | null;
  accent: Accent;
  form: AthenaForm;
  palette: Palette;
  onChoose(accent: Accent): void;
}

/** The line itself, with the bead on it. While the bead moves only this is drawn again. */
function Wheel({ her, accent, form, palette, onChoose }: OnTheLine) {
  /** Where the hand has the bead right now; null while nobody holds it. */
  const [held, setHeld] = useState<number | null>(null);
  const hue = held ?? hueOf(accent, palette, form);
  const own = held === null && accent === "own";

  useEffect(() => lookAway, []);

  const slide = (to: number) => {
    setHeld(to);
    follow(to);
  };
  /** It is let go: from here on it is theirs. */
  const keep = (at: HTMLInputElement) => {
    if (held === null) return;
    setHeld(null);
    lookAway();
    onChoose(held);
    const { left, width } = at.getBoundingClientRect();
    her?.scene?.line.hit(left + (held / HUE_MAX) * width, 10, 30);
  };

  return (
    <div className="lm-av-wheel" data-own={own ? "" : undefined} style={{ "--lm-hue-at": hue } as CSSProperties}>
      <i className="lm-av-wheel__glow" aria-hidden="true" />
      <input
        type="range"
        min={0}
        max={HUE_MAX}
        value={hue}
        aria-label={t("avatar.wheel")}
        aria-valuetext={t(own ? ownName(form) : hueName(hue))}
        onChange={(e) => slide(Number(e.target.value))}
        onPointerUp={(e) => keep(e.currentTarget)}
        onKeyUp={(e) => keep(e.currentTarget)}
        onBlur={(e) => keep(e.currentTarget)}
      />
    </div>
  );
}

/** The line is the wheel: a bead slides along it, the hues that have a name hang from it, and under them stands what
 *  the colour is for. The app around it wears each one while the bead moves. */
export function ColourDeck({ her, hang, accent, form, palette, onChoose }: OnTheLine & Pick<Around, "hang">) {
  return (
    <div className="lm-mt-deck" data-deck="wheel" data-hang={hang}>
      <Wheel her={her} accent={accent} form={form} palette={palette} onChoose={onChoose} />
      <Hues accent={accent} form={form} label={t("avatar.hues")} along onChoose={onChoose} />
      <div className="lm-av-for">
        <div className="lm-av-sample" aria-hidden="true">
          <span className="lm-kicker">
            <b>{t("brand.name")}</b>
            <span>{t("avatar.sample.place")}</span>
          </span>
          <p>{t("avatar.sample.words")}</p>
          <span className="lm-av-sample__row">
            <span className="lm-btn" data-primary="">
              {t("avatar.sample.go")}
            </span>
            <span className="lm-btn">{t("avatar.sample.later")}</span>
          </span>
        </div>
        <dl className="lm-av-who">
          {WHO.map((who) => (
            <div key={who} data-who={who}>
              <dt>{t(`avatar.who.${who}`)}</dt>
              <dd>{t(`avatar.who.${who}.sub`)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
