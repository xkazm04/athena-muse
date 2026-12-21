// The setup's marks: brands where a brand is meant (the providers on the engine matrix and its part, the
// accounts a twin learns from), and plain line glyphs for everything else. The brand paths are the
// monochrome 24 × 24 marks the prototype's brands.js copied from the desktop icon set; each colour is a
// token (palettes.css), lightened where the original would vanish on a dark stage. WhatsApp has no mark
// there yet, so it keeps a plain chat glyph.

import type { ReactNode } from "react";

export type BrandId = "anthropic" | "openai" | "slack" | "gmail" | "outlook";

const BRAND_PATHS: Record<BrandId, { title: string; d: string }> = {
  anthropic: {
    title: "Anthropic",
    d: "M17.3041 3.541h-3.6718l6.696 16.918H24Zm-10.6082 0L0 20.459h3.7442l1.3693-3.5527h7.0052l1.3693 3.5528h3.7442L10.5363 3.5409Zm-.3712 10.2232 2.2914-5.9456 2.2914 5.9456Z",
  },
  openai: {
    title: "OpenAI",
    d: "M22.282 9.821a6 6 0 0 0-.516-4.91a6.05 6.05 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a6 6 0 0 0-3.998 2.9a6.05 6.05 0 0 0 .743 7.097a5.98 5.98 0 0 0 .51 4.911a6.05 6.05 0 0 0 6.515 2.9A6 6 0 0 0 13.26 24a6.06 6.06 0 0 0 5.772-4.206a6 6 0 0 0 3.997-2.9a6.06 6.06 0 0 0-.747-7.073M13.26 22.43a4.48 4.48 0 0 1-2.876-1.04l.141-.081l4.779-2.758a.8.8 0 0 0 .392-.681v-6.737l2.02 1.168a.07.07 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494M3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085l4.783 2.759a.77.77 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646M2.34 7.896a4.5 4.5 0 0 1 2.366-1.973V11.6a.77.77 0 0 0 .388.677l5.815 3.354l-2.02 1.168a.08.08 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872zm16.597 3.855l-5.833-3.387L15.119 7.2a.08.08 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.407-.667m2.01-3.023l-.141-.085l-4.774-2.782a.78.78 0 0 0-.785 0L9.409 9.23V6.897a.07.07 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66zm-12.64 4.135l-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.375-3.453l-.142.08L8.704 5.46a.8.8 0 0 0-.393.681zm1.097-2.365l2.602-1.5l2.607 1.5v2.999l-2.597 1.5l-2.607-1.5Z",
  },
  slack: {
    title: "Slack",
    d: "M5.042 15.165a2.528 2.528 0 0 1-2.52 2.523A2.528 2.528 0 0 1 0 15.165a2.527 2.527 0 0 1 2.522-2.52h2.52v2.52zM6.313 15.165a2.527 2.527 0 0 1 2.521-2.52 2.527 2.527 0 0 1 2.521 2.52v6.313A2.528 2.528 0 0 1 8.834 24a2.528 2.528 0 0 1-2.521-2.522v-6.313zM8.834 5.042a2.528 2.528 0 0 1-2.521-2.52A2.528 2.528 0 0 1 8.834 0a2.528 2.528 0 0 1 2.521 2.522v2.52H8.834zM8.834 6.313a2.528 2.528 0 0 1 2.521 2.521 2.528 2.528 0 0 1-2.521 2.521H2.522A2.528 2.528 0 0 1 0 8.834a2.528 2.528 0 0 1 2.522-2.521h6.312zM18.956 8.834a2.528 2.528 0 0 1 2.522-2.521A2.528 2.528 0 0 1 24 8.834a2.528 2.528 0 0 1-2.522 2.521h-2.522V8.834zM17.688 8.834a2.528 2.528 0 0 1-2.523 2.521 2.527 2.527 0 0 1-2.52-2.521V2.522A2.527 2.527 0 0 1 15.165 0a2.528 2.528 0 0 1 2.523 2.522v6.312zM15.165 18.956a2.528 2.528 0 0 1 2.523 2.522A2.528 2.528 0 0 1 15.165 24a2.527 2.527 0 0 1-2.52-2.522v-2.522h2.52zM15.165 17.688a2.527 2.527 0 0 1-2.52-2.523 2.526 2.526 0 0 1 2.52-2.52h6.313A2.527 2.527 0 0 1 24 15.165a2.528 2.528 0 0 1-2.522 2.523h-6.313z",
  },
  gmail: {
    title: "Gmail",
    d: "M24 5.457v13.909c0 .904-.732 1.636-1.636 1.636h-3.819V11.73L12 16.64l-6.545-4.91v9.273H1.636A1.636 1.636 0 0 1 0 19.366V5.457c0-2.023 2.309-3.178 3.927-1.964L5.455 4.64 12 9.548l6.545-4.91 1.528-1.145C21.69 2.28 24 3.434 24 5.457z",
  },
  outlook: {
    title: "Outlook",
    d: "M24 7.387v10.478c0 .23-.08.424-.238.576-.158.154-.352.23-.58.23h-8.547v-6.959l1.6 1.229c.102.086.227.129.375.129s.273-.043.375-.13L24 7.387zm-9.365-2.059h8.547c.203 0 .39.063.563.191.171.127.27.281.293.461l-7.203 5.602-2.2-1.69V5.328zM13.5 3.258v17.484a.733.733 0 01-.093.37.728.728 0 01-.281.282L1.59 23.926a.56.56 0 01-.281.074.725.725 0 01-.457-.164A.497.497 0 01.66 23.5V5.754c0-.164.047-.312.14-.445a.73.73 0 01.376-.281L13.08 3.04a.471.471 0 01.187-.04c.188 0 .344.086.234.258zm-6.668 5.91c-.554-.02-1.063.12-1.527.42-.465.299-.825.715-1.082 1.246-.256.531-.384 1.12-.384 1.77 0 .618.119 1.186.356 1.703.238.52.58.926 1.028 1.223.448.297.953.445 1.512.445.574 0 1.086-.137 1.535-.41.449-.274.798-.672 1.047-1.191s.375-1.106.375-1.758c0-.633-.12-1.21-.36-1.727a2.876 2.876 0 00-1.02-1.237c-.44-.305-.943-.465-1.508-.484h.028zm.024 1.195c.355 0 .648.168.879.504.23.336.344.836.344 1.5 0 .64-.117 1.14-.352 1.5-.234.36-.527.54-.878.54-.364 0-.66-.176-.888-.527-.228-.352-.342-.832-.342-1.441 0-.66.113-1.172.34-1.536.225-.363.521-.543.89-.543l.007.003z",
  },
};

