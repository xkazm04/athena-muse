// Inspect mode (ADR 0065): the source an element carries, read off the DOM. The inspect dev server
// stamps each host element with `data-loc="apps/desktop/src/.../File.tsx:LINE:COL"`
// (scripts/inspect/source-loc.mjs); these helpers walk that chain. Pure, and tested alone.

export const ATTR = "data-loc";

/** Shared parts: a plain copy passes over them to the file that used them (Alt reaches them). */
export const SHARED = ["apps/desktop/src/ui/", "apps/desktop/src/theme/", "apps/desktop/src/lib/"];

export interface Loc {
  el: Element;
  /** `apps/desktop/src/.../File.tsx`, from the repo root. */
  path: string;
  line: number;
  /** What is copied: `path:line`, which Claude Code opens as it is. */
  ref: string;
}

/** `path:LINE:COL` as a location, or null when it is not one. */
export function parseLoc(raw: string): Omit<Loc, "el"> | null {
  const m = /^(.+):(\d+):(\d+)$/.exec(raw);
  if (!m || !m[1] || !m[2]) return null;
  return { path: m[1], line: Number(m[2]), ref: `${m[1]}:${m[2]}` };
}

export function isShared(path: string): boolean {
  return SHARED.some((p) => path.startsWith(p));
}

/** The stamped elements from `start` outwards, innermost first. */
export function chainOf(start: Element | null): Loc[] {
  const out: Loc[] = [];
  let el = start?.closest(`[${ATTR}]`) ?? null;
  while (el) {
    const parsed = parseLoc(el.getAttribute(ATTR) ?? "");
    if (parsed) out.push({ el, ...parsed });
    el = el.parentElement?.closest(`[${ATTR}]`) ?? null;
  }
  return out;
}

/** Where a plain copy lands: the first file in the chain that is not a shared part, else the innermost. */
export function callSite(chain: Loc[]): number {
  const i = chain.findIndex((c) => !isShared(c.path));
  return i === -1 ? 0 : i;
}

/** The chain with one row per `path:line`, in order. */
export function distinct(chain: Loc[]): Loc[] {
  return chain.filter((c, i) => i === 0 || c.ref !== chain[i - 1]?.ref);
}

/** An element in a few words, to say what was pointed at: `<button> "Send"`. */
export function describe(el: Element): string {
  const tag = el.tagName.toLowerCase();
  const named = el.getAttribute("aria-label") || el.getAttribute("title") || "";
  const words = (named || el.textContent || "").replace(/\s+/g, " ").trim();
  if (!words) return `<${tag}>`;
  return `<${tag}> "${words.length > 40 ? `${words.slice(0, 39)}…` : words}"`;
}

/** What a copy puts on the clipboard: `pick`'s reference, with `detail` naming the element pointed at. */
export function reference(pick: Loc, pointed: Element, detail: boolean): string {
  return detail ? `${pick.ref} ${describe(pointed)}` : pick.ref;
}
