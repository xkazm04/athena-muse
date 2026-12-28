// Every page she wrote for a project, and the way back to an older one. W1.3 builds it; nothing shows it yet.

import type { FC } from "react";
import type { PageVersion } from "../../lib/contract";

export interface VersionsProps {
  /** The newest first; one of them is `used`. */
  versions: PageVersion[];
  /** Shows version `n`; no record changes. */
  onUse: (n: number) => Promise<void>;
  onClose: () => void;
}

export const Versions: FC<VersionsProps> = () => null;
