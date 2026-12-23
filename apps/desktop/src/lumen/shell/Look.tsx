// The Look chip on a need's and a project's head (ADR NEXT-a, docs/features/lumen.md "One look, worn per
// situation"): the page's character, who chose it and her why; the ten presets, the six axes, the hue,
// the palette it carries on this page or the person's own (ADR NEXT-n), and Athena's choice (which clears
// the person's). Each change is the person's, kept through
// POST /spaces/{id}, and worn at once: the frame reads the space's character from the store it is in.

import { useRef, useState, type CSSProperties } from "react";
import * as api from "../../lib/api";
import { CHARACTER_PRESETS, HUE_MAX, type Character, type SpaceSummary } from "../../lib/contract";
import { reasonOf, useMain } from "../../main/store";
import { t } from "../locale/t";
import { useNeeds } from "../needs/store";
import { AXES, AXIS_VALUES, AXIS_WORDS, PRESET_WORDS, PRESETS, VALUE_WORDS, fromPreset, tuned, withPalette, type Axis } from "../theme/character";
import { PALETTE_INFO, PALETTES } from "../theme/palette";
import { Icon, useKeepFocus } from "./parts";
import { closePop, togglePop, usePop } from "./state";
import "./look.css";

/** The core look's axes, as the chip shows them while no character is chosen. */
const CORE: Record<Axis, string> = { warmth: "neutral", voice: "sans", density: "even", shape: "even", material: "glass", tempo: "even" };

/** Puts a space's character in whichever store holds it (the projects', or the needs'), so the frame wears it. */
function put(id: string, character: Character | null): void {
  const set = (s: SpaceSummary): SpaceSummary => {
    const next = { ...s };
    if (character) next.character = character;
    else delete next.character;
    return next;
  };
  const main = useMain.getState();
  if (main.spaces.some((s) => s.id === id)) useMain.setState({ spaces: main.spaces.map((s) => (s.id === id ? set(s) : s)) });
  const needs = useNeeds.getState();
  if (needs.needs.some((s) => s.id === id)) useNeeds.setState({ needs: needs.needs.map((s) => (s.id === id ? set(s) : s)) });
}

/** A preset's small picture: its hue, its material and its shape, and its voice in two letters. */
function Swatch({ character }: { character: Pick<Character, "hue" | "material" | "shape" | "voice"> }) {
  return (
    <i
      className="lm-look__sw"
      data-hue=""
      data-material={character.material}
      data-shape={character.shape}
      data-voice={character.voice}
      style={{ "--lm-hue": character.hue } as CSSProperties}
      aria-hidden="true"
    >
      {t("character.sample")}
    </i>
  );
}

