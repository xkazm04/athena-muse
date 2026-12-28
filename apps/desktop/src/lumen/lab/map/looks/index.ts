// The looks a design can wear on the canvas, and the one it wears.

import type { Look } from "../look";
import { branches } from "./branches";
import { islands } from "./islands";
import { pages } from "./pages";

export const LOOKS: readonly Look[] = [branches, islands, pages];
/** The one it wears: its owner chooses by eye, and until then Branches leads. */
export const LOOK = "branches";
export const lookOf = (id: string): Look => LOOKS.find((l) => l.id === id) ?? branches;
