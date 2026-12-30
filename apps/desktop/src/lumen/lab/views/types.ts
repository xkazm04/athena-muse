// Another way to see the same design. The stage (LabStage.tsx) holds the design, the question beside it, the pages
// over it and the line under it, whichever view is on; a view draws the design in its place and says what the
// person did there. It never talks to the daemon and never keeps a copy of the design.

import type { MouseEvent, RefObject } from "react";
import type { Lab, LabAsk, LabChange, LabChanged, LabOption, LabRound } from "../../../lib/contract";
import type { Room } from "../fit";
import type { Marks } from "../model";
import type { Again, Was } from "./again";
import type { ListOf } from "./names";
import type { Reach } from "./reach";
import type { Would } from "./would";

/** `above`: all of it at once, over the canvas, which waits under it. */
export type ViewName = "canvas" | "above" | "cards";

export interface ViewProps {
  lab: Lab;
  /** Its links followed all the way (reach.ts). */
  reach: Reach;
  /** What is marked and why, the same marks as on the cards: clash, lit (the last round), asked, drafts. */
  marks: Marks;
  /** The question on show, whether its panel is open or small; null for none. */
  ask: LabAsk | null;
  /** Her question can be answered on the view itself: what is pointed at, the answer, the person's own words, not now. */
  answering: string | null;
  over: string | null;
  onOver: (option: string | null) => void;
  onAnswer: (e: MouseEvent, option: LabOption) => void;
  onOwn: () => void;
  onLater: () => void;
  /** Takes or leaves a part of what she would change. */
  onPart: (part: string, take: boolean) => void;
  /** What the option or the idea pointed at would do to this design (would.ts); null while none is. */
  would: Would | null;
  /** The person's newest round while it is news, until they do something, and the design before it. */
  fresh: readonly LabChanged[] | null;
  before?: Lab;
  /** What needs another look, and why (again.ts). */
  again: Again;
  /** What a point said before its words changed last, or before it went (again.ts); `reads()` of before.ts gives what differs. */
  was?: Was;
  /** The view's place in px; null until it is measured. It has no scroll of its own. */
  room: Room | null;
  /** The smallest letters the app allows, in px: 12, or 14 with large text. */
  floor: number;
  /** Changes with the letters under the page: a font came, another language, large text. Measure again. */
  turn: string;
  /** The question's panel stands beside it. */
  docked: boolean;
  /** A page is open over it: seen, not reachable (`inert`). */
  under: boolean;
  /** The point, area or idea whose page is open beside it; null for none. */
  page?: string | null;
  /** Px of the canvas that page takes at one side, and the side it goes to: the one its card is not at. */
  pageWide?: number;
  onSide?: (side: "left" | "right") => void;
  /** A change is on its way to the daemon: nothing else is taken until it is back. */
  waits: boolean;
  /** The line that counts the drafts is pointed at: light them. */
  drafts: boolean;
  /** Where the focus returns to when a page closes. */
  back: RefObject<string | null>;

  /** What the pointer or the focus rests on: a point, an area or an idea. The line under the view says its ties. */
  pointed: string | null;
  onPoint: (id: string | null) => void;
  /** What the person picked to look at; it stays when they change the view. */
  picked: string | null;
  onPick: (id: string | null) => void;
  /** Opens the page of a point, an area or an idea, over the view. */
  onOpen: (id: string) => void;
  /** Changes made by hand (hand.ts), at once and without a model; Undo takes them back as one step. The round they
   *  made, whose `changed` names what is new; null when the daemon refused them, and the stage says why. */
  onChange: (changes: LabChange[]) => Promise<LabRound | null>;
  /** Takes back the person's newest step. */
  onUndo: () => void;
  /** What was taken back last stands again. */
  onRedo: () => void;
  /** Keeps drafts, or leaves them out. An area's id means all of its drafts. */
  onKeep: (ids: string[], keep: boolean) => void;
  onIdea: (id: string, take: boolean) => void;
  /** She offers a place for each of these thoughts, which belong nowhere yet. */
  onPlaces: (ids: readonly string[]) => void;
  /** Puts it into the question box, to say something about it. */
  onAbout: (id: string) => void;
  /** These still hold, whatever changed under them. A step of its own: Undo brings the marks back. */
  onHolds: (ids: readonly string[]) => void;
  /** Opens a page over the view with the names behind a number, each with its reason and what can be done. */
  onList: (which: ListOf) => void;
}
