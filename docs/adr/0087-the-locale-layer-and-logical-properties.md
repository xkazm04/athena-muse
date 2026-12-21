# 0087 - Lumen's words go through one locale layer, and its sheets use logical properties only

Status: accepted
Date: 2026-12-21

## Context

The owner chose to build Arabic beyond the setup: the whole of Lumen, not one screen of it, must be able
to read in Arabic and lay out right to left. The prototype's words are typed into its markup, and its
sheet places things with `left`, `right`, `margin-left` and `text-align: left`. Translating it screen by
screen would leave English behind in every corner, and mirroring it rule by rule would never finish.

The prototype also sets numbers in Western digits in Arabic text (DESIGN.md), and Arabic plurals have
six forms where English has two.

## Decision

1. **Every word Lumen shows goes through `t(key, vars)`** (`apps/desktop/src/lumen/locale/t.ts`).
   - English (`en.ts`) is the catalog every key must have; its keys are the `MessageKey` type, so a
     missing key fails the typecheck.
   - Another locale may leave a key out and reads the English until it is translated.
   - A plural entry has a form per CLDR category and reads its count from `n`, chosen with
     `Intl.PluralRules` for the locale.
   - `{name}` slots are filled; numbers are formatted for the locale with Western digits in Arabic
     (`ar-u-nu-latn`).
2. **The locale sets `lang` and `dir` on the root** (`applyLocale`), so the whole window, Lumen and the
   older pages alike, follows. The locale is one of the person's choices read through Lumen's
   preferences adapter (ADR 0085) until the contract carries it.
3. **Lumen's sheets use logical properties only.** `inset-inline-start`, `margin-inline`,
   `padding-block`, `inline-size`, `border-inline-start`, `text-align: start`. A four-sided shorthand
   must mirror (`margin: 0 8px 0 16px` does not). What JavaScript places by measured coordinates (the
   lens, the floating reply and its tail) is placed physically, inline, from the same measurements; its
   placement mirrors its own candidates under a right-to-left locale. Chevrons are glyphs that mirror
   themselves.
4. **Two gates hold this.**
   - `lumen/gates/sheets.test.ts` fails on a physical property, an unmirrored shorthand, or
     `text-align`/`float` left or right in any sheet under `src/lumen/`.
   - `lumen/gates/literals.test.ts` reads every `.tsx` under `src/lumen/` with the TypeScript parser and
     fails on English typed into JSX: text between tags, a string in a shown attribute (`title`,
     `aria-label`, `placeholder`, `alt`, `label`), or a string or template with words in braces.

## Consequences

- A second language is a catalog file, and a key is translated once wherever it appears.
- The Arabic catalog is empty today: under `ar` the frame mirrors whole but reads English, and English
  punctuation then sits at the start of a line. The locale track fills the catalog.
- Data is not copy: a project's name, a record, her reply and a palette's Arabic name are shown as they
  are, and the gate does not touch them.
- The older pages are not held to this; they are retired or ported one by one.
