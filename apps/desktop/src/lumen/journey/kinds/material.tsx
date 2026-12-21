// What the registered kinds share: reading a question's material, an item's picture (only an image the
// window already holds, never a fetch), and the hover that previews a value and then restores the
// selection in progress.

import type { KindMaterial, MaterialItem, Question } from "../../../lib/contract";

/** The material's `extra`, typed by the reader. */
export function extraOf<T>(q: Question): Partial<T> {
  return (q.material?.extra ?? {}) as Partial<T>;
}

export const itemsOf = (q: Question): MaterialItem[] => q.material?.items ?? [];

/** An item's picture: a data or blob URL the window already holds; anything else stays a typographic card. */
export function pictureOf(item: MaterialItem | undefined): string | null {
  const f = item?.file;
  return f && /^(data:image\/|blob:)/.test(f) ? f : null;
}

/** Same values, in any order. */
export const sameSet = (a: readonly string[] | undefined, b: readonly string[] | undefined) =>
  !!a && !!b && a.length === b.length && [...a].sort().join("\u0000") === [...b].sort().join("\u0000");

/** Hover and focus preview `on`; leaving restores `back` (the selection in progress), else clears. */
export function hoverProps(on: () => void, back: () => void) {
  return { onMouseEnter: on, onFocus: on, onMouseLeave: back, onBlur: back };
}

/** A candidate's face when there is no picture: its key and a drawn silhouette, no words in the drawing. */
export function Plate({ item, keyText }: { item: MaterialItem; keyText?: string }) {
  return (
    <span className="jr-plate" aria-hidden="true">
      <svg viewBox="0 0 80 100" focusable="false">
        <path className="jr-plate__sky" d="M0 0H80V100H0Z" />
        <path className="jr-plate__fig" d="M40 18c-7 0-12 6-12 13s5 13 12 13 12-6 12-13-5-13-12-13Zm-24 72c2-17 11-28 24-28s22 11 24 28Z" />
        <path className="jr-plate__crown" d="M28 20l4-10 8 7 8-7 4 10" />
        <circle className="jr-plate__eye" cx="44" cy="30" r="2.2" />
      </svg>
      <b>{keyText ?? item.label.slice(0, 1)}</b>
    </span>
  );
}

/** A material item's picture, or its plate. */
export function Face({ item, keyText }: { item: MaterialItem; keyText?: string }) {
  const src = pictureOf(item);
  return src ? <img className="jr-face" src={src} alt={item.label} draggable={false} /> : <Plate item={item} keyText={keyText} />;
}

export type { KindMaterial };
