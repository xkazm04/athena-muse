// Every colour that is drawn on a canvas in the first meeting, in one table (ADR 0113). The page takes its
// colours from the app's palettes; a canvas is painted point by point and cannot, so the same three lights
// stand here once more, tuned by eye against the living beings. Night belongs to the palette `lumen`, dusk to
// `dune`, day to `pearl` (theme/palettes.css). A change in one is worth a look at the other.

import type { Light } from "../types";

/** Shares of 1, as a shader takes them. */
export type Rgb = readonly [number, number, number];
/** 0 to 255, as a 2D canvas takes them. */
export type Rgb255 = readonly [number, number, number];

/** The ground of lines, the oval, and the pictures the lines rise into. */
export interface GroundColours {
  /** 1 where the ground is paper: lines are darker than it, and nothing glows. */
  paper: 0 | 1;
  ground: Rgb;
  /** The lines while they only lie there. */
  line: Rgb;
  /** A picture made of lines, from its shade to its light, and the part of it that is yours. */
  low: Rgb;
  high: Rgb;
  yoursLow: Rgb;
  yoursHigh: Rgb;
  /** The thinnest and the thickest a line gets in a picture, in shares of a row. */
  thin: number;
  thick: number;
  /** The oval, and the bright tip where it is being drawn. */
  oval: Rgb;
  tip: Rgb;
  glow: number;
  field: number;
  /** How much the corners fall back. */
  corners: number;
}

/** The string, the letters on it, and your ink. */
export interface LineColours {
  cool: Rgb255;
  hot: Rgb255;
  /** Yours. */
  warm: Rgb255;
  /** On paper the line is ink: it has no light around it. */
  ink: boolean;
}

/** The portrait cut out of your own sentences. */
export interface TwinColours {
  front: Rgb255;
  back: Rgb255;
  edge: Rgb255;
}

export interface Colours {
  /** What the app calls this light. */
  palette: "lumen" | "dune" | "pearl";
  ground: GroundColours;
  line: LineColours;
  twin: TwinColours;
  /** Her blue in a being that draws in the page's colours, and the amber that always means the person. */
  being: { cool: Rgb; you: Rgb };
}

export const COLOURS: Record<Light, Colours> = {
  night: {
    palette: "lumen",
    ground: {
      paper: 0,
      ground: [0.014, 0.021, 0.046],
      line: [0.34, 0.47, 0.86],
      low: [0.25, 0.41, 0.84],
      high: [0.93, 0.965, 1],
      yoursLow: [0.62, 0.36, 0.17],
      yoursHigh: [1, 0.925, 0.8],
      thin: 0.055,
      thick: 0.6,
      oval: [0.42, 0.58, 1],
      tip: [0.6, 0.73, 1],
      glow: 0.3,
      field: 1,
      corners: 0.85,
    },
    line: { cool: [170, 196, 255], hot: [243, 247, 255], warm: [255, 190, 122], ink: false },
    twin: { front: [255, 239, 214], back: [168, 104, 60], edge: [255, 190, 122] },
    being: { cool: [0.36, 0.52, 1], you: [1, 0.745, 0.478] },
  },
  dusk: {
    palette: "dune",
    ground: {
      paper: 0,
      ground: [0.07, 0.044, 0.042],
      line: [0.62, 0.46, 0.3],
      low: [0.12, 0.47, 0.47],
      high: [0.94, 1, 0.975],
      yoursLow: [0.62, 0.33, 0.12],
      yoursHigh: [1, 0.9, 0.68],
      thin: 0.055,
      thick: 0.6,
      oval: [0.36, 0.74, 0.68],
      tip: [0.62, 0.94, 0.88],
      glow: 0.28,
      field: 0.9,
      corners: 0.85,
    },
    line: { cool: [165, 230, 221], hot: [242, 255, 251], warm: [255, 184, 88], ink: false },
    twin: { front: [255, 233, 196], back: [163, 102, 44], edge: [255, 184, 88] },
    being: { cool: [0.3, 0.82, 0.72], you: [1, 0.722, 0.345] },
  },
  day: {
    palette: "pearl",
    ground: {
      paper: 1,
      ground: [0.957, 0.941, 0.91],
      line: [0.45, 0.55, 0.55],
      low: [0.16, 0.33, 0.36],
      high: [0.02, 0.11, 0.14],
      yoursLow: [0.62, 0.4, 0.2],
      yoursHigh: [0.36, 0.17, 0.04],
      thin: 0.05,
      thick: 0.6,
      oval: [0.05, 0.25, 0.28],
      tip: [0.02, 0.42, 0.45],
      glow: 0,
      field: 0.8,
      corners: 0.5,
    },
    line: { cool: [13, 93, 100], hot: [5, 47, 53], warm: [160, 79, 18], ink: true },
    twin: { front: [92, 47, 6], back: [180, 138, 94], edge: [164, 88, 26] },
    being: { cool: [0.02, 0.42, 0.45], you: [0.627, 0.31, 0.071] },
  },
};

export const rgba = (c: Rgb255, alpha: number): string => `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;

/** From one colour towards another, in whole steps. */
export const between = (a: Rgb255, b: Rgb255, share: number): Rgb255 => [
  Math.round(a[0] + (b[0] - a[0]) * share),
  Math.round(a[1] + (b[1] - a[1]) * share),
  Math.round(a[2] + (b[2] - a[2]) * share),
];