/** A provider's or an account's mark; its name is its tooltip and its accessible name stays with the words beside it. */
export function Brand({ id }: { id: BrandId }) {
  const b = BRAND_PATHS[id];
  return (
    <span className="lm-su-brand" data-brand={id} title={b.title}>
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path fill="currentColor" d={b.d} />
      </svg>
    </span>
  );
}

export const isBrand = (v: string): v is BrandId => v in BRAND_PATHS;

const line = (d: ReactNode) => (
  <svg className="lm-su-ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    {d}
  </svg>
);

/** Line glyphs for the parts and options (the prototype's IC set). */
export const Glyph = {
  you: line(
    <>
      <circle cx="12" cy="8.5" r="3.6" />
      <path d="M4.5 20c0-4 3.4-6.6 7.5-6.6s7.5 2.6 7.5 6.6" />
    </>,
  ),
  cloud: line(<path d="M7 18h10.5a4 4 0 0 0 .4-7.98A6 6 0 0 0 6.3 8.6 4.7 4.7 0 0 0 7 18Z" />),
  key: line(
    <>
      <circle cx="8" cy="15" r="4" />
      <path d="m11 12 8.5-8.5M16.5 6.5 19 9M14.5 8.5l2 2" />
    </>,
  ),
  vault: line(
    <>
      <rect x="4" y="5" width="16" height="14" rx="2" />
      <circle cx="12" cy="12" r="3" />
      <path d="M12 9v1M12 14v1" />
    </>,
  ),
  shield: line(<path d="M12 3 5 6v5c0 4.4 3 8.3 7 10 4-1.7 7-5.6 7-10V6Z" />),
  coin: line(
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M14.5 9.5c-.5-1-1.5-1.5-2.5-1.5-1.4 0-2.5.8-2.5 2s1 1.6 2.5 2 2.5.8 2.5 2-1.1 2-2.5 2c-1 0-2-.5-2.5-1.5M12 6.5v1.5M12 16v1.5" />
    </>,
  ),
  chip: line(
    <>
      <rect x="6" y="6" width="12" height="12" rx="2" />
      <path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" />
    </>,
  ),
  plus: line(<path d="M12 5v14M5 12h14" />),
  bolt: line(<path d="M13 3 5 14h6l-1 7 8-11h-6Z" />),
  check: line(<path d="m5 12.5 4.5 4.5L19 7.5" />),
  engine: line(<path d="M4 12h3l2-6 4 12 2-6h5" />),
  tone: line(
    <>
      <path d="M4 8h9M17 8h3M4 16h3M11 16h9" />
      <circle cx="15" cy="8" r="2" />
      <circle cx="9" cy="16" r="2" />
    </>,
  ),
  twin: line(
    <>
      <circle cx="9" cy="9" r="3.2" />
      <path d="M3.5 19c0-3 2.5-5.4 5.5-5.4s5.5 2.4 5.5 5.4" />
      <path d="M15 6.2a3.2 3.2 0 0 1 0 5.6M17 13.8c2 .8 3.5 2.8 3.5 5.2" />
    </>,
  ),
  layers: line(
    <>
      <path d="m12 3 9 5-9 5-9-5Z" />
      <path d="m3 13 9 5 9-5" />
    </>,
  ),
  up: line(<path d="m6 15 6-6 6 6" />),
  wave: line(<path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2" />),
  mic: line(
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
    </>,
  ),
  chat: line(<path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-5 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" />),
  mail: line(
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m4 7 8 6 8-6" />
    </>,
  ),
  lock: line(
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </>,
  ),
  play: (
    <svg className="lm-su-pg" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M8 5.5v13l10.5-6.5Z" />
    </svg>
  ),
};

export type GlyphId = keyof typeof Glyph;

/** A mark by name: a brand where one is meant, else a glyph. */
export function Mark({ id }: { id: BrandId | GlyphId }) {
  if (isBrand(id)) return <Brand id={id} />;
  return <span className="lm-su-gl">{Glyph[id]}</span>;
}
