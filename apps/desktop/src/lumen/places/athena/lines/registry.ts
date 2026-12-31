// The ways one line leads into the four parts of Athena's page (ADR 0228), while the owner decides between them. The first is
// what a build shows; the others go once one is chosen.

import type { ComponentType } from "react";
import type { MessageKey } from "../../../locale/en";
import type { LeadProps } from "./lead";
import { Draws } from "./Draws";
import { Parts } from "./Parts";
import { Words } from "./Words";

export interface Lead {
  id: string;
  label: MessageKey;
  Component: ComponentType<LeadProps>;
}
export const LEADS: readonly Lead[] = [
  { id: "draws", label: "athena.lead.draws", Component: Draws },
  { id: "parts", label: "athena.lead.parts", Component: Parts },
  { id: "words", label: "athena.lead.words", Component: Words },
];