export function LookChip({ space }: { space: SpaceSummary }) {
  const open = usePop((s) => s.open === "character");
  const character = space.character;
  const name = character ? t(PRESET_WORDS[character.preset]) : t("character.core");
  const [problem, setProblem] = useState("");
  const pop = useRef<HTMLDivElement>(null);
  useKeepFocus(pop, open);
  // the last change sent: an earlier answer arriving after it is not worn
  const sent = useRef(0);

  const choose = async (next: Character | null, before: Character | null = space.character ?? null) => {
    const n = ++sent.current;
    setProblem("");
    put(space.id, next);
    try {
      const saved = await api.updateSpace(space.id, { character: next });
      if (n === sent.current) put(space.id, saved.character ?? null);
    } catch (e) {
      if (n !== sent.current) return;
      put(space.id, before);
      setProblem(reasonOf(e, t("character.problem")));
    }
  };

  // the hue moves the page while it is dragged, and is kept when it is let go
  const dragged = useRef<Character | null>(null);
  const shownHue = character?.hue ?? space.hue;
  const commitHue = () => {
    const from = dragged.current;
    dragged.current = null;
    if (from && character && character.hue !== from.hue) void choose(tuned(character, { hue: character.hue }), from);
  };

  const who = character ? (character.by === "athena" ? t("character.by.athena", { name }) : t("character.by.person")) : t("character.by.none");

  return (
    <span className="lm-popwrap lm-look">
      <button
        type="button"
        className="lm-chip lm-chip--look-page"
        aria-expanded={open}
        aria-label={t("character.chip.label", { name })}
        title={t("character.chip.title")}
        onClick={() => togglePop("character")}
      >
        <Swatch character={character ?? { hue: space.hue, material: "glass", shape: "even", voice: "sans" }} />
        <span>{t("character.chip")}</span>
        <b>{name}</b>
      </button>
      {open ? (
        <div ref={pop} className="lm-pop lm-look__pop" role="dialog" aria-label={t("character.head")} data-lm-pop="character" tabIndex={-1}>
          <div className="lm-pop__head">
            <h4>{t("character.head")}</h4>
            <button type="button" className="lm-x" aria-label={t("pop.close")} onClick={closePop}>
              {Icon.x}
            </button>
          </div>
          <p className="lm-look__who">{who}</p>
          {character?.by === "athena" && character.why ? (
            <p className="lm-look__why" dir="auto">
              {character.why}
            </p>
          ) : null}
          {problem ? (
            <p className="lm-look__problem" role="alert">
              {problem}
            </p>
          ) : null}

          <p className="lm-look__label">{t("character.presets")}</p>
          <div className="lm-look__presets" role="group" aria-label={t("character.presets")}>
            {PRESETS.map((p) => {
              const def = CHARACTER_PRESETS[p];
              return (
                <button key={p} type="button" className="lm-look__preset" aria-pressed={character?.preset === p} onClick={() => void choose(fromPreset(p))}>
                  <Swatch character={{ ...def.axes, hue: def.hue }} />
                  <span>{t(PRESET_WORDS[p])}</span>
                </button>
              );
            })}
          </div>

          <p className="lm-look__label">{t("character.axes")}</p>
          <div className="lm-look__axes">
            {AXES.map((axis) => (
              <div key={axis} className="lm-look__axis" role="group" aria-label={t(AXIS_WORDS[axis])}>
                <span className="lm-look__axisname">{t(AXIS_WORDS[axis])}</span>
                <span className="lm-seg">
                  {AXIS_VALUES[axis].map((v) => (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={(character ? character[axis] : CORE[axis]) === v}
                      disabled={!character}
                      onClick={() => character && character[axis] !== v && void choose(tuned(character, { [axis]: v }))}
                    >
                      {t(VALUE_WORDS[v])}
                    </button>
                  ))}
                </span>
              </div>
            ))}
            <label className="lm-look__axis lm-look__hue">
              <span className="lm-look__axisname">{t("character.hue")}</span>
              <input
                type="range"
                min={0}
                max={HUE_MAX}
                value={shownHue}
                disabled={!character}
                aria-valuetext={t("character.hue.value", { n: shownHue })}
                style={{ "--lm-hue": shownHue } as CSSProperties}
                data-hue=""
                onChange={(e) => {
                  if (!character) return;
                  dragged.current ??= character;
                  put(space.id, { ...character, hue: Number(e.target.value) });
                }}
                onPointerUp={commitHue}
                onKeyUp={commitHue}
                onBlur={commitHue}
              />
            </label>
          </div>

          <div className="lm-look__axis" role="group" aria-label={t("overview.palette")}>
            <span className="lm-look__axisname">{t("overview.palette")}</span>
            <span className="lm-seg">
              <button type="button" aria-pressed={!character?.palette} disabled={!character} onClick={() => character?.palette && void choose(withPalette(character, null))}>
                {t("overview.palette.usual")}
              </button>
              {PALETTES.map((p) => (
                <button key={p} type="button" aria-pressed={character?.palette === p} disabled={!character} onClick={() => character && character.palette !== p && void choose(withPalette(character, p))}>
                  {t(PALETTE_INFO[p].name)}
                </button>
              ))}
            </span>
          </div>
          <p className="lm-look__who">{character?.palette ? t("overview.palette.page", { name: t(PALETTE_INFO[character.palette].name) }) : t("overview.palette.own")}</p>

          <button type="button" className="lm-opt lm-look__athena" disabled={!character || character.by === "athena"} onClick={() => void choose(null)}>
            <b>{t("character.athena")}</b>
            <small>{t("character.athena.sub")}</small>
          </button>
        </div>
      ) : null}
    </span>
  );
}
