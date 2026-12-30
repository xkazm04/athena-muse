// The fourteen forms that come with the app, as the meeting and Settings offer them (ADR 0109). The list is data: a form
// is an id of the wire's `BuiltInForm`, a row here, and a folder under `public/athenas/beings/`. Taking one away in
// these three places is all it needs. The order here is the order of the row the person chooses from: neighbours are as
// different as they can be, and the one she starts with stands first. Those on this computer beside them have no
// row here: whoever may be either asks lumen/athenas/known.ts.

import type { MessageKey } from "../locale/t";
import type { AthenaForm, BuiltInForm } from "./types";

export const DEFAULT_FORM: BuiltInForm = "flock";

/** The small sounds of the page, as `Sound` plays them. */
export interface Chimes {
  tick(strength?: number, hz?: number): void;
  pluck(height?: number, strength?: number): void;
  chord(hz: readonly number[], strength?: number, attack?: number, decay?: number, step?: number): void;
  /** Later, unless the meeting has moved on. */
  later(ms: number, f: () => void): void;
}

export interface FormInfo {
  name: MessageKey;
  /** How her mind is told what the person sees. */
  seen: string;
  /** Each comes with a sound of her own. */
  herald(c: Chimes): void;
}

const beats = (c: Chimes, at: readonly number[], play: (i: number) => void) => at.forEach((ms, i) => (ms ? c.later(ms, () => play(i)) : play(i)));

export const FORMS: Record<BuiltInForm, FormInfo> = {
  // wings, one after the other
  flock: {
    name: "meet.form.flock",
    seen: "a flock of small birds",
    herald(c) {
      const hz = [1500, 1820, 1360, 2050, 1640, 1900, 1480];
      beats(c, [0, 70, 130, 210, 270, 360, 430], (i) => c.tick(0.42, hz[i]));
      c.chord([293.66, 440], 0.036, 0.5, 2.4);
    },
  },
  // splinters that find their places
  glass: {
    name: "meet.form.glass",
    seen: "splinters of blue glass that line up into a face",
    herald(c) {
      const hz = [2350, 2960, 2090, 3320, 2640];
      beats(c, [0, 60, 150, 200, 330], (i) => c.tick(0.5, hz[i]));
      c.chord([659.26, 987.77, 1318.5], 0.02, 0.25, 2.8, 0.09);
    },
  },
  // one stroke of a brush, and its echo
  narrator: {
    name: "meet.form.narrator",
    seen: "a hooded storyteller, painted with a brush",
    herald(c) {
      c.pluck(0.06, 0.7);
      c.later(520, () => c.pluck(0.42, 0.3));
    },
  },
  // a long, slow swell
  sky: {
    name: "meet.form.sky",
    seen: "northern lights wound into a hooded figure",
    herald(c) {
      c.chord([220, 329.63, 493.88], 0.03, 1.6, 4.2, 0.26);
    },
  },
  // stone that gives way
  stone: {
    name: "meet.form.stone",
    seen: "a statue of stone that opens when you wake up",
    herald(c) {
      const hz = [420, 310, 360, 250, 290];
      beats(c, [0, 110, 190, 420, 560], (i) => c.tick(1, hz[i]));
      c.chord([73.42, 110, 146.83], 0.04, 0.35, 3.2);
    },
  },
  // a low hum, and then the light
  eclipse: {
    name: "meet.form.eclipse",
    seen: "the first light after an eclipse, around a dark face",
    herald(c) {
      c.chord([65.41, 98], 0.045, 0.9, 3.6);
      c.later(700, () => c.chord([523.25, 783.99], 0.02, 0.5, 2.6));
    },
  },
  // air
  breath: {
    name: "meet.form.breath",
    seen: "a figure of breath and smoke",
    herald(c) {
      c.chord([146.83, 220, 329.63], 0.032, 1.3, 3.4, 0.2);
    },
  },
  // metal that is struck softly, and the cloth behind it
  battoulah: {
    name: "meet.form.battoulah",
    seen: "indigo cloth and a mask of cloth polished to gold, as women wear it in the Emirates",
    herald(c) {
      const hz = [1174.66, 1396.91, 1174.66, 1567.98];
      beats(c, [0, 160, 260, 420], (i) => c.tick(0.34, hz[i]));
      c.chord([146.83, 220, 277.18], 0.034, 0.9, 3.4, 0.14);
    },
  },
  // a page that is turned, and the light that comes through it
  paper: {
    name: "meet.form.paper",
    seen: "sheets of cut paper that stand up into a face",
    herald(c) {
      const hz = [900, 1040, 1180, 1340, 1520];
      beats(c, [0, 55, 110, 170, 240], (i) => c.tick(0.3, hz[i]));
      c.later(380, () => c.chord([392, 587.33, 880], 0.022, 0.6, 2.8));
    },
  },
  // one star after the other, far apart
  constellation: {
    name: "meet.form.constellation",
    seen: "thousands of stars, some of them joined by lines into a face",
    herald(c) {
      const hz = [1760, 2637, 1975, 3136, 2349];
      beats(c, [0, 180, 300, 520, 700], (i) => c.tick(0.26, hz[i]));
      c.chord([246.94, 369.99, 739.99], 0.024, 1.1, 3.8, 0.22);
    },
  },
  // small and dry, like steps on snow
  frost: {
    name: "meet.form.frost",
    seen: "hoarfrost grown into a face",
    herald(c) {
      const hz = [3100, 3480, 2870, 3650, 3240, 3900];
      beats(c, [0, 90, 160, 280, 340, 470], (i) => c.tick(0.3, hz[i]));
      c.chord([440, 659.26], 0.02, 0.9, 2.8);
    },
  },
  // wide and low, and nothing after it
  ridge: {
    name: "meet.form.ridge",
    seen: "snowy hills whose outline is somebody lying on her back, looking up",
    herald(c) {
      c.chord([98, 146.83, 220], 0.036, 1.8, 4.4, 0.3);
    },
  },
  // something heavy that rises
  ink: {
    name: "meet.form.ink",
    seen: "dark ink that rises out of a pool into a face",
    herald(c) {
      c.pluck(0.02, 0.8);
      c.later(180, () => c.chord([82.41, 123.47, 164.81], 0.036, 0.8, 3));
    },
  },
  // the sound she had from the beginning
  first: {
    name: "meet.form.first",
    seen: "currents of light that flow from one star",
    herald(c) {
      c.chord([293.66, 440, 587.33, 880], 0.024, 0.7, 3.6, 0.12);
    },
  },
};

export const ALL_FORMS = Object.keys(FORMS) as BuiltInForm[];

/** One of the fourteen. */
export const isBuiltIn = (v: unknown): v is BuiltInForm => typeof v === "string" && Object.hasOwn(FORMS, v);
const OWN = /^x-[0-9a-f]{12}$/;
/** The id of a package. Whether she is on this computer is another question. */
export const isOwn = (v: unknown): v is string => typeof v === "string" && OWN.test(v);
/** Somebody who can be worn. */
export const isForm = (v: unknown): v is AthenaForm => isBuiltIn(v) || isOwn(v);
