// The closed frame a page of hers runs in, and the only way it talks to the window. It asks the shell for the
// page with a ticket; the records, the page's authority and Undo stay out here. W1.4 builds it; nothing shows
// it yet.

import type { FC } from "react";
import type { PageActBody, PageActed, PageRecord, PageShowBody, PageTakeBody, PageVersion } from "../../../lib/contract";

/** What a page would like to send somebody: she shows it, and nothing leaves by itself. */
export interface Proposal {
  what: string;
  to: string;
  words: string;
  checks: string[];
  /** Written once the words were copied or kept: kind, key, fields. */
  done?: [string, string, Record<string, unknown>];
}

export interface FrameProps {
  space: string;
  version: PageVersion;
  /** The light, and on a trial which copy and which day. */
  show: PageShowBody;
  /** What changed out here since it was shown (a sentence, what she carried on, an Undo): laid in at once. */
  fresh?: { rows: PageRecord[]; removed: string[] };
  /** One press on the page; rejects with the reason when it was not kept. */
  onAct: (act: PageActBody) => Promise<PageActed>;
  onUndo: () => void;
  onAsk: (words: string, about: string[]) => void;
  onPropose: (proposal: Proposal) => Promise<"kept" | "copied" | "not_sent">;
  onOut: (file: PageTakeBody) => Promise<void>;
  /** It has not answered for a while: the version before is shown. */
  onStuck: () => void;
}

export const Frame: FC<FrameProps> = () => null;
