// The project's own colour on an element, as the palette makes it (`--lm-project`).

import type { CSSProperties } from "react";
import type { Item } from "./model";

export const hueOf = (item: Pick<Item, "hue">) => ({ "data-hue": "", style: { "--lm-hue": item.hue } as CSSProperties });
