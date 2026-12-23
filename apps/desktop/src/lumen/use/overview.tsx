// The blueprint graphic of a need's page (COMPOSITION.md 5): drawn by its fourth thread as a part of kind
// `overview`, whose value is an OverviewSpec (BlockValue.overview): a collage or a map of the checklist's
// items with their price tags, or a dashboard of similar listings nearby. A stub until the overview package
// draws it: the part's title and "Being drawn". The overview package owns this file.

import type { Block, BlockValue } from "../../lib/contract";
import { t } from "../locale/t";
import type { BlockRenderer } from "../shell/types";
import { Glance } from "./pieces";

type Props = { block: Block; value: BlockValue | undefined };

export function OverviewBody({ block, value }: Props) {
  return <Glance figure={null} title={value?.overview?.title ?? block.title} line={t("overview.drawing")} />;
}

/** The renderer parts.tsx registers for kind `overview`. */
export const OVERVIEW = {
  overview: { body: (block, value) => <OverviewBody block={block} value={value} /> },
} satisfies Record<"overview", BlockRenderer>;

/** Whether the overview holds nothing to draw; null for any other part. */
export function overviewNone(block: Block, value: BlockValue): boolean | null {
  return block.kind === "overview" ? !value.overview?.tiles.length && !value.overview?.listings?.length : null;
}
