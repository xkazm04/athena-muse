// The layer under a checklist line (COMPOSITION.md 4, 6): composed for that line, holding what its decision
// needs: options with their pictures, costs and the approach each stands for (GET and POST
// /spaces/{id}/items/{record_id}/detail, POST .../choose), a plan to the day as a part, or a letter to the
// guests, a draft only. A stub with its final props until the detail package draws it; nothing mounts it
// yet. The detail package owns this file, lines.tsx and lines.css.

import type { ReactNode } from "react";
import type { Block, CheckItem } from "../../lib/contract";

export interface ItemDetailLayerProps {
  /** The need or project the line belongs to. */
  spaceId: string;
  /** The line it opens under: its record id addresses the routes, its key names the layer. */
  item: CheckItem;
  /** The part the line is in, for its title and its look. */
  block: Block;
  /** The layer is put aside. */
  onClose: () => void;
}

export function ItemDetailLayer(props: ItemDetailLayerProps): ReactNode {
  void props;
  return null;
}
