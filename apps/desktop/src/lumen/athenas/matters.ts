// What an Athena out of a package can be made of, as far as this app can draw it (ADR 0192). The key `matter` of the
// package may name more one day; whoever is made of something that is not in this list waits for a later version. A new
// matter is a word here and in public/athenas/matter/being.js, and the compiler then asks for her sound, her line and
// how she is described.

export const MATTERS = ["embers"] as const;
export type Matter = (typeof MATTERS)[number];

export const isMatter = (v: unknown): v is Matter => (MATTERS as readonly unknown[]).includes(v);
