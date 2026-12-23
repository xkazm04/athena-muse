// The decision panel (COMPOSITION.md 2, 3): a centred overlay where a need's questions are asked and
// decided, each its own thread, a resolved one folded away; options with a note, the approach each stands
// for, a picture where the choice is visual and a cost; keeping is its closing question. A stub with its
// final props until the panel package draws it; nothing mounts it yet. The panel package owns this file.

import type { ReactNode } from "react";
import type { ShapeAsk, ShapeOption } from "../../lib/contract";

export interface DecisionProps {
  /** The need it decides for. */
  spaceId: string;
  /** Her questions in her order, each its own thread; one with `resolved` is drawn folded. */
  asks: ShapeAsk[];
  /** A turn is being written: picks and words wait. */
  disabled: boolean;
  /** The person picked one option of one question; a keep ask's option carries its `life`. */
  onPick: (ask: ShapeAsk, option: ShapeOption) => void;
  /** The person's own words about one question, in its thread (POST /spaces/{id}/asks/{ask_id}/say). */
  onSay: (ask: ShapeAsk, text: string) => void;
  /** The panel is put aside; the page stays as it is. */
  onClose: () => void;
}

export function Decision(props: DecisionProps): ReactNode {
  void props;
  return null;
}
