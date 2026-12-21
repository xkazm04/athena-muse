// A blueprint tile's drawing: the prototype's glyph library (journey.js, viewBox 120 x 64, strokes only),
// one per `PartGlyph`. Static markup, never built from data; `question` stands for a guess.

import type { PartGlyph } from "../../lib/contract";

const rows = (ys: number[], f: (y: number) => string) => ys.map(f).join("");

export const GLYPHS: Record<PartGlyph, string> = {
  graph:
    '<path d="M22 12 60 32M22 52 60 32M60 32 98 16M60 32 98 48M98 16 98 48"/><circle cx="22" cy="12" r="5"/><circle cx="22" cy="52" r="5"/><circle cx="60" cy="32" r="8"/><circle cx="98" cy="16" r="5"/><circle cx="98" cy="48" r="5"/>',
  dist:
    '<path d="M6 58H114M52 6V58"/>' +
    [6, 12, 24, 38, 46, 36, 24, 14, 8, 4].map((v, i) => `<rect x="${10 + i * 10}" y="${58 - v}" width="7" height="${v}" rx="1"/>`).join(""),
  list: rows([12, 26, 40, 54], (y) => `<rect x="8" y="${y - 4}" width="15" height="8" rx="4"/><path d="M32 ${y}H84M98 ${y}H112"/>`),
  spark: rows(
    [12, 32, 52],
    (y) => `<path d="M8 ${y}H32"/><polyline points="42,${y + 5} 54,${y - 1} 64,${y + 3} 76,${y - 6} 88,${y} 100,${y - 4} 112,${y - 7}"/>`,
  ),
  lanes: [
    [14, 60],
    [32, 34],
    [50, 72],
  ]
    .map(([y, w]) => `<path d="M8 ${y}H30"/><rect x="38" y="${y! - 4}" width="74" height="8" rx="4"/><path d="M41 ${y}H${41 + w!}"/>`)
    .join(""),
  map: '<path d="M4 18H116M4 42H116M30 2V62M66 2V62M94 2V62M4 60 44 28 116 6"/><circle cx="48" cy="12" r="4"/><circle cx="82" cy="52" r="4"/><circle cx="18" cy="30" r="4"/><circle cx="104" cy="30" r="4"/><path d="M60 26l7 7-7 7-7-7Z"/>',
  image: '<rect x="8" y="6" width="104" height="52" rx="3"/><polyline points="8,50 38,24 58,40 74,28 112,52"/><circle cx="88" cy="18" r="6"/>',
  triptych: [8, 44, 80]
    .map((x) => `<rect x="${x}" y="6" width="32" height="44" rx="2"/><path d="M${x + 16} 16v22M${x + 10} 24h12"/><path d="M${x} 56h32"/>`)
    .join(""),
  matrix: rows([12, 26, 40, 54], (y) => [16, 34, 52, 70, 88, 106].map((x) => `<circle cx="${x}" cy="${y}" r="3.2"/>`).join("")),
  curve: '<path d="M10 4V56H116"/><path d="M12 10C40 12 56 26 74 42S102 54 114 54"/><path d="M72 4V56"/><circle cx="72" cy="40" r="4"/>',
  flow: '<path d="M8 14C52 14 56 10 112 10"/><path d="M8 30C52 30 60 34 112 34"/><path d="M8 46C48 46 64 56 112 56"/><path d="M8 10V50M112 6V60"/>',
  doc: '<path d="M10 10H70"/>' + rows([24, 34, 44, 54], (y) => `<path d="M10 ${y}H${y === 54 ? 74 : 110}"/>`),
  people: rows([12, 32, 52], (y) => `<circle cx="16" cy="${y}" r="6"/><path d="M30 ${y - 2}H86M30 ${y + 4}H64"/><circle cx="104" cy="${y}" r="3"/>`),
  range:
    '<path d="M8 36H112"/><path d="M32 24V48M88 24V48"/>' +
    [20, 38, 46, 52, 60, 66, 74, 98].map((x, i) => `<circle cx="${x}" cy="${36 + (i % 2 ? -6 : 6)}" r="3"/>`).join("") +
    '<path d="M60 14V58"/>',
  steps:
    '<path d="M6 58H114"/>' +
    [
      [10, 30, 28],
      [26, 26, 8],
      [42, 24, 6],
      [58, 20, 10],
      [74, 14, 8],
      [94, 14, 44],
    ]
      .map(([x, y, hh]) => `<rect x="${x}" y="${y}" width="12" height="${hh}" rx="1"/>`)
      .join(""),
  timeline:
    '<path d="M6 32H114"/>' +
    [14, 40, 66, 92].map((x, i) => `<circle cx="${x}" cy="32" r="${i === 1 ? 7 : 4}"/><path d="M${x} ${i % 2 ? 18 : 40}V${i % 2 ? 26 : 46}"/>`).join(""),
  gallery:
    [
      [8, 6],
      [62, 6],
      [8, 36],
      [62, 36],
    ]
      .map(([x, y]) => `<rect x="${x}" y="${y}" width="50" height="24" rx="2"/>`)
      .join("") + '<path d="M60 6V60"/>',
  check: rows([12, 32, 52], (y) => `<rect x="8" y="${y - 6}" width="12" height="12" rx="3"/><path d="M11 ${y}l3 3 5-6M30 ${y}H100"/>`),
  gauge: '<path d="M14 54A46 46 0 0 1 106 54"/><path d="M60 54 84 22"/><circle cx="60" cy="54" r="4"/><path d="M24 54H96"/>',
  code: '<path d="M10 10H40M18 22H70M18 34H58M10 46H48M18 58H90"/><path d="M96 20l-8 10 8 10M104 20l8 10-8 10"/>',
  question: '<circle cx="60" cy="32" r="24"/><path d="M52 26a8 8 0 1 1 11 7c-2 1-3 3-3 5v2"/><circle cx="60" cy="46" r="1.5"/>',
};

/** Each stroke drawn as one unit long, so a new tile can draw itself in. */
export const glyphMarkup = (name: PartGlyph | undefined): string =>
  (GLYPHS[name ?? "question"] ?? GLYPHS.question).replace(/<(path|circle|rect|polyline)/g, '<$1 pathLength="1"');
