// What a page gave to take away: texts, tables, calendars and papers, as files. W1.9 builds it; nothing shows
// it yet.

import type { FC } from "react";
import type { FileItem } from "../../lib/contract";

export interface TakeProps {
  /** The newest first. */
  files: FileItem[];
  onOpen: (file: FileItem) => void;
}

export const Take: FC<TakeProps> = () => null;
