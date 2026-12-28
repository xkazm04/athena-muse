// Bringing whole files into a project: dropped, picked or pasted, one line for each that says what becomes of
// it and what could not be read. W1.8 builds it; nothing shows it yet.

import type { FC } from "react";
import type { FileItem } from "../../lib/contract";

export interface BringProps {
  /** The files already brought, the newest first, with `reading` and `unread`. */
  files: FileItem[];
  /** Sends one; rejects with the reason when it was not kept. */
  onBring: (file: File) => Promise<FileItem>;
  onOpen: (file: FileItem) => void;
  /** Takes the file back, with everything that was made from it. */
  onLeaveOut: (file: FileItem) => Promise<void>;
}

export const Bring: FC<BringProps> = () => null;
