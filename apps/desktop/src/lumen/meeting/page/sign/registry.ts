// The ways the page to sign can look, side by side until the owner has chosen one (ADR 0238). In each of them one thing
// is held to sign. A build shows the first.

import type { ComponentType } from "react";
import type { MessageKey } from "../../../locale/t";
import type { Meeting } from "../../talk";
import type { Scene } from "../../types";
import type { Deck } from "../../view";
import { Join } from "./Join";
import { Letter } from "./Letter";
import { OneButton } from "./OneButton";

export interface Face {
  deck: Extract<Deck, { kind: "paper" }>;
  meeting: Meeting | null;
  scene: Scene | null;
}

export interface Variant {
  id: "button" | "letter" | "join";
  label: MessageKey;
  Face: ComponentType<Face>;
}

export const VARIANTS: readonly [Variant, ...Variant[]] = [
  { id: "button", label: "meet.try.button", Face: OneButton },
  { id: "letter", label: "meet.try.letter", Face: Letter },
  { id: "join", label: "meet.try.join", Face: Join },
];
