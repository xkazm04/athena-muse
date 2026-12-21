// Small pieces the build-up's components share: a tile's drawing, the lock that marks what waits for a
// signature, a source's mark, the reflow that animates parts into their new places, parts on their way
// out, and a kind's keys.

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { PartGlyph, PartSourceKind } from "../../lib/contract";
import { t } from "../locale/t";
import { Icon } from "../shell/parts";
import { glyphMarkup } from "./glyphs";
import { setKindKeys, type KindKeys } from "./registry";
import type { ShownPart } from "./rules";

/** A tile's drawing; `question` for a guess. The markup is the static library, never data. */
export function Glyph({ name }: { name: PartGlyph | undefined }) {
  return <svg className="jr-g" viewBox="0 0 120 64" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: glyphMarkup(name) }} />;
}

/** What waits for the person's signature. */
export function Lock({ title }: { title?: string }) {
  return (
    <span className="jr-lock" role="img" aria-label={title ?? t("journey.lock")} title={title ?? t("journey.lock")}>
      {Icon.lock}
    </span>
  );
}

const SOURCE_MARK: Record<PartSourceKind, string> = { file: "▤", app: "◫", web: "◎", you: "◍", mail: "✉", device: "▣" };

export function SourceMark({ kind }: { kind: PartSourceKind | undefined }) {
  return (
    <i className="jr-sm" aria-hidden="true">
      {SOURCE_MARK[kind ?? "web"] ?? "◎"}
    </i>
  );
}

/** A part id inside a quoted attribute selector, `[data-part="…"]`. */
export const attr = (id: string) => id.replace(/["\\]/g, "\\$&");

/** A part's words for its tooltip: its label, and its detail after a dot. */
export const partTitle = (p: { label: string; detail?: string }) => (p.detail ? `${p.label} · ${p.detail}` : p.label);

/**
 * The reflow: after each render, every `[data-part]` inside `ref` that moved or resized plays back from
 * where it stood (FLIP), so tiles slide into their new places as parts come, go and change size. Calm or
 * reduced motion lands at once.
 */
export function useReflow(ref: RefObject<HTMLElement>, stilled: boolean): void {
  const before = useRef(new Map<string, DOMRect>());
  useLayoutEffect(() => {
    const host = ref.current;
    if (!host) return;
    const next = new Map<string, DOMRect>();
    for (const el of host.querySelectorAll<HTMLElement>("[data-part]:not([data-gone])")) {
      const id = el.dataset.part!;
      const r = el.getBoundingClientRect();
      next.set(id, r);
      const f = before.current.get(id);
      if (!f || stilled || typeof el.animate !== "function" || !r.width || !r.height) continue;
      const moved = Math.abs(f.left - r.left) + Math.abs(f.top - r.top) + Math.abs(f.width - r.width) + Math.abs(f.height - r.height);
      if (moved < 2) continue;
      el.animate(
        [
          { transformOrigin: "0 0", transform: `translate(${f.left - r.left}px, ${f.top - r.top}px) scale(${f.width / r.width}, ${f.height / r.height})` },
          { transformOrigin: "0 0", transform: "none" },
        ],
        { duration: 560, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
      );
    }
    before.current = next;
  });
}

const GONE_MS = 520;

/**
 * Parts that just left the served blueprint stay a moment, faded in place (`gone`), so a drop reads as a
 * drop; then the others close the gap with the reflow. Not while previewing: a preview marks drops itself.
 */
export function useLeaving(parts: ShownPart[], preview: boolean, stilled: boolean): (ShownPart & { gone?: boolean })[] {
  const last = useRef<ShownPart[]>(parts);
  const [leaving, setLeaving] = useState<{ part: ShownPart; at: number }[]>([]);
  useEffect(() => {
    if (preview) return;
    const now = new Set(parts.map((p) => p.id));
    const out = last.current.flatMap((p, at) => (now.has(p.id) || p.pv ? [] : [{ part: p, at }]));
    last.current = parts;
    if (!out.length || stilled) return;
    setLeaving(out);
    const id = setTimeout(() => setLeaving([]), GONE_MS);
    return () => clearTimeout(id);
  }, [parts, preview, stilled]);
  if (!leaving.length || preview) return parts;
  const list: (ShownPart & { gone?: boolean })[] = [...parts];
  for (const { part, at } of leaving) if (!list.some((p) => p.id === part.id)) list.splice(Math.min(at, list.length), 0, { ...part, gone: true });
  return list;
}

/** A kind's keys while it is on the card. */
export function useKindKeys(fn: KindKeys | null): void {
  const ref = useRef(fn);
  ref.current = fn;
  const on = fn !== null;
  useEffect(() => {
    if (!on) return;
    setKindKeys((e) => ref.current?.(e) ?? false);
    return () => setKindKeys(null);
  }, [on]);
}
