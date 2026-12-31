# 0086 - Lumen's three palettes stand over one token layer

Status: accepted; point 3 amended by ADR 0108 (every place wears the palette the person chose) on 2026-12-27; the trusted frame wears the palette too since ADR 0218 (2026-12-31)
Date: 2026-12-21

## Context

The prototype has one night palette (Lumen) and, for viewers in the UAE, two more for the setup: Pearl
(daylight: ivory, sea teal `#0f5a53`, bronze `#8c5f1c`) and Dune (warm night: gold `#e8c07a`, turquoise
`#7fd3c0`, Instrument Serif headings). Its sheets write sizes in px from 10.5 up and colours inline.

The desktop app sizes type with `--fs-*` tokens and holds a 12 px floor (ADR 0016); its large-text
setting raises the whole scale. Its stage sheets already pass a gate that names every colour and layer.

## Decision

1. **One token layer under `[data-lumen]`** (`apps/desktop/src/lumen/theme/tokens.css`).
   - Faces, type, the frame's measures, radii, motion and layers.
   - Every Lumen type token is built from the app's `--fs-*` scale (`calc(var(--fs-sm) + 1px)`), so the
     large-text setting reaches Lumen. None resolves under 12 px: the prototype's 10.5 to 11.5 px mono
     labels take the floor.
   - Layers are `--lm-z-*`, back to front, the atmosphere below 0 and the grain on top.
2. **Three palettes over it** (`theme/palettes.css`), chosen by `data-palette="lumen|pearl|dune"` on the
   frame.
   - A palette changes colour and type only, never layout or behaviour. Dune sets headings in Instrument
     Serif through `--lm-heading`.
   - `palettes.css` is the only Lumen sheet that names a colour, and it names them only as custom
     properties.
   - The trusted frame (`--lm-sig-*`) is set once outside every palette, so the signature sheet looks the
     same in all three. In Pearl only the dock's card for it turns light.
3. **The palette applies where the prototype applies it.** A stage owner opts in (`palette: true`); the
   setup does, so the Look chip shows only there. A project's stages keep Lumen.
4. **Four faces are bundled** with their SIL OFL 1.1 licences beside them (`lumen/fonts/`): Geist, Geist
   Mono, Instrument Serif, and Noto Kufi Arabic (Arabic range only, so it joins the sans stack without
   touching Latin). The early preview's Geist files moved here; its sheet points at them.
5. **A gate holds every sheet under `src/lumen/`** (`lumen/gates/sheets.test.ts`).
   - A reduced-motion block in each sheet; calm motion is the app's own rule (`ui/look.css`).
   - Type only through tokens, and every type token at 12 px or more on the app's scale.
   - No literal colour outside `palettes.css`; `z-index` only through `--lm-z-*`.
   - Every selector under `[data-lumen]`, every keyframe named `lm-*`.
   - Logical properties only (ADR 0087).

## Consequences

- A fourth palette is one block in `palettes.css`, and the gate keeps it from leaking a colour elsewhere.
- Lumen's labels read a step larger than the prototype's. Where that crowds a line, the responsive rules
  give way (ADR 0088), never the floor.
- The palette is a window choice read through Lumen's preferences adapter until the contract carries
  `Look.palette` (ADR 0085).
